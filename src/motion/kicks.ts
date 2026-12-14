import { add, compose, deg, len, mix, rotate, rx, ry, sub } from '../core/math'
import type { Rig } from '../core/rig'
import { sign } from '../solver/limbs'
import type { State, Action } from './director'
import { arc, pulse, spline } from './curves'

// Elevation from the downward vertical, horizontal arc, internal roll,
// knee flexion and ankle pitch are independent C2 control channels.
const profiles = {
  'Front kick': [
    [0, 18, 8, 0, 48, 1],
    [0.17, 22, 9, 0, 57, 3],
    [0.31, 70, 9, 2, 112, 18],
    [0.385, 99, 5, 1, 119, 34],
    [0.449, 111, 1, 0, 57, 33],
    [0.504, 110, -2, 0, 16, 21],
    [0.571, 101, -2, 0, 55, 23],
    [0.665, 84, 4, 0, 114, 18],
    [0.785, 43, 7, 0, 80, 10],
    [0.92, 24, 8, 0, 49, 1],
    [1, 20, 7, 0, 46, 0],
  ],
  'Side kick': [
    [0, 18, 7, 1, 47, 1],
    [0.185, 30, 6, 8, 62, 6],
    [0.316, 77, 1, 16, 108, 11],
    [0.39, 106, 1, 42, 127, 6],
    [0.433, 111, 1, 54, 120, 3],
    [0.514, 105, 2, 78, 25, -4],
    [0.54, 103, 2, 82, 12, -6],
    [0.595, 105, 2, 74, 43, -4],
    [0.675, 98, 4, 46, 107, 6],
    [0.723, 82, 5, 26, 114, 9],
    [0.82, 48, 6, 12, 78, 11],
    [0.92, 34, 5, 4, 54, 3],
    [1, 18, 7, 1, 47, 1],
  ],
  Roundhouse: [
    [0, 18, 10, 0, 45, 2],
    [0.16, 27, 17, 7, 62, 10],
    [0.275, 57, 29, 18, 110, 29],
    [0.37, 86, 33, 42, 113, 43],
    [0.44, 101, 20, 58, 79, 48],
    [0.52, 108, -7, 65, 15, 49],
    [0.56, 105, -16, 63, 26, 46],
    [0.667, 89, 4, 46, 105, 38],
    [0.765, 63, 29, 22, 92, 21],
    [0.89, 29, 13, 5, 59, 7],
    [1, 16, 8, 1, 46, 0],
  ],
}
export function kickPeak(kind: string) {
  return kind === 'Side kick' ? 0.54 : kind === 'Roundhouse' ? 0.52 : 0.504
}

/** Symmetric, zero-phase filter on the airborne angle commands. The
 * extremum is an authored pose, so restore the small attenuation there
 * over a broad interval. Do this before solving the hinge and foot contact. */
export function flightCurve(points: [number, number][], peak: number) {
  const curve = spline(points)
  const kernel = Array.from({ length: 7 }, (_, i) => Math.exp(-0.5 * (i - 3) ** 2))
  const sum = kernel.reduce((a, b) => a + b, 0)
  const smooth = (t: number) => kernel.reduce((s, w, i) => s + w * curve(t + 0.018 * (i - 3)), 0) / sum
  const correction = curve(peak) - smooth(peak)
  return (t: number) => smooth(t) + correction * Math.exp(-0.5 * ((t - peak) / 0.088) ** 2)
}
const channels = Object.fromEntries(
  Object.entries(profiles).map(([k, rows]) => [
    k,
    [1, 2, 3, 4, 5].map((i) =>
      flightCurve(
        rows.map((row) => [row[0], row[i]]),
        kickPeak(k),
      ),
    ),
  ]),
) as Record<string, ((t: number) => number)[]>

