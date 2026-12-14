import { clamp, mix } from '../core/math'
/** Closed-form minimum integrated squared jerk between stationary states. */
export function ease(x: number) {
  x = clamp(x)
  return x * x * x * (10 + x * (-15 + 6 * x))
}
export const ramp = (t: number, a: number, b: number) => ease((t - a) / (b - a))
export const pulse = (t: number, a: number, b: number, c: number, d: number) =>
  ramp(t, a, b) - ramp(t, c, d)
export const arc = (t: number, a: number, b: number) => Math.sin(Math.PI * clamp((t - a) / (b - a))) ** 3
export const wave = (t: number, phase = 0) =>
  Math.sin((t + phase) * Math.PI * 2) - Math.sin(phase * Math.PI * 2)

/** An accent needs a rounded peak with a finite restoring acceleration.
 * Match curvature on both sides even when the recovery takes longer.
 * The quintic component keeps acceleration at both outer endpoints zero. */
export function crest(t: number, a: number, peak: number, b: number, rounding = 0.76) {
  const half = t < peak ? peak - a : b - peak
  const u = clamp(1 - Math.abs(t - peak) / half)
  const proportion = rounding * (half / Math.max(peak - a, b - peak)) ** 2
  return mix(ease(u), u ** 3 * (4 - 3 * u), proportion)
}

/** C2 clamped cubic spline, zero endpoint velocity and a tridiagonal
 * solve for curvature. Interior waypoints preserve through-velocity. */
export function spline(keys: [number, number][]) {
  const n = keys.length,
    x = keys.map((k) => k[0]),
    y = keys.map((k) => k[1])
  const h = x.slice(1).map((v, i) => v - x[i])
  const u = h.map((v, i) => (y[i + 1] - y[i]) / v)
  const a: number[] = [],
    d: number[] = []
  for (let i = 0; i < n; i++) {
    const left = h[i - 1] || 0,
      right = h[i] || 0
    const denominator = 2 * (left + right) - left * (a[i - 1] || 0)
    a.push(right / denominator)
    d.push((6 * ((u[i] || 0) - (u[i - 1] || 0)) - left * (d[i - 1] || 0)) / denominator)
  }
  for (let i = n - 2; i >= 0; i--) d[i] -= a[i] * d[i + 1]
  return (t: number) => {
    if (t <= x[0]) return y[0]
    if (t >= x[n - 1]) return y[n - 1]
    let i = 0
    while (t > x[i + 1]) i++
    const b = (t - x[i]) / h[i],
      a = 1 - b
    return (
      mix(y[i], y[i + 1], b) + (((a * a * a - a) * d[i] + (b * b * b - b) * d[i + 1]) * h[i] * h[i]) / 6
    )
  }
}
