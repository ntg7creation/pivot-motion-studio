/** Independent, double-precision Euclidean math. Right handed, metres, active xyzw. */
export type V = [number, number, number]
export type Q = [number, number, number, number]
export const X: V = [1, 0, 0],
  Y: V = [0, 1, 0],
  Z: V = [0, 0, 1]
export const ZERO: V = [0, 0, 0],
  ID: Q = [0, 0, 0, 1]
export const deg = Math.PI / 180
export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
export const mix = (x: number, y: number, t: number) => x + t * (y - x)
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (v: V, f: number): V => [v[0] * f, v[1] * f, v[2] * f]
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (v: V) => Math.sqrt(dot(v, v))
export const unit = (v: V): V => mul(v, 1 / (len(v) || 1))
export const dist = (a: V, b: V) => len(sub(a, b))
export const along = (a: V, b: V, f: number) => add(a, mul(b, f))
export const lerp = (a: V, b: V, t: number) => along(a, sub(b, a), t)
export const reject = (a: V, n: V) => along(a, n, -dot(a, n))
export const angle = (a: V, b: V) => Math.atan2(len(cross(a, b)), dot(a, b))
export const dotQ = (a: Q, b: Q) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
export const scaleQ = (q: Q, s: number): Q => [q[0] * s, q[1] * s, q[2] * s, q[3] * s]
export const normalize = (q: Q) => scaleQ(q, 1 / Math.sqrt(dotQ(q, q)))
export const inv = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]]
export const product = ([x, y, z, w]: Q, [i, j, k, r]: Q): Q => [
  w * i + x * r + y * k - z * j,
  w * j + y * r + z * i - x * k,
  w * k + z * r + x * j - y * i,
  w * r - x * i - y * j - z * k,
]
export const compose = (...q: Q[]) => q.reduce(product, ID)
export function rotate(q: Q, v: V): V {
  const a: V = [q[0], q[1], q[2]]
  const t = mul(cross(a, v), 2)
  return add(along(v, t, q[3]), cross(a, t))
}
export function axis(a: V, r: number): Q {
  const [x, y, z] = mul(unit(a), Math.sin(r / 2))
  return [x, y, z, Math.cos(r / 2)]
}
export const rx = (d: number) => axis(X, d * deg)
export const ry = (d: number) => axis(Y, d * deg)
export const rz = (d: number) => axis(Z, d * deg)
export const qAngle = (a: Q, b: Q) => 2 * Math.acos(clamp(Math.abs(dotQ(a, b))))
export function slerp(a: Q, b: Q, t: number): Q {
  let c = dotQ(a, b)
  if (c < 0) {
    b = scaleQ(b, -1)
    c = -c
  }
  const r = Math.acos(clamp(c)),
    s = Math.sin(r)
  const u = c > 0.99999 ? 1 - t : Math.sin((1 - t) * r) / s,
    v = c > 0.99999 ? t : Math.sin(t * r) / s
  return normalize([a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v])
}
export function swing(a: V, b: V): Q {
  a = unit(a)
  b = unit(b)
  const d = dot(a, b)
  if (d < -0.99999999) return axis(cross(a, Math.abs(a[0]) < 0.9 ? X : Y), Math.PI)
  return normalize([...cross(a, b), 1 + d])
}
/** Fit a bind-space direction and transverse reference to a world frame. */
export function align(a: V, ref: V, b: V, target: V): Q {
  const s = swing(a, b),
    n = unit(b)
  const x = reject(rotate(s, ref), n),
    y = reject(target, n)
  return product(axis(n, Math.atan2(dot(n, cross(x, y)), dot(x, y))), s)
}
