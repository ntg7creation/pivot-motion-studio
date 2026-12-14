import {
  add,
  align,
  along,
  angle,
  axis,
  compose,
  cross,
  deg,
  dot,
  inv,
  len,
  lerp,
  mul,
  product,
  reject,
  rotate,
  rx,
  ry,
  slerp,
  sub,
  swing,
  unit,
  X,
  Y,
  Z,
  type V,
  type Q,
} from '../core/math'
import { Body, type Side } from '../core/rig'

export const sign = (side: Side) => (side === 'Left' ? 1 : -1)

/** Gentle exponential approach to the reach boundary. With a hard clamp,
 * elbow angular velocity approaches infinity at the straight configuration. */
export function softLimit(x: number, limit: number, margin: number) {
  const d = x - limit + margin
  return d <= 0 ? x : limit - margin * Math.exp(-d / margin)
}
interface Solution {
  upper: Q
  lower: Q
  bend: number
  mid: V
}
/** Two-link reach with a pole vector. Preserve the bind-space hinge axis
 * on both halves, including the small natural carrying angle of the arm. */
export function reach(start: V, goal: V, pole: V, a: V, b: V, arm = false): Solution {
  const v = sub(goal, start),
    dir = unit(v),
    l1 = len(a),
    l2 = len(b)
  const limit = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos((arm ? 9 : 6) * deg))
  const minimum = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos((arm ? 144 : 148) * deg))
  const d = -softLimit(-softLimit(len(v), limit, arm ? 0.017 : 0.007), -minimum, 0.016)
  const alongAxis = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const rad = Math.sqrt(Math.max(0, l1 * l1 - alongAxis * alongAxis))
  const normal = unit(reject(pole, dir))
  const u = along(mul(dir, alongAxis), normal, rad)
  const l = sub(mul(dir, d), u)
  const plane = cross(normal, dir),
    bindPlane = cross(a, b)
  return {
    upper: align(a, bindPlane, u, plane),
    lower: align(b, bindPlane, l, plane),
    mid: add(start, u),
    bend: angle(u, l),
  }
}

/** Use the remaining swivel degree of freedom to clear the chest.
 * Both links turn about the same shoulder-to-wrist line, preserving reach
 * and flexion. The clearance function expands the elliptical rib cage
 * by the local upper-arm radius. A damped scalar Jacobian avoids hard
 * pose switches near tangency. All dimensions refer to the bind asset. */
function clearRibs(b: Body, ik: Solution, start: V, a: V, f: V) {
  const chest = inv(b.orientation('Chest'))
  const socket = rotate(chest, sub(start, b.pos('Chest')))
  const u = rotate(ik.upper, a)
  const direction = unit(add(u, rotate(ik.lower, f)))
  const axisLocal = rotate(chest, direction)
  const upper = rotate(chest, u),
    tangent = cross(axisLocal, upper)
  let moment = 0,
    mass = 0
  for (const fraction of [0.69, 0.8, 0.91]) {
    const [x, y, z] = along(socket, upper, fraction)
    const width = 0.246 + 0.015 * Math.tanh((y + 0.054) / 0.072)
    const depth = 0.213 + 0.006 * Math.tanh((y + 0.064) / 0.083)
    const rho = Math.hypot(x / width, (z - 0.069) / depth)
    const derivative =
      (fraction * ((x * tangent[0]) / width ** 2 + ((z - 0.069) * tangent[2]) / depth ** 2)) / rho
    const need = 0.044 * Math.log1p(Math.exp((1.01 - rho) / 0.044))
    const importance = Math.exp((1 - rho) / 0.076)
    moment += importance * need * derivative
    mass += importance * (derivative * derivative + 0.055)
  }
  const theta = 0.46 * Math.tanh((1.15 * moment) / (0.46 * (mass + 1e-6)))
  const correction = axis(direction, theta)
  ik.upper = product(correction, ik.upper)
  ik.lower = product(correction, ik.lower)
}

