import { dist, dotQ, normalize, qAngle, scaleQ, type Q, type V } from '../core/math'
import { Rig, type Clip, type ClipInfo, type Sample, type Skeleton } from '../core/rig'
import { decodeGLB, encodeGLB } from './glb'
import { decodeBVH, encodeBVH } from './bvh'

export type Format = 'json' | 'glb' | 'bvh'
interface Document extends ClipInfo {
  format: 'pivot.motion/1'
  skeleton: Skeleton
  jointNames: string[]
  quaternionOrder: 'xyzw'
  frames: {
    time: number
    rootTranslation: V
    rootRotation: Q
    localRotations: Q[]
    globalPositions: V[]
    contacts: Sample['contacts']
  }[]
}
export function encodeJSON(clip: Clip) {
  const { frames, ...meta } = clip
  const doc: Document = {
    ...meta,
    format: 'pivot.motion/1',
    quaternionOrder: 'xyzw',
    jointNames: clip.skeleton.joints.map((j) => j.name),
    frames: frames.map((f, i) => ({
      time: i / clip.fps,
      rootTranslation: f.root,
      rootRotation: f.rotations[0],
      localRotations: f.rotations,
      globalPositions: f.positions,
      contacts: f.contacts,
    })),
  }
  // Round motion channels only. Keep the exact rest data, timestamps and duration.
  const header = JSON.stringify({ ...doc, frames: undefined })
  return (
    header.slice(0, -1) +
    ',\n"frames":[\n' +
    doc.frames
      .map(
        ({ time, ...f }) =>
          '{"time":' +
          time +
          ',' +
          JSON.stringify(f, (_, v) => (typeof v === 'number' ? Math.round(v * 1e8) / 1e8 : v)).slice(1),
      )
      .join(',\n') +
    '\n]}\n'
  )
}
function finite(v: unknown, n: number): v is number[] {
  return Array.isArray(v) && v.length === n && v.every(Number.isFinite)
}
export function decodeJSON(text: string, expected?: Skeleton): Clip {
  const { format, quaternionOrder, jointNames, frames, skeleton, ...meta }: Document = JSON.parse(text)
  if (
    format !== 'pivot.motion/1' ||
    quaternionOrder !== 'xyzw' ||
    skeleton?.unit !== 'm' ||
    !Array.isArray(frames) ||
    frames.length > 36000 ||
    !Array.isArray(skeleton.joints) ||
    !Array.isArray(jointNames) ||
    jointNames.length !== skeleton.joints.length
  )
    throw Error('Choose a Pivot motion JSON file')
  if (
    expected &&
    (skeleton.id !== expected.id ||
      skeleton.axes !== expected.axes ||
      skeleton.joints.length !== expected.joints.length)
  )
    throw Error('Wrong character rig')
  skeleton.joints.forEach((joint, k) => {
    const ref = expected?.joints[k]
    if (
      jointNames[k] !== joint.name ||
      !finite(joint.offset, 3) ||
      !finite(joint.restPosition, 3) ||
      !finite(joint.restRotation, 4) ||
      Math.abs(dotQ(joint.restRotation, joint.restRotation) - 1) > 1e-7 ||
      (ref &&
        (ref.name !== joint.name ||
          ref.parent !== joint.parent ||
          dist(joint.offset, ref.offset) > 1e-7 ||
          dist(joint.restPosition, ref.restPosition) > 1e-7 ||
          qAngle(normalize(joint.restRotation), ref.restRotation) > 1e-6))
    )
      throw Error('Incompatible joint ' + k)
  })
  const samples: Sample[] = frames.map((f, i) => {
    if (
      !finite(f.rootRotation, 4) ||
      Math.abs(dotQ(f.rootRotation, f.rootRotation) - 1) > 1e-5 ||
      !Number.isFinite(f.time) ||
      Math.abs(f.time - i / 60) > 1e-6 ||
      !Array.isArray(f.localRotations) ||
      !finite(f.localRotations[0], 4) ||
      qAngle(normalize(f.rootRotation), normalize(f.localRotations[0])) > 1e-5
    )
      throw Error('Inconsistent time or root rotation')
    return {
      root: f.rootTranslation,
      rotations: f.localRotations,
      positions: f.globalPositions,
      contacts: f.contacts,
    }
  })
  return { ...meta, skeleton: expected ?? skeleton, frames: samples }
}

