import { add, along, clamp, dist, dot, mul, rotate, sub, X, Z, ZERO, type V } from '../core/math'
import { Rig, sides, type Contact, type World } from '../core/rig'
import { particles, centroid, planar, type Particle } from './mass'

export const gravity = 9.81
interface Instant {
  particles: Particle[]
  center: V
  polygon: V[]
  single: boolean
}
export const turn = (a: V, b: V, c: V) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])
function hull(points: V[]) {
  const chain = (points: V[]) => {
    const stack: V[] = []
    for (const pt of points) {
      while (stack.length > 1 && turn(stack.at(-2)!, stack.at(-1)!, pt) <= 0) stack.pop()
      stack.push(pt)
    }
    stack.pop()
    return stack
  }
  points.sort((a, b) => a[0] - b[0] || a[2] - b[2])
  return chain(points).concat(chain(points.reverse()))
}
/** Approximate contact polygon in metres. Forefoot pivots have a narrow
 * patch around the MTP joint. A flat sole adds the back of the heel. */
export function instant(r: Rig, w: World, contacts: Contact[]): Instant {
  const points: V[] = []
  sides.forEach((s, i) => {
    if (contacts[i] === 'air') return
    const k = r.id(s + 'ToeBase'),
      center = planar(w.p[k])
    const x = rotate(w.q[k], X),
      z = rotate(w.q[k], Z)
    for (const d of [-1, 1]) {
      points.push(planar(along(along(center, x, 0.044 * d), z, 0.055)))
      points.push(planar(along(along(center, x, 0.044 * d), z, -0.029)))
      if (contacts[i] === 'flat') points.push(planar(along(along(center, x, 0.033 * d), z, -0.178)))
    }
  })
  const p = particles(r, w.p)
  return { particles: p, center: centroid(p), polygon: hull(points), single: contacts.includes('air') }
}
export function closestPoint(p: V, polygon: V[]): V {
  let closest = p,
    best = Infinity,
    inside = true
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length]
    if (turn(a, b, p) < 0) inside = false
    const ab = sub(b, a)
    const q = along(a, ab, clamp(dot(sub(p, a), ab) / Math.max(1e-12, dot(ab, ab))))
    const d = dist(p, q)
    if (d < best) {
      best = d
      closest = q
    }
  }
  return inside ? p : closest
}
/** Discrete moment balance about the ground. Transverse moment divided
 * by body weight has units of metres. Project the force onto the feasible
 * patch and retain the moment error, avoiding division by small forces. */
export function residual(track: Instant[], i: number, hz: number, dual: V = ZERO) {
  const m = track[i]
  let vx = 0,
    vy = 0,
    vz = 0,
    sx = 0,
    sz = 0
  for (const [j, { p, mass }] of m.particles.entries()) {
    const prev = track[i - 1].particles[j].p,
      next = track[i + 1].particles[j].p
    const ax = (prev[0] + next[0] - 2 * p[0]) * hz ** 2
    const ay = (prev[1] + next[1] - 2 * p[1]) * hz ** 2
    const az = (prev[2] + next[2] - 2 * p[2]) * hz ** 2
    vx += mass * ax
    vy += mass * ay
    vz += mass * az
    sx += (mass * (p[0] * (gravity + ay) - p[1] * ax)) / gravity
    sz += (mass * (p[2] * (gravity + ay) - p[1] * az)) / gravity
  }
  const weight = 1 + vy / gravity
  const pressure: V = [sx, 0, sz]
  const target = closestPoint(mul(add(pressure, dual), 1 / Math.max(0.05, weight)), m.polygon)
  const error = along(pressure, target, -weight)
  return { error, weight, horizontal: Math.hypot(vx, vz), vertical: vy, target }
}
