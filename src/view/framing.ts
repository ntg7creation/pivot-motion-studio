import { along, clamp, deg, dot, sub, type V } from '../core/math'
import type { Clip } from '../core/rig'

export const fov = 29
export const angles: Record<string, [number, number]> = {
  free: [-48, 8],
  front: [0, 0],
  side: [90, 0],
  back: [180, 0],
  top: [0, 89.999],
}

function envelope(name: string) {
  if (name === 'Head') return 0.176
  if (name === 'Hips' || name === 'Chest') return 0.158
  if (name.endsWith('UpLeg')) return 0.112
  if (name.endsWith('ToeBase')) return 0.094
  if (name.endsWith('Foot')) return 0.101
  if (name.endsWith('Arm') || name.endsWith('Leg')) return 0.086
  if (/Hand.+\d|Eye|Lid/.test(name)) return 0.036
  return 0.085
}

/** Fit one fixed perspective frustum to every sample, including outstretched
 * limbs. Each side is a half-space. A joint sphere of radius r requires
 * u - shift + k*z + r*sqrt(1+k*k) <= k*distance along that edge.
 * Solve for the smallest feasible distance, then prefer the original
 * composition within the feasible range of shifts. No per-frame camera drift. */
export function fitMotion(
  clip: Clip,
  azimuth: number,
  elevation: number,
  aspect: number,
  preferred: V,
  distance: number,
  limits = [0.91, 0.91, 0.91, 0.91],
  recenter = false,
) {
  const a = azimuth * deg,
    e = elevation * deg
  const sa = Math.sin(a),
    ca = Math.cos(a),
    se = Math.sin(e),
    ce = Math.cos(e)
  const right: V = [ca, 0, -sa],
    up: V = [-sa * se, ce, -ca * se],
    normal: V = [sa * ce, se, ca * ce]
  const tangent = Math.tan(fov * deg * 0.5)
  const k = limits.map((margin, i) => tangent * margin * (i < 2 ? aspect : 1))
  const offsets = clip.skeleton.joints.map((j) => k.map((t) => envelope(j.name) * Math.hypot(1, t)))
  const m = [-Infinity, -Infinity, -Infinity, -Infinity]
  for (const f of clip.frames) {
    for (let i = 0; i < f.positions.length; i++) {
      const v = sub(f.positions[i], preferred)
      const x = dot(v, right),
        y = dot(v, up),
        z = dot(v, normal)
      const r = offsets[i]
      m[0] = Math.max(m[0], x + k[0] * z + r[0])
      m[1] = Math.max(m[1], -x + k[1] * z + r[1])
      m[2] = Math.max(m[2], y + k[2] * z + r[2])
      m[3] = Math.max(m[3], -y + k[3] * z + r[3])
    }
  }
  const needed = (j: number) => (m[j] + m[j + 1]) / (k[j] + k[j + 1])
  const radius = Math.max(distance, needed(0), needed(2))
  const shift = (j: number) =>
    recenter ? m[j] - k[j] * needed(j) : clamp(0, m[j] - k[j] * radius, k[j + 1] * radius - m[j + 1])
  const center = along(along(preferred, right, shift(0)), up, shift(2))
  return { azimuth, elevation, radius, center }
}

export function cameraFor(clip: Clip, name: string, width: number, height: number, focus = false) {
  const aspect = width / height
  const [az, el] = angles[name]
  const azimuth = name === 'free' ? (clip.heading ? 0 : clip.focus.startsWith('Left') ? -az : az) : az
  const top = name === 'top',
    kick = clip.focus.endsWith('Foot') && clip.category !== 'Transitions'
  const z = kick ? 0.328 : 0.17,
    a = clip.heading * deg
  const center: V = [Math.sin(a) * z, 0.867, Math.cos(a) * z]
  const radius = top ? 3.05 : name === 'free' && kick ? 4.5 : 4.32
  // Leave the center of the bottom edge clear of the camera buttons.
  const title = !focus && aspect < 1.36 ? Math.min(0.46, (2 * (width < 540 ? 84 : 104)) / height) : 0.105
  const controls =
    height <= 390 && aspect > 2 ? 0.105 : Math.min(0.32, (2 * (width <= 730 ? 48 : 58)) / height)
  return fitMotion(
    clip,
    azimuth,
    el,
    aspect,
    center,
    radius,
    [0.91, 0.91, 1 - title, 1 - controls],
    top || aspect < 0.95,
  )
}
