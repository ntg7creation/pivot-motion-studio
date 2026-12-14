import { along, lerp, type V } from '../core/math'
import { Rig, sides } from '../core/rig'

/** Approximate segment mass fractions. A kinematic diagnostic, not measured
 * force-plate data. Fractions sum to one across both sides. */
export interface Particle {
  p: V
  mass: number
}
export function particles(r: Rig, p: V[]): Particle[] {
  const pt = (s: string) => p[r.id(s)]
  const out: Particle[] = [{ mass: 0.08, p: pt('Head') }]
  // Symmetric two-point quadrature includes each long segment's swing
  // contribution to angular momentum without moving its centre of mass.
  function segment(a: string, b: string, t: number, spread: number, w: number) {
    for (const k of [-1, 1]) out.push({ mass: w / 2, p: lerp(pt(a), pt(b), t + spread * k) })
  }
  segment('Hips', 'Neck', 0.485, 0.257, 0.5)
  for (const s of sides) {
    segment(s + 'UpLeg', s + 'Leg', 0.435, 0.267, 0.1)
    segment(s + 'Leg', s + 'Foot', 0.435, 0.262, 0.046)
    segment(s + 'Foot', s + 'ToeBase', 0.52, 0.32, 0.014)
    segment(s + 'Arm', s + 'ForeArm', 0.45, 0.27, 0.028)
    segment(s + 'ForeArm', s + 'Hand', 0.43, 0.26, 0.016)
    segment(s + 'Hand', s + 'HandMiddle1', 0.64, 0.32, 0.006)
  }
  return out
}
export function centroid(parts: Particle[]): V {
  let c: V = [0, 0, 0]
  for (const { mass, p } of parts) c = along(c, p, mass)
  return c
}
export function centerOfMass(r: Rig, p: V[]): V {
  return centroid(particles(r, p))
}
export const planar = (a: V): V => [a[0], 0, a[2]]