/** Two long bones plus a rolling distal forearm. Pronation is shared
 * between both forearm links so the wrist seam never takes the full twist. */
export interface ArmBlend {
  offset: V
  pole: V
  fraction: number
  bend?: number
  line?: V
}
export function arm(
  b: Body,
  side: Side,
  goal: V,
  pole: V,
  roll: number,
  curl: number,
  flex = 0,
  blend?: ArmBlend,
) {
  const s = sign(side),
    prefix = side + 'Hand',
    r = b.rig
  const a = r.offset(side + 'ForeArm'),
    h = r.offset(prefix),
    f = add(r.offset(side + 'ForeArmTwist'), h)
  const start = b.start(side + 'Arm')
  const ik = reach(start, goal, pole, a, f, true)
  if (blend) {
    // Blend the humeral orientations and use a *scalar* hinge angle.
    // The straight-line wrist chord can pass arbitrarily close to the
    // shoulder, making its pole projection (and hence the hand) flip.
    const initialForearm = ik.lower
    const target = reach(start, add(start, blend.offset), blend.pole, a, f, true)
    const q = blend.fraction
    // As the clavicle advances the old guard target moves too close to
    // the socket. Fade its bend toward the lead/rear reference early so
    // the guard IK limit does not introduce a hitch during extension.
    const fromAngle = blend.line
      ? ik.bend + ((s > 0 ? 128 : 111) * deg - ik.bend) * (1 - (1 - q) ** 4)
      : ik.bend
    const bend =
      fromAngle + ((blend.bend === undefined ? target.bend : deg * blend.bend) - fromAngle) * q
    ik.upper = slerp(ik.upper, target.upper, q)
    ik.lower = product(ik.upper, axis(cross(a, f), bend - angle(a, f)))
    if (blend.line) {
      // Guide the middle knuckle in the transverse and vertical axes.
      // Elbow flexion determines reach, hence the positive depth root.
      // A common swing preserves the hinge and both segment lengths.
      const palm = len(r.offset(prefix + 'Middle1'))
      const v = mul(f, 1 + palm / len(f))
      const from = add(sub(ik.mid, start), rotate(initialForearm, v))
      const to = sub(add(b.root, blend.line), start)
      const guide = lerp(from, to, q)
      const chord = add(rotate(ik.upper, a), rotate(ik.lower, v))
      const z = Math.sqrt(Math.max(0.0001, dot(chord, chord) - guide[0] ** 2 - guide[1] ** 2))
      const fix = swing(chord, [guide[0], guide[1], z])
      ik.upper = product(fix, ik.upper)
      ik.lower = product(fix, ik.lower)
    }
  }
  clearRibs(b, ik, start, a, f)
  b.global(side + 'Arm', ik.upper)
  const twist = (fraction: number) => product(ik.lower, axis(f, roll * deg * s * fraction))
  b.global(side + 'ForeArm', twist(0.28))
  b.global(side + 'ForeArmTwist', twist(0.8))
  const middle = r.offset(prefix + 'Middle1')
  const thumb = unit(reject(sub(r.offset(prefix + 'Index1'), r.offset(prefix + 'Pinky1')), unit(middle)))
  const palm = unit(mul(cross(middle, thumb), s))
  const wrist = compose(twist(1), align(middle, thumb, f, thumb), axis(thumb, -s * flex * deg))
  b.global(prefix, wrist)
  fingers(b, side, curl, unit(middle), thumb, palm)
}

/** Set each phalanx from the measured palm frame, compensating for the
 * existing curve in the A-pose. The reach multipliers allow for the
 * measured length of each finger and the thickness of the palm wrap. */
