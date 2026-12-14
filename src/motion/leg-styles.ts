/** Airborne solo actions. Each row gives phase, thigh elevation, signed
 * sweep, leg roll, knee flexion and ankle pitch. The bend remains a hinge
 * throughout. A crescent passes through its apex, a knee stays folded,
 * and the hook is led by the heel during the return. */
import { add, compose, mix, rotate, rx, ry, sub } from '../core/math'
import type { Side } from '../core/rig'
import { sign } from '../solver/limbs'
import { arc, crest, pulse, ramp } from './curves'
import { flightCurve } from './kicks'
import type { State } from './director'

const flight = {
  'inward-crescent': [
    [0, 18, 9, 0, 50, 0],
    [0.17, 26, 18, -1, 57, 6],
    [0.292, 65, 36, -4, 79, 24],
    [0.363, 89, 39, -7, 53, 22],
    [0.443, 111, 27, -3, 22, 19],
    [0.518, 119, 3, 3, 13, 16],
    [0.595, 108, -18, 7, 19, 18],
    [0.655, 90, -24, 8, 31, 22],
    [0.747, 56, -7, 5, 63, 17],
    [0.867, 29, 9, 0, 53, 6],
    [1, 18, 9, 0, 49, 1],
  ],
  'outward-crescent': [
    [0, 20, 9, 0, 48, 2],
    [0.175, 27, 3, 1, 61, 4],
    [0.31, 73, -13, 2, 83, 18],
    [0.394, 104, -23, 4, 43, 18],
    [0.461, 116, -14, 3, 18, 15],
    [0.524, 118, 9, -4, 13, 17],
    [0.602, 104, 34, -9, 17, 22],
    [0.69, 76, 41, -8, 42, 25],
    [0.782, 45, 25, -3, 67, 15],
    [0.894, 24, 10, 0, 47, 3],
    [1, 18, 10, 0, 46, 0],
  ],
  'axe-kick': [
    [0, 18, 7, 0, 48, 2],
    [0.169, 24, 7, 0, 61, 4],
    [0.277, 64, 9, 0, 97, 17],
    [0.364, 103, 12, 0, 93, 24],
    [0.44, 125, 8, 0, 41, 20],
    [0.511, 134, 2, 2, 12, 11],
    [0.565, 128, -2, 3, 13, 4],
    [0.642, 90, -4, 2, 18, 3],
    [0.716, 51, -1, 0, 29, 9],
    [0.792, 35, 6, 0, 56, 16],
    [0.903, 23, 8, 0, 48, 2],
    [1, 18, 7, 0, 47, 1],
  ],
  'hook-kick': [
    [0, 18, 7, 0, 47, 1],
    [0.169, 29, 7, 3, 62, 4],
    [0.281, 68, 2, 17, 111, 18],
    [0.373, 100, -16, 42, 108, 9],
    [0.441, 103, -29, 62, 51, 1],
    [0.508, 107, -20, 74, 14, 0],
    [0.554, 109, -5, 76, 17, 7],
    [0.614, 107, 10, 72, 49, 21],
    [0.678, 97, 12, 58, 101, 32],
    [0.746, 78, 9, 31, 116, 24],
    [0.823, 46, 12, 9, 76, 11],
    [0.92, 25, 10, 0, 46, 1],
    [1, 18, 8, 0, 46, 0],
  ],
  knee: [
    [0, 18, 9, 0, 45, 1],
    [0.18, 28, 9, 0, 59, 12],
    [0.283, 58, 10, 2, 102, 34],
    [0.362, 88, 7, 4, 128, 45],
    [0.469, 118, 0, 4, 137, 46],
    [0.535, 111, -2, 3, 135, 45],
    [0.653, 76, 4, 2, 119, 37],
    [0.76, 46, 9, 1, 83, 25],
    [0.91, 24, 9, 0, 49, 2],
    [1, 19, 8, 0, 47, 0],
  ],
  'shin-check': [
    [0, 18, 7, 0, 45, 1],
    [0.18, 26, 9, -2, 54, 3],
    [0.288, 59, 21, -7, 78, 18],
    [0.394, 88, 32, -8, 94, 25],
    [0.474, 97, 35, -10, 99, 24],
    [0.568, 95, 34, -9, 98, 23],
    [0.647, 83, 30, -7, 97, 26],
    [0.756, 49, 16, -3, 78, 17],
    [0.89, 24, 9, 0, 47, 3],
    [1, 18, 7, 0, 46, 0],
  ],
}

export type LegMove = keyof typeof flight
export const isLegMove = (k: string): k is LegMove => Object.hasOwn(flight, k)
export const apex: Record<LegMove, number> = {
  'inward-crescent': 0.518,
  'outward-crescent': 0.524,
  'axe-kick': 0.511,
  'hook-kick': 0.554,
  knee: 0.469,
  'shin-check': 0.474,
}

const channels = Object.fromEntries(
  Object.entries(flight).map(([id, keys]) => [
    id,
    [1, 2, 3, 4, 5].map((k) =>
      flightCurve(
        keys.map((row) => [row[0], row[k]]),
        apex[id as LegMove],
      ),
    ),
  ]),
) as Record<LegMove, ((t: number) => number)[]>

