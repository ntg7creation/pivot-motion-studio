import { add, along, lerp, mul, sub, type V, ZERO } from '../core/math'
import { sides } from '../core/rig'
import type { State } from './director'
import { pulse } from './curves'

/** A damped 3-vector follower. Semi-implicit Euler at 240 Hz with linear
 * subframe targets. The displacement from the command, rather than the
 * filtered command itself, drives secondary motion. */
class Follower {
  private previous: V
  private x: V
  private v: V = ZERO
  constructor(
    initial: V,
    private rate: number,
    private damping: number,
  ) {
    this.x = this.previous = [...initial]
  }
  next(goal: V) {
    const h = 1 / 240,
      w = 2 * Math.PI * this.rate
    for (let k = 1; k <= 4; k++) {
      const target = lerp(this.previous, goal, k / 4)
      const acc = along(mul(sub(target, this.x), w * w), this.v, -2 * w * this.damping)
      this.v = along(this.v, acc, h)
      this.x = along(this.x, this.v, h)
    }
    this.previous = [...goal]
    return sub(this.x, goal)
  }
}
export function followThrough(states: State[]) {
  const translation = new Follower(states[0].pelvis, 3.9, 0.68)
  const orientation = new Follower(states[0].chest, 4.4, 0.64)
  for (let i = 0; i < states.length; i++) {
    const b = states[i]
    // Fade at clip boundaries to retain the common, clean splice poses.
    const blend = pulse(i, 0, 7, states.length - 11, states.length - 1)
    const delta = mul(translation.next(b.pelvis), blend)
    const [pitch, yaw, roll] = mul(orientation.next(add(b.chest, [0, b.facing, 0])), blend)
    b.chest = add(b.chest, [0.08 * pitch, 0.045 * yaw, 0.12 * roll])
    b.gaze = add(b.gaze, [0.175 * pitch + delta[2] * 20, 0.11 * yaw, 0.21 * roll - delta[0] * 19])
    for (const side of sides) {
      const s = side === 'Left' ? 1 : -1,
        a = b.arms[side]
      const k = 1 - (a.strike?.reach ?? a.sweep ?? 0)
      a.guardOffset = along(
        a.guardOffset,
        add(mul(delta, 0.33), [yaw * 0.00063, s * roll * 0.0009, -s * yaw * 0.00075]),
        k,
      )
      a.lift += 0.16 * roll * s + delta[1] * 36
      a.protract -= 0.055 * yaw * s
      a.roll += 0.13 * yaw * s + 0.22 * pitch
    }
  }
}
