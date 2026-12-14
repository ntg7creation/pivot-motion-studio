import { add, lerp, mix, type V } from '../core/math'
import { sides, type Side } from '../core/rig'
import { sign } from '../solver/limbs'
import { arc, crest, pulse, ramp } from './curves'
import type { State } from './director'
import { apex, isLegMove, legMove, type LegMove } from './leg-styles'
import type { Routine } from './library'

type ArmMove = 'backfist' | 'horizontal-elbow' | 'rising-block' | 'low-block' | 'parry'
type Evade = 'slip' | 'roll' | 'sidestep' | 'pull-back'
export interface Solo {
  kind: LegMove | ArmMove | Evade
  side: Side
  t: number
}

type Entry = [Solo['kind'], string, string, string, number, number, string]
// ID, description, group, tracked joint, active frames, accent, marker.
const menu: Entry[] = [
  ['inward-crescent', 'inward crescent', 'Kicks', 'Foot', 114, apex['inward-crescent'], 'Sweep'],
  ['outward-crescent', 'outward crescent', 'Kicks', 'Foot', 119, apex['outward-crescent'], 'Sweep'],
  ['axe-kick', 'axe kick', 'Kicks', 'Foot', 119, apex['axe-kick'], 'Apex'],
  ['hook-kick', 'hook kick', 'Kicks', 'Foot', 128, apex['hook-kick'], 'Hook'],
  ['knee', 'knee', 'Knees & elbows', 'Leg', 86, apex.knee, 'Lift'],
  ['shin-check', 'shin check', 'Blocks & parries', 'Leg', 86, apex['shin-check'], 'Check'],
  ['horizontal-elbow', 'horizontal elbow', 'Knees & elbows', 'ForeArm', 75, 0.478, 'Turn'],
  ['backfist', 'backfist', 'Punches', 'Hand', 63, 0.447, 'Extension'],
  ['rising-block', 'rising block', 'Blocks & parries', 'Hand', 72, 0.47, 'Cover'],
  ['low-block', 'low block', 'Blocks & parries', 'Hand', 78, 0.507, 'Sweep'],
  ['parry', 'parry', 'Blocks & parries', 'Hand', 54, 0.409, 'Deflect'],
  ['slip', 'slip', 'Evasions', 'Head', 49, 0.399, 'Slip'],
  ['roll', 'roll', 'Evasions', 'Head', 75, 0.468, 'Dip'],
  ['sidestep', 'sidestep', 'Evasions', 'Foot', 98, 0.485, 'Shift'],
  ['pull-back', 'Pull back', 'Evasions', 'Head', 57, 0.446, 'Lean'],
]

export function solos(): Routine[] {
  return menu.flatMap(([kind, label, category, bone, frames, highlight, mark]) => {
    const both = kind !== 'pull-back'
    return sides.slice(0, both ? 2 : 1).map((side): Routine => {
      const leg = isLegMove(kind)
      const joint = bone === 'Head' ? bone : side + bone
      return {
        id: kind + (both ? '-' + side.toLowerCase() : ''),
        name: (both ? side + ' ' : '') + label,
        category,
        focus: joint,
        highlight,
        loop: true,
        intervals: frames + (side === 'Right' ? (leg ? 7 : 4) : 0),
        events:
          kind === 'sidestep'
            ? [
                [0.16, 'Open'],
                [0.36, 'Follow'],
                [0.485, 'Shift'],
                [0.65, 'Return'],
                [0.856, 'Close'],
              ]
            : leg
              ? [
                  [0.16, 'Transfer'],
                  [0.335, 'Lift'],
                  [highlight, mark],
                  [kind === 'axe-kick' ? 0.643 : 0.717, kind === 'axe-kick' ? 'Drop' : 'Return'],
                ]
              : [
                  [0.174, 'Load'],
                  [highlight, mark],
                  [0.754, 'Reset'],
                ],
        score: (t) => ({ solo: { kind, side, t } }),
      }
    })
  })
}

export function soloCue(b: State, { kind, side, t }: Solo) {
  if (isLegMove(kind)) return legMove(b, kind, side, t)
  if (kind === 'sidestep') return sidestep(b, side, t)
  if (kind === 'slip' || kind === 'roll' || kind === 'pull-back') return evade(b, kind, side, t)
  upper(b, kind, side, t)
}

/** Keep both hands in the frame of the gaze, including as the rib cage
 * travels underneath it. The roll has distinct lowering, traverse and
 * rising phases. Foreground and rear shoulder trade height along the arc. */
