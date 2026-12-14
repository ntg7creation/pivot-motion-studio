import {
  add,
  along,
  compose,
  len,
  lerp,
  mix,
  product,
  rotate,
  rx,
  ry,
  rz,
  slerp,
  sub,
  type V,
  type Q,
  Y,
} from '../core/math'
import { Body, Rig, sides, type Side, type Sample, type Contact } from '../core/rig'
import { arm, leg, sign, type ArmBlend } from '../solver/limbs'
import { direct, kick, other, type State, type Score } from './director'
import { centerOfMass, planar } from '../solver/mass'
import { pulse, ramp } from './curves'
import { isLegMove } from './leg-styles'

const posture = ([pitch, yaw, roll]: V) => compose(rx(pitch), rz(roll), ry(yaw))

/** Vertical feasibility pass. Cap the pelvis smoothly before either of
 * the legs would be forced to straighten and release a ground anchor. */
function rootHeight(r: Rig, b: State, hips: Q) {
  let y = b.pelvis[1]
  for (const side of sides) {
    const f = b.feet[side],
      w = f.flight?.weight ?? 0
    const a = r.offset(side + 'Leg'),
      l = r.offset(side + 'Foot')
    const delta = rotate(hips, r.offset(side + 'UpLeg'))
    const ankle = sub(
      along(f.ball, Y, f.lift),
      rotate(compose(ry(f.yaw), rx(f.heel)), r.offset(side + 'ToeBase')),
    )
    const dx = b.pelvis[0] + delta[0] - ankle[0],
      dz = b.pelvis[2] + delta[2] - ankle[2]
    const top =
      ankle[1] - delta[1] + Math.sqrt(Math.max(0.1, (len(a) + len(l) - 0.009) ** 2 - dx * dx - dz * dz))
    // A fully airborne leg imposes no vertical bound. Even at extreme
    // separation from its old anchor it must leave the pelvis free.
    const limit = top + (len(a) + len(l)) * w,
      temperature = 0.008
    y -= temperature * Math.log1p(Math.exp((y - limit) / temperature))
  }
  return y
}
function solveArm(b: Body, state: State, side: Side) {
  const s = sign(side),
    a = state.arms[side],
    g = a.armGuard
  b.set(side + 'Shoulder', compose(ry(-s * a.protract), rz(s * a.lift)))
  const shoulder = b.start(side + 'Arm'),
    head = b.pos('Head')
  // Give the fingertips clearance past the shorts, even as the rear leg
  // passes under the hand. Relax the nearer hand slightly farther forward.
  const hang = add(shoulder, [
    s * ((s > 0 ? 0.107 : 0.084) - 0.008 * state.breath) + a.guardOffset[0],
    s > 0 ? -0.529 : -0.525,
    (s > 0 ? 0.064 : 0.079) + 0.008 * state.breath + a.guardOffset[2],
  ])
  const yaw = (a.carry ?? 0) * (state.chest[1] + 27)
  const anchor = rotate(ry(yaw), [s * 0.134, s > 0 ? -0.133 : -0.111, s > 0 ? 0.243 : 0.163])
  const guard = add(add(head, anchor), a.guardOffset)
  let goal = lerp(hang, guard, g)
  goal[2] += 0.166 * Math.sin(g * Math.PI)
  let pole: V = [s * (0.19 + a.spread), mix(-0.05, -1, g), mix(-1, -0.32, g)]
  let roll = 8 * g + a.roll
  let blend: ArmBlend | undefined = a.shape
  if (a.strike) {
    const { kind, reach: q, travel, fan, load } = a.strike
    if (kind === 'Straight') {
      goal[2] -= 0.033 * load
      const back = a.returnArc ?? 0
      blend = {
        offset: [-s * (s > 0 ? 0.024 : 0.06), 0.109 - 0.052 * back, 0.542],
        pole: [s * (0.51 - 0.25 * back), -1, -0.125],
        fraction: q,
        bend: 13,
        line: [(s > 0 ? -0.004 : -0.038) + s * 0.046 * back, (s > 0 ? 0.6 : 0.606) - 0.033 * back, 0],
      }
      roll += 69 * q
    } else if (kind === 'Hook') {
      goal = add(goal, [s * 0.154 * fan, -0.046 * load, 0.029 * fan])
      const back = a.returnArc ?? 0
      goal = lerp(goal, add(shoulder, [-s * 0.168, 0.076 - 0.054 * back, 0.319 - 0.044 * back]), q)
      pole = lerp(pole, [s * 1, -0.105 - 0.47 * back, 0.13], fan)
      roll += 37 * travel
    } else {
      goal = add(goal, [s * 0.057 * load, -0.225 * load, -0.054 * load + 0.086 * fan])
      goal = lerp(goal, add(shoulder, [-s * 0.137, 0.14, 0.304]), q)
      pole = lerp(pole, [s * 0.135, -0.91, -0.55], fan)
      roll -= 58 * fan
    }
  }
  if (a.sweep) {
    const swing = a.sweep
    const chest = b.orientation('Chest')
    blend = {
      offset: rotate(chest, [s * 0.372, -0.244, -0.258]),
      pole: rotate(chest, [s * 0.31, -0.36, -1]),
      fraction: swing,
    }
    roll += 32 * swing
  }
  arm(b, side, goal, pole, roll, mix(0.12, 0.952, g) + a.fingerTension, mix(3, -2, g), blend)
}