/** Validate imported content before it can reach the scene. */
export function validateClip(c: Clip) {
  const rig = new Rig(c.skeleton)
  if (
    c.fps !== 60 ||
    c.frameCount !== c.frames.length ||
    c.frameCount < 2 ||
    c.frameCount > 36000 ||
    !Number.isFinite(c.duration) ||
    Math.abs((c.frameCount - 1) / 60 - c.duration) > 1e-7 ||
    !Number.isFinite(c.heading) ||
    typeof c.name !== 'string' ||
    !c.name.trim() ||
    c.name.length > 256 ||
    typeof c.loop !== 'boolean' ||
    typeof c.focus !== 'string' ||
    typeof c.id !== 'string' ||
    typeof c.category !== 'string' ||
    !Number.isInteger(c.highlight) ||
    c.highlight < 0 ||
    c.highlight >= c.frameCount ||
    !Array.isArray(c.markers) ||
    c.markers.length > 256 ||
    c.markers.some(
      (m) =>
        typeof m.label !== 'string' ||
        !m.label.trim() ||
        m.label.length > 80 ||
        !Number.isInteger(m.frame) ||
        m.frame < 0 ||
        m.frame >= c.frameCount,
    )
  )
    throw Error('Invalid motion header')
  rig.id(c.focus)
  c.frames.forEach((f, i) => {
    if (
      !finite(f.root, 3) ||
      f.root.some((v) => Math.abs(v) > 100) ||
      !Array.isArray(f.rotations) ||
      f.rotations.length !== rig.joints.length ||
      !Array.isArray(f.positions) ||
      f.positions.length !== rig.joints.length ||
      !Array.isArray(f.contacts) ||
      f.contacts.length !== 2 ||
      f.contacts.some((k) => !['air', 'ball', 'flat'].includes(k))
    )
      throw Error('Invalid frame ' + i)
    for (let k = 0; k < rig.joints.length; k++) {
      const q = f.rotations[k]
      if (!finite(q, 4) || Math.abs(dotQ(q, q) - 1) > 1e-4 || !finite(f.positions[k], 3))
        throw Error('Invalid joint at frame ' + i)
      f.rotations[k] = normalize(i && dotQ(q, c.frames[i - 1].rotations[k]) < 0 ? scaleQ(q, -1) : q)
    }
    const world = rig.fk(f)
    if (world.p.some((p, k) => dist(p, f.positions[k]) > 0.0001))
      throw Error('Inconsistent joint positions at frame ' + i)
  })
  return c
}
export function decodeFile(bytes: Uint8Array, filename: string, rig: Skeleton) {
  const ext = filename.split('.').pop()?.toLowerCase()
  if (bytes.byteLength > 64 * 1024 * 1024) throw Error('Motion file exceeds 64 MB')
  const text = () => new TextDecoder().decode(bytes)
  if (ext === 'glb') return validateClip(decodeGLB(bytes, rig))
  if (ext === 'json') return validateClip(decodeJSON(text(), rig))
  if (ext === 'bvh') return validateClip(decodeBVH(text(), rig, filename.slice(0, -4)))
  throw Error('Use JSON, GLB or BVH exported for this rig')
}
export function encodeFile(clip: Clip, type: Format, mesh: Uint8Array) {
  return type === 'glb'
    ? encodeGLB(clip, mesh)
    : new TextEncoder().encode(type === 'bvh' ? encodeBVH(clip) : encodeJSON(clip))
}