function evade(b: State, kind: Evade, side: Side, t: number) {
  const s = sign(side),
    slip = kind === 'slip',
    pull = kind === 'pull-back'
  const load = arc(t, 0, 0.279),
    settle = arc(t, 0.591, 1)
  const low = crest(t, 0.052, slip ? 0.399 : pull ? 0.446 : 0.468, 0.887, 0.73)
  const lateral = slip
    ? s * (low - 0.13 * load - 0.13 * settle)
    : pull
      ? -0.14 * low
      : s * (-0.82 * arc(t, 0.012, 0.659) + 1.02 * arc(t, 0.283, 0.95))
  const turn = pull ? -9 * low : slip ? 17 * lateral : 21 * lateral
  b.pelvis[0] += 0.074 * lateral - (pull ? 0.057 * low : 0)
  b.pelvis[1] -= (slip ? 0.053 : pull ? 0.037 : 0.186) * low + 0.012 * settle
  b.pelvis[2] += (pull ? -0.136 : slip ? 0.028 : 0.061) * low + 0.012 * (load + settle)
  b.hips[1] += 0.46 * turn
  b.hips[0] += (pull ? -3 : 6) * low
  b.chest[0] += (pull ? -22 : slip ? 6 : 17) * low + 3 * load
  b.chest[1] += turn
  b.chest[2] -= (slip ? 13 : 10) * lateral
  b.gaze[0] += (pull ? -3 : slip ? 1 : -5) * low + 1.5 * settle
  b.gaze[1] += 0.22 * turn
  b.gaze[2] -= (slip ? 8 : 5) * lateral
  b.feet.Right.heel += (pull ? -5 : 4) * low
  for (const leg of sides) {
    const a = b.arms[leg]
    b.feet[leg].pole += 0.42 * turn
    a.carry = 0.32 * low
    a.guardOffset = add(a.guardOffset, [
      0.014 * lateral,
      (0.032 + sign(leg) * 0.012 * lateral) * low,
      (pull ? 0.042 : -0.023) * low,
    ])
    a.spread += 0.068 * low
    a.lift += 3.8 * low
  }
}

/** Two moving anchors on the floor. Moving the outer foot before the
 * trailing one gives the torso room to follow without a crossover. */
function sidestep(b: State, side: Side, t: number) {
  const s = sign(side),
    travel = [s * 0.264, 0, s * 0.054] as V
  const shift = pulse(t, 0.025, 0.44, 0.51, 0.984)
  const pulses =
    arc(t, 0.01, 0.285) + 0.79 * arc(t, 0.218, 0.493) + arc(t, 0.49, 0.778) + 0.75 * arc(t, 0.694, 0.998)
  for (const foot of sides) {
    const lead = side === foot
    const [a, c, d, e] = lead ? [0.094, 0.248, 0.753, 0.918] : [0.287, 0.443, 0.548, 0.703]
    const step = pulse(t, a, c, d, e)
    const lift = arc(t, a - 0.026, c + 0.026) + arc(t, d - 0.026, e + 0.026)
    const f = b.feet[foot]
    f.ball = lerp(f.ball, add(f.ball, travel), step)
    f.lift += 0.048 * lift
    f.heel += 6 * lift
    f.pole += s * (3 * shift - 6 * step)
    b.arms[foot].guardOffset[1] += 0.019 * pulses - 0.028 * lift
    b.arms[foot].guardOffset[2] += sign(foot) * 0.019 * lift
    b.arms[foot].spread += 0.11 * lift
  }
  b.pelvis = lerp(b.pelvis, add(b.pelvis, travel), shift)
  b.pelvis[1] += 0.016 * pulses - 0.053 * (arc(t, 0, 0.465) + arc(t, 0.48, 1))
  const lean = s * (arc(t, 0.02, 0.443) - arc(t, 0.495, 0.968))
  b.chest[2] -= 5 * lean
  b.chest[1] += 5 * s * shift
  b.gaze[1] += s * 7 * arc(t, 0.012, 0.685)
  b.gaze[0] += 1.4 * pulses
}

/** Each upper body action gets its own wrist arc and swivel play. All
 * coordinates here are relative to the travelling shoulder socket. */