export function kickCue(b: State, { side, kind, t }: Action, rig: Rig) {
  const s = sign(side),
    rear = s < 0,
    support = b.feet[rear ? 'Left' : 'Right'],
    active = b.feet[side]
  const front = kind === 'Front kick',
    round = kind === 'Roundhouse'
  const load = arc(t, 0, 0.31),
    push = pulse(t, 0.09, 0.335, 0.67, 0.955)
  const snap = pulse(t, 0.286, 0.506, 0.543, 0.784),
    lean = pulse(t, 0.236, 0.523, 0.554, 0.8)
  const pivot = round && rear ? pulse(t, 0.209, 0.51, 0.608, 0.874) : pulse(t, 0.172, 0.49, 0.608, 0.874)
  const weight =
    round || front ? pulse(t, 0.169, 0.335, 0.695, 0.852) : pulse(t, 0.169, 0.335, 0.672, 0.89)
  const shift = pulse(t, 0.018, 0.302, 0.687, 0.994)
  const unwind = arc(t, 0.69, 1)
  const hipYaw = front ? -s * 16 : round ? -s * 56 : -s * 71
  const hipRoll = s * (front ? 4 : round ? 21 : 26)
  const heading = front ? -s * 20 : round ? -s * 103 : -s * 123
  support.yaw = mix(support.yaw, heading, pivot)
  support.pole = mix(support.pole, heading + s * (front ? 6 : 12), pivot)
  // Lift before the turn and replace the heel only after yaw is settled.
  const roll = pulse(t, 0.099, 0.367, 0.685, 0.951)
  support.heel = mix(support.heel, front ? 6 : round ? 19 : 13, roll)
  const [elevation, az, twist, bend, ankle] = channels[kind].map((f) => f(t))
  // A side kick drives the heel along a line. Resolve the lateral component
  // of the folded shin in the horizontal plane, leaving a small arc for
  // clearance during chamber. Roundhouse deliberately retains the sweep.
  let aim = az
  if (!front && !round) {
    const shank = len(rig.offset(side + 'Foot')),
      femur = len(rig.offset(side + 'Leg'))
    const local = compose(rx(-elevation), ry(-twist))
    const toe = add(rotate(local, [0, -femur, 0]), rotate(compose(local, rx(bend)), [0, -shank, 0]))
    // A regularised depth avoids an abrupt change of steering rate when
    // the bent shin brings the heel directly beneath the hip.
    const depth = 0.16 + 0.067 * Math.log1p(Math.exp((toe[2] - 0.16) / 0.067))
    const correction = Math.atan2(toe[0], depth) / deg
    aim -= 0.82 * correction * pulse(t, 0.245, 0.41, 0.65, 0.844)
  }
  const thigh = compose(ry(s * aim), rx(-elevation), ry(-s * twist))
  active.flight = { weight, thigh, bend, plantar: ankle }
  active.heel += (rear ? 19 : 14) * pulse(t, 0.063, 0.23, 0.789, 0.948)
  // Early toe-off clearance compensates the arc swept by the shin while
  // changing from the grounded reach solution to the chamber.
  active.lift = 0.143 * arc(t, 0.155, 0.39) + 0.147 * arc(t, 0.617, round || front ? 0.866 : 0.896)
  const anklePos = sub(
    support.ball,
    rotate(compose(ry(support.yaw), rx(support.heel)), [0, -0.045, 0.135]),
  )
  b.pelvis[0] = mix(b.pelvis[0], anklePos[0] + s * (0.083 - 0.022 * lean), shift)
  b.pelvis[2] = mix(
    b.pelvis[2],
    anklePos[2] + (rear ? -0.059 : 0.012) + (front ? -0.075 : 0.025) * lean,
    shift,
  )
  b.pelvis[1] += -0.054 * load + 0.032 * push + 0.017 * snap - 0.051 * unwind
  // Lift the kicking hip in the pelvis frame *before* turning the leg.
  // An early turn with a low iliac crest drives the thigh into abduction.
  const opening = round ? pulse(t, 0.16, 0.452, 0.573, 0.807) : lean
  b.hips[1] = mix(b.hips[1], hipYaw, round ? pulse(t, 0.255, 0.54, 0.584, 0.876) : pivot)
  b.hips[2] += hipRoll * opening + s * 3 * push
  b.hips[0] -= (front ? 10 : 5) * push
  const chestYaw = front ? s * 10 : round ? -s * 30 : -s * 58
  b.chest[1] = mix(b.chest[1], chestYaw, lean) + s * (round ? 16 : 7) * arc(t, 0.12, 0.45)
  b.chest[0] += 4 * load - (front ? 22 : round ? 31 : 37) * lean
  b.chest[2] += s * ((front ? 5 : 11) * push + 4 * lean)
  b.gaze[1] = mix(b.gaze[1], -s * (round ? 11 : 6), lean)
  b.gaze[0] += 5 * lean + 2 * push
  b.gaze[2] += s * (front ? 3 : 11) * lean
  const a = b.arms[side],
    op = b.arms[rear ? 'Left' : 'Right']
  a.sweep = (front ? 0.36 : round ? 1 : 0.28) * pulse(t, 0.21, 0.514, 0.538, 0.858)
  a.protract -= 19 * a.sweep
  a.spread += 0.18 * push
  if (!round && !front)
    a.guardOffset = add(a.guardOffset, [s * 0.061 * lean, 0.031 * lean, 0.083 * lean])
  a.lift -= 7 * a.sweep
  op.guardOffset = add(op.guardOffset, [-s * 0.076 * push, -0.098 * lean, 0.06 * lean])
  op.spread += 0.16 * push
  op.protract += 3 * push
  op.lift += 3 * snap
}