export function solve(r: Rig, state: State): Body {
  const [pitch, yaw, roll] = state.hips
  const hips = compose(ry(yaw), rx(pitch), rz(roll)),
    chest = posture(state.chest),
    head = posture(state.gaze)
  const root: V = [state.pelvis[0], rootHeight(r, state, hips), state.pelvis[2]]
  const b = new Body(r, root, hips)
  b.global('Spine', slerp(hips, chest, 0.19))
  b.global('Spine1', slerp(hips, chest, 0.41))
  b.global('Spine2', slerp(hips, chest, 0.69))
  b.global('Chest', chest)
  b.global('Neck', product(slerp(chest, head, 0.54), rx(6 * state.guard)))
  b.global('Head', head)
  for (const side of sides) {
    const f = state.feet[side]
    const tension = Math.max(
      state.arms.Left.strike?.fan ?? 0,
      state.arms.Right.strike?.fan ?? 0,
      state.feet.Left.flight?.weight ?? 0,
      state.feet.Right.flight?.weight ?? 0,
    )
    const close = mix(0.056 * state.guard + 0.067 * tension, 1, state.blink)
    b.set(
      side + 'Eye',
      compose(ry(-sign(side) * 1.15 + state.look - 0.55 * state.gaze[1]), rx(-state.gaze[0] * 0.82)),
    )
    b.set(side + 'UpperLid', rx(30 * close))
    b.set(side + 'LowerLid', rx(-7 * close))
    leg(b, side, f, f.pole, f.flight)
    solveArm(b, state, side)
  }
  return b
}

/** Translation changes both leg solutions but preserves the upper body
 * relative to the pelvis. Reuse that FK across solver iterations. */
export function refitLegs(b: Body, state: State) {
  const y = rootHeight(b.rig, state, b.world[0])
  const p: V = [state.pelvis[0], y, state.pelvis[2]]
  const delta = sub(p, b.root)
  for (let k = 0; k < 3; k++) b.root[k] = p[k]
  for (let i = 1; i < b.positions.length; i++) b.positions[i] = add(b.positions[i], delta)
  for (const side of sides) {
    const f = state.feet[side]
    leg(b, side, f, f.pole, f.flight)
  }
}

/** Shift the mass projection toward the support area before the lifting
 * foot leaves the ground. Retain some excursion for dynamic counterbalance.
 * Re-solve the whole chain so neither planted foot moves with the pelvis. */
export function balance(r: Rig, state: State, score: Score) {
  const action =
    score.solo && isLegMove(score.solo.kind)
      ? score.solo
      : score.actions?.find((a) => kick(a.kind) && a.t >= 0 && a.t <= 1)
  const step = score.turn?.phase ?? score.transition
  const firstSupport = score.turn && score.turn.degrees > 0 ? 'Right' : 'Left'
  const support = action ? other(action.side) : (step ?? 0) < 0.48 ? firstSupport : other(firstSupport)
  const amount =
    action?.t !== undefined
      ? 0.86 * pulse(action.t, 0.025, 0.311, 0.684, 0.988)
      : step === undefined
        ? 0
        : step < 0.48
          ? 0.65 * pulse(step, 0, 0.226, 0.285, 0.48)
          : 0.81 * pulse(step, 0.48, 0.674, 0.724, 1)
  let b = solve(r, state)
  if (amount > 0) {
    const target = lerp(
      b.pos(support + 'Foot'),
      b.pos(support + 'ToeBase'),
      0.43 + 0.55 * ramp(state.feet[support].heel, 0, 14),
    )
    const error = planar(sub(target, centerOfMass(r, b.positions)))
    state.pelvis = along(state.pelvis, error, amount)
    b = solve(r, state)
  }
  return b
}

export function sample(rig: Rig, score: Score, heading = 0, state = direct(rig, score)): Sample {
  return place(rig, state, balance(rig, state, score), heading)
}
export function place(rig: Rig, state: State, { root, rotations }: Body, heading: number): Sample {
  const aim = ry(heading + state.facing)
  const pose = { root: rotate(aim, root), rotations }
  rotations[0] = product(aim, rotations[0])
  return { ...pose, positions: rig.fk(pose).p, contacts: contactsOf(state) }
}
export function contactsOf(state: State) {
  return sides.map((side) => {
    const f = state.feet[side]
    return f.lift > 0.000001 || (f.flight?.weight ?? 0) > 0 ? 'air' : f.heel > 0.25 ? 'ball' : 'flat'
  }) as [Contact, Contact]
}