function upper(b: State, kind: ArmMove, side: Side, t: number) {
  const s = sign(side),
    rear = s < 0,
    a = b.arms[side],
    op = b.arms[rear ? 'Left' : 'Right']
  const elbow = kind === 'horizontal-elbow',
    back = kind === 'backfist',
    low = kind === 'low-block',
    high = kind === 'rising-block'
  const parry = kind === 'parry'
  const peak = elbow ? 0.478 : back ? 0.447 : low ? 0.507 : high ? 0.47 : 0.409
  const wind = arc(t, 0.015, peak - 0.036),
    release = arc(t, peak, 0.973)
  const reach = crest(
    t,
    back ? 0.156 : elbow ? 0.089 : 0.13,
    peak,
    parry ? 0.755 : 0.854,
    back ? 0.85 : 0.68,
  )
  const follow = pulse(t, 0.183, peak - 0.015, peak + 0.05, 0.902)
  const drive = pulse(t, 0.135, peak - 0.063, peak + 0.011, 0.858)
  const open = pulse(t, 0.063, 0.361, peak + 0.097, 0.909)
  const load = (elbow ? 19 : back ? -7 : low ? -12 : 5) * wind
  const yaw = elbow
    ? rear
      ? 75
      : 40
    : back
      ? rear
        ? 44
        : 18
      : low
        ? rear
          ? 20
          : 3
        : high
          ? rear
            ? 32
            : 12
          : 12
  b.hips[1] += s * (load * 0.64 - yaw * 0.69 * drive)
  b.chest[1] += s * (load - yaw * follow + (elbow ? 6 : 3) * release)
  b.chest[0] += (parry ? 1.8 : 4) * wind + (high ? -6 : low ? 3 : elbow ? 4 : 2) * reach
  b.chest[2] += s * (-4 * wind + (high ? -6 : low ? 6 : elbow ? 7 : 2) * follow)
  b.pelvis[0] +=
    s *
    ((elbow ? 0.052 : 0.026) * wind - (parry ? 0.03 : elbow ? 0.071 : 0.035) * drive + 0.008 * release)
  b.pelvis[1] +=
    (high ? 0.025 : low ? -0.052 : elbow ? 0.012 : -0.014) * drive -
    (high ? 0.064 : parry ? 0.015 : 0.046) * wind -
    0.017 * release
  b.pelvis[2] += (rear ? 0.078 : 0.037) * drive - 0.026 * wind - (parry ? 0.069 : 0) * reach
  b.gaze[1] += s * (0.2 * load - (elbow ? 12 : 4) * follow)
  b.gaze[0] += 3 * wind + (high ? -5 : low ? 4 : 1) * reach
  b.gaze[2] += s * (elbow ? 4 : 2) * follow
  const turn = (elbow ? 0.65 : parry ? 0.14 : 0.39) * yaw
  b.feet[side].heel += turn * 0.68 * pulse(t, 0.04, 0.315, 0.582, 0.999)
  b.feet[side].yaw -= s * turn * pulse(t, 0.171, 0.449, 0.544, 0.877)
  b.feet[side].pole -= s * (turn + 1) * drive
  b.feet[rear ? 'Left' : 'Right'].pole -= s * (elbow ? 8 : 4) * drive
  a.protract += (elbow ? 17 : parry ? 9 : 15) * follow - 6 * wind
  a.lift += (high ? 18 : low ? -6 : elbow ? 13 : 7) * follow
  op.protract += 4 * wind - 6 * follow
  op.carry = (elbow ? 0.66 : 0.34) * open
  op.guardOffset = add(op.guardOffset, [
    s * 0.014 * reach,
    (high || low ? -0.103 : 0.026) * follow,
    -0.036 * follow,
  ])
  op.spread += 0.11 * follow
  a.fingerTension += (parry ? -0.866 : 0.03) * open
  a.guardOffset = add(a.guardOffset, [
    s * (elbow ? 0.076 : -0.029) * wind,
    -(high ? 0.146 : 0.052) * wind - 0.023 * release,
    0.029 * wind,
  ])
  const forward = ramp(t, 0.256, peak + 0.071)
  let offset: V, pole: V, bend: number
  if (elbow) {
    offset = [-s * mix(0.02, 0.2, forward), 0.103, 0.096]
    pole = [s * mix(1, 0.16, forward), 0.19, mix(0.08, 1, forward)]
    bend = 134
    a.roll += 17 * open
  } else if (back) {
    const flick = ramp(t, 0.265, 0.47)
    a.guardOffset[0] -= s * 0.081 * wind
    offset = [s * mix(-0.25, 0.2, flick), 0.08 + 0.034 * reach, 0.445]
    pole = [s * 0.94, -0.28, 0.13]
    bend = 32
    a.roll -= 42 * open
  } else if (high) {
    offset = [-s * 0.239, 0.332, 0.18]
    pole = [s * 0.98, -0.31, 0.49]
    bend = 78
    a.roll += 42 * open
  } else if (low) {
    offset = [s * mix(-0.277, 0.125, forward), mix(0.136, -0.328, forward), 0.34]
    pole = [s * 0.62, -0.52, -0.876]
    bend = 29
    a.roll += 59 * open
  } else {
    offset = [-s * mix(0.02, 0.246, forward), 0.138, 0.349]
    pole = [s * 0.26, -1, -0.12]
    bend = 85
    a.roll += 39 * open
  }
  a.shape = {
    offset,
    pole,
    bend,
    fraction: high || low ? pulse(t, 0.124, peak, peak + 0.071, 0.875) : reach,
  }
}
