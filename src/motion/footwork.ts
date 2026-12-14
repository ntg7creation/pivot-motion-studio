import { add, lerp, rotate, ry } from '../core/math'
import { sides } from '../core/rig'
import { sign } from '../solver/limbs'
import type { State } from './director'
import { ramp, arc } from './curves'

export interface Turn {
  degrees: number
  phase: number
  returning: boolean
}

/** Author the step in the floor frame, and express the anchors in a
 * continuously turning working frame. This avoids spinning the planted
 * foot when the torso changes direction. Retrace in reverse step order. */
export function turnCue(s: State, { degrees, phase: t, returning }: Turn) {
  const first = degrees > 0 ? 'Left' : 'Right'
  const facing = (s.facing = degrees * ramp(t, 0.105, 0.87))
  const dr = degrees * (returning ? -1 : 1)
  for (const side of sides) {
    const leading = side === first,
      foot = s.feet[side]
    const start = leading ? 0.162 : 0.545,
      end = leading ? 0.425 : 0.81
    const weight = ramp(t, start, end),
      swing = arc(t, start - 0.018, end + 0.018)
    const dest = rotate(ry(degrees), foot.ball)
    const world = add(lerp(foot.ball, dest, weight), [
      sign(side) * 0.037 * swing,
      0,
      (leading ? 0.023 : -0.019) * swing,
    ])
    foot.ball = rotate(ry(-facing), world)
    foot.yaw += degrees * weight - facing
    foot.pole += 0.69 * (degrees * weight - facing)
    foot.lift += (leading ? 0.045 : 0.058) * swing
    foot.heel += (leading ? 6 : 10) * swing
    s.arms[side].guardOffset[1] -= 0.022 * swing
    s.arms[side].guardOffset[2] += (leading ? 1 : -1) * 0.026 * arc(t, 0.1, 0.84)
  }
  const firstStep = arc(t, 0, 0.55),
    secondStep = arc(t, 0.39, 1)
  s.pelvis[1] -= 0.036 * arc(t, 0.02, 0.98) + 0.018 * (firstStep + secondStep)
  s.hips[1] -= 0.13 * dr * arc(t, 0.02, 0.92)
  s.chest[1] += 0.12 * dr * arc(t, 0.03, 0.86)
  s.chest[2] += sign(first) * 3.5 * (firstStep - secondStep)
  s.gaze[1] += 0.37 * dr * arc(t, returning ? 0.31 : 0.017, returning ? 0.983 : 0.69)
  s.gaze[0] += 2.6 * (firstStep + secondStep)
}