export function legMove(b: State, id: LegMove, side: Side, t: number) {
  const s = sign(side),
    rear = s < 0,
    other = rear ? 'Left' : 'Right'
  const active = b.feet[side],
    support = b.feet[other]
  const hook = id === 'hook-kick',
    knee = id === 'knee',
    check = id === 'shin-check',
    axe = id === 'axe-kick'
  const inside = id === 'inward-crescent',
    outside = id === 'outward-crescent'
  const [height, azimuth, roll, bend, pitch] = channels[id].map((f) => f(t))
  const weight = pulse(t, 0.164, 0.333, hook ? 0.68 : 0.696, hook ? 0.887 : 0.86)
  active.flight = {
    weight,
    thigh: compose(ry(s * azimuth), rx(-height), ry(-s * roll)),
    bend,
    plantar: pitch,
  }
  active.heel += (rear ? 19 : 13) * pulse(t, 0.056, 0.228, 0.778, 0.943)
  active.lift = 0.134 * arc(t, 0.151, 0.385) + 0.143 * arc(t, 0.619, hook ? 0.902 : 0.875)

  // The planted foot turns around a fixed ball. The heel precedes the
  // rotation and stays raised until the working leg has passed its apex.
  const shift = pulse(t, 0.016, 0.318, 0.683, 0.995),
    rise = pulse(t, 0.108, 0.39, 0.636, 0.924)
  const peak = apex[id],
    open = pulse(t, 0.173, 0.456, 0.59, 0.851)
  const snap = crest(t, 0.211, peak, 0.826, 0.6),
    load = arc(t, 0, 0.307),
    settle = arc(t, 0.698, 1)
  const crossing = ramp(t, 0.31, 0.67)
  const pivot = pulse(t, 0.198, hook ? 0.484 : 0.407, 0.634, 0.863)
  const yaw = -s * (hook ? 107 : check ? 16 : knee ? 26 : axe ? 28 : 39)
  support.heel = mix(
    support.heel,
    hook ? 15 : knee ? 13 : check ? 4 : 8,
    pulse(t, 0.086, 0.355, 0.693, 0.953),
  )
  support.yaw = mix(support.yaw, yaw, pivot)
  support.pole = mix(support.pole, yaw + s * (hook ? 11 : 7), pivot)
  const ankle = sub(support.ball, rotate(compose(ry(support.yaw), rx(support.heel)), [0, -0.045, 0.135]))
  b.pelvis[0] = mix(b.pelvis[0], ankle[0] + s * (0.085 - 0.023 * open), shift)
  b.pelvis[2] = mix(
    b.pelvis[2],
    ankle[2] + (rear ? -0.056 : 0.016) + (knee ? 0.052 : hook ? 0.02 : check ? -0.034 : -0.064) * snap,
    shift,
  )
  b.pelvis[1] +=
    -(check ? 0.026 : 0.053) * load +
    0.029 * rise +
    (knee ? 0.039 : check ? 0.009 : 0.021) * snap -
    0.041 * settle
  const turn = inside
    ? mix(8, -23, crossing)
    : outside
      ? mix(-22, 11, crossing)
      : hook
        ? -53
        : check
          ? 10
          : knee
            ? -24
            : -13
  b.hips[1] = mix(b.hips[1], s * turn, open)
  b.hips[2] += s * ((hook ? 22 : check ? 9 : axe ? 7 : 6) * open + 3 * rise)
  b.hips[0] -= (hook ? 5 : axe ? 16 : knee ? 11 : 10) * rise
  const counter = inside
    ? mix(-11, 17, crossing)
    : outside
      ? mix(13, -13, crossing)
      : hook
        ? -44
        : knee
          ? 16
          : check
            ? -6
            : 8
  b.chest[1] = mix(b.chest[1], s * counter, pulse(t, 0.222, 0.469, 0.598, 0.839))
  b.chest[0] +=
    4 * load -
    (hook ? 34 : check ? 8 : knee ? 17 : axe ? 30 : 25) * snap +
    (axe ? 9 : 4) * arc(t, 0.547, 0.854)
  b.chest[2] +=
    s *
    ((hook ? 14 : check ? 5 : 8) * open +
      (inside ? 5 * (1 - 2 * crossing) : outside ? 5 * (2 * crossing - 1) : 0) * snap)
  b.gaze[1] = mix(b.gaze[1], s * (hook ? -9 : check ? 6 : 0), snap)
  b.gaze[0] += (axe ? 8 : 5) * snap + 1.8 * load
  b.gaze[2] += s * (hook ? 10 : 4) * snap
  const a = b.arms[side],
    op = b.arms[other]
  a.sweep =
    (hook ? 0.65 : check ? 0.055 : knee ? 0.57 : axe ? 0.42 : 0.48) * pulse(t, 0.2, peak, 0.555, 0.844)
  a.protract -= 17 * a.sweep
  a.lift -= 6 * a.sweep
  a.spread += 0.16 * rise
  a.guardOffset = add(a.guardOffset, [
    s * (check ? 0.076 : 0.057) * rise,
    (check ? 0.034 : -0.022) * open,
    0.041 * open,
  ])
  op.carry = 0.28 * open
  op.guardOffset = add(op.guardOffset, [
    -s * 0.055 * rise,
    (knee ? -0.079 : check ? 0.029 : -0.041) * snap,
    0.047 * open,
  ])
  op.spread += 0.11 * open
  op.lift += 3 * rise
  if (knee) op.guardOffset[1] += 0.071 * arc(t, 0.109, 0.483)
}