function fingers(b: Body, side: Side, c: number, forward: V, thumb: V, palm: V) {
  const r = b.rig,
    s = sign(side),
    hand = side + 'Hand'
  const wrist = b.orientation(hand)
  for (const [i, digit] of ['Index', 'Middle', 'Ring', 'Pinky'].entries()) {
    const line = hand + digit,
      knuckle = r.offset(line + '1')
    const closure = softLimit(1.105 * c, 1, 0.102) * [0.805, 0.866, 0.776, 0.708][i]
    const spread = dot(knuckle, thumb) * 1.6
    const dir = unit(
      along(forward, thumb, spread * (1 - 0.86 * c) + [-0.12, -0.022, 0.012, 0.064][i] * Math.min(1, c)),
    )
    const hinge = mul(thumb, -s)
    let angle = 0
    for (let j = 1; j <= 3; j++) {
      angle += [72 + 3 * i, 83 + 2 * i, 55][j - 1] * closure + [8, 14, 6][j - 1]
      const aim = rotate(axis(hinge, angle * deg), dir)
      const bind = r.offset(line + Math.min(3, j + 1))
      b.global(line + j, product(wrist, align(bind, hinge, aim, hinge)))
    }
  }
  const t = hand + 'Thumb'
  const toward = (a: number, b: number, d: number) =>
    unit(add(mul(forward, a), add(mul(thumb, b), mul(palm, d))))
  // Draw the thumb back as the index comes around, then lay it across
  // the outside of the fingers. A direct blend cuts through both digits.
  const bias = Math.sin(Math.PI * Math.min(1, Math.max(0, (c - 0.335) / 0.665))) ** 3
  const closed = [
    toward(0.285, 0.39, 0.88),
    toward(0.672 - 0.31 * bias, -0.127 + 0.19 * bias, 0.736 + 0.12 * bias),
    toward(0.57 - 0.399 * bias, -0.81, -0.064 + 0.21 * bias),
  ]
  const u = Math.min(1, Math.max(0, c)),
    blend = u * u * (3 - 2 * u)
  for (let j = 1; j <= 3; j++) {
    const bind = r.offset(t + Math.min(3, j + 1))
    const aim = unit(lerp(unit(bind), closed[j - 1], blend))
    b.global(t + j, product(wrist, align(bind, forward, aim, forward)))
  }
}

export interface Plant {
  ball: V
  yaw: number
  heel: number
  lift: number
}
export interface Flight {
  weight: number
  /** World orientation of the thigh relative to a vertical, forward frame. */
  thigh: Q
  bend: number
  plantar: number
}

export function leg(b: Body, side: Side, stance: Plant, poleYaw: number, flight?: Flight) {
  const r = b.rig,
    a = r.offset(side + 'Leg'),
    l = r.offset(side + 'Foot')
  const toe = r.offset(side + 'ToeBase')
  const foot = compose(ry(stance.yaw), rx(stance.heel))
  const target = sub(along(stance.ball, Y, stance.lift), rotate(foot, toe))
  const ik = reach(b.start(side + 'UpLeg'), target, rotate(ry(poleYaw), Z), a, l)
  let upper = ik.upper,
    lower = ik.lower,
    shoe = foot,
    toes = ry(stance.yaw)
  if (flight) {
    // In flight, solve the femur and the knee hinge directly. Interpolating
    // two independent ankle and knee paths can invert the knee near extension.
    const n = cross(a, l),
      straight: V = [0, -1, 0]
    const bindA = align(a, n, straight, X),
      bindB = align(l, n, straight, X)
    const thigh = slerp(product(ik.upper, inv(bindA)), flight.thigh, flight.weight)
    const shin = product(thigh, rx(ik.bend / deg + (flight.bend - ik.bend / deg) * flight.weight))
    upper = product(thigh, bindA)
    lower = product(shin, bindB)
    const supportShin = product(ik.lower, inv(bindB))
    const ankle = slerp(product(inv(supportShin), foot), rx(flight.plantar), flight.weight)
    shoe = product(shin, ankle)
    toes = product(shoe, rx(-stance.heel * (1 - flight.weight)))
  }
  b.global(side + 'UpLeg', upper)
  b.global(side + 'Leg', lower)
  b.global(side + 'Foot', shoe)
  b.global(side + 'ToeBase', toes)
}
