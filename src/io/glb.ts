import type { Clip, ClipInfo, Skeleton, Sample } from '../core/rig'
import { Rig } from '../core/rig'
import type { Q, V } from '../core/math'

// Deliberately narrow glTF 2.0 codec. The base asset and its materials,
// buffer views, inverse binds and skin indices pass through byte for byte.
interface Accessor {
  bufferView: number
  count: number
  type: string
  componentType: number
  byteOffset?: number
  min?: number[]
  max?: number[]
}
interface Channel {
  sampler: number
  target: { node: number; path: string }
}
interface Sampler {
  input: number
  output: number
  interpolation: string
}
interface Asset {
  nodes: {
    name: string
    translation?: number[]
    children?: number[]
    rotation?: number[]
    scale?: number[]
    matrix?: number[]
  }[]
  meshes: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[]
  buffers: { byteLength: number }[]
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[]
  accessors: Accessor[]
  skins: { joints: number[] }[]
  animations?: {
    name: string
    samplers: Sampler[]
    channels: Channel[]
    extras: { pivot: ClipInfo; contacts: Sample['contacts'][] }
  }[]
}
const magic = 0x46546c67,
  JSON_TAG = 0x4e4f534a,
  BIN_TAG = 0x004e4942
export function parseGLB(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u = (i: number) => view.getUint32(i, true)
  if (u(0) !== magic || u(4) !== 2 || u(8) !== bytes.length || u(16) !== JSON_TAG)
    throw Error('Expected a binary glTF 2.0 file')
  const end = 20 + u(12)
  const data: Asset = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end)))
  if (u(end + 4) !== BIN_TAG || u(end) + end + 8 !== bytes.length)
    throw Error('Missing embedded GLB data')
  const bin = bytes.subarray(end + 8)
  function array(index: number) {
    const a = data.accessors[index],
      bv = data.bufferViews[a.bufferView]
    const width: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 }
    const n = a.count * width[a.type]
    const Type = ({ 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array } as const)[
      a.componentType as 5126 | 5121 | 5123
    ]
    const base = bv.byteOffset ?? 0,
      start = a.byteOffset ?? 0
    if (
      !Type ||
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      bv.byteStride ||
      bv.buffer !== 0 ||
      !Number.isSafeInteger(base) ||
      base < 0 ||
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !Number.isSafeInteger(bv.byteLength) ||
      base + bv.byteLength > bin.byteLength ||
      n * Type.BYTES_PER_ELEMENT + start > bv.byteLength
    )
      throw Error('Unsupported accessor')
    return new Type(bin.buffer as ArrayBuffer, bin.byteOffset + base + start, n)
  }
  return { data, bin, array }
}
function assemble(data: Omit<Asset, 'meshes'>, blocks: Uint8Array[], length: number) {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  const padded = (bytes.length + 3) & ~3
  const result = new Uint8Array(28 + padded + length)
  const d = new DataView(result.buffer)
  const write = (i: number, n: number) => d.setUint32(i, n, true)
  write(0, magic)
  write(4, 2)
  write(8, result.length)
  write(12, padded)
  write(16, JSON_TAG)
  result.fill(32, 20, 20 + padded)
  result.set(bytes, 20)
  write(20 + padded, length)
  write(24 + padded, BIN_TAG)
  let offset = 28 + padded
  for (const block of blocks) {
    result.set(block, offset)
    offset += block.byteLength
  }
  return result
}
export function encodeGLB(clip: Clip, base: Uint8Array) {
  const { data, bin } = parseGLB(base)
  if (data.animations?.length) throw Error('Use the motion-free bind asset')
  return bindTracks(clip, data, bin)
}

/** Mesh-free glTF. The skin lists the joints so importers can distinguish
 * bones from transform nodes. No geometry, material, texture or image is read. */
export function encodeMotionGLB(clip: Clip) {
  const joints = clip.skeleton.joints
  const nodes = joints.map(({ name, offset }, i) => {
    const children = joints.flatMap(({ parent }, k) => (parent === i ? [k] : []))
    return { name, translation: offset, ...(children.length ? { children } : {}) }
  })
  // The supplied bind basis is world aligned. Its inverse matrices consist
  // of the identity basis followed by negative rest translation.
  const inverse = new Float32Array(
    joints.flatMap(({ restPosition: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]),
  )
  const data = {
    asset: { version: '2.0', generator: 'Pivot Motion Studio' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    skins: [{ name: 'Pivot', skeleton: 0, joints: joints.map((_, i) => i), inverseBindMatrices: 0 }],
    buffers: [{ byteLength: inverse.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: inverse.byteLength }],
    accessors: [{ bufferView: 0, type: 'MAT4', componentType: 5126, count: joints.length }],
  }
  return bindTracks(clip, data, new Uint8Array(inverse.buffer))
}

function bindTracks(clip: Clip, data: Omit<Asset, 'meshes'>, bin: Uint8Array) {
  const blocks = [bin]
  let offset = bin.length
  function track(values: number[], type: string, count: number, min?: number[], max?: number[]) {
    const block = new Uint8Array(new Float32Array(values).buffer)
    const bufferView =
      data.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: block.length }) - 1
    blocks.push(block)
    offset += block.length
    return data.accessors.push({ bufferView, count, type, componentType: 5126, min, max }) - 1
  }
  const { skeleton, frames, ...meta } = clip
  const input = track(
    frames.map((_, i) => i / clip.fps),
    'SCALAR',
    frames.length,
    [0],
    [Math.fround(clip.duration)],
  )
  const samplers: Sampler[] = [],
    channels: Channel[] = []
  function channel(node: number, path: string, output: number) {
    const sampler = samplers.push({ input, output, interpolation: 'LINEAR' }) - 1
    channels.push({ sampler, target: { node, path } })
  }
  skeleton.joints.forEach((j, i) => {
    const node = data.nodes.findIndex((n) => n.name === j.name)
    if (node < 0) throw Error('Missing bone ' + j.name)
    if (i === 0)
      channel(
        node,
        'translation',
        track(
          frames.flatMap((f) => f.root),
          'VEC3',
          frames.length,
        ),
      )
    channel(
      node,
      'rotation',
      track(
        frames.flatMap((f) => f.rotations[i]),
        'VEC4',
        frames.length,
      ),
    )
  })
  data.animations = [
    {
      name: meta.name,
      channels,
      samplers,
      extras: { pivot: meta, contacts: frames.map((f) => f.contacts) },
    },
  ]
  data.buffers[0].byteLength = offset
  return assemble(data, blocks, offset)
}

export function decodeGLB(bytes: Uint8Array, skeleton: Skeleton): Clip {
  const { data, array } = parseGLB(bytes)
  const anim = data.animations?.[0],
    meta = anim?.extras?.pivot
  if (
    data.animations?.length !== 1 ||
    !anim ||
    !meta ||
    meta.fps !== 60 ||
    !Number.isInteger(meta.frameCount) ||
    meta.frameCount > 36000 ||
    meta.frameCount < 2
  )
    throw Error('Choose a Pivot GLB with one 60 Hz animation')
  const rig = new Rig(skeleton)
  const bones = data.skins?.[0]?.joints
  if (
    data.skins?.length !== 1 ||
    bones?.length !== rig.joints.length ||
    anim.channels?.length !== bones.length + 1 ||
    anim.samplers?.length !== bones.length + 1 ||
    anim.extras.contacts?.length !== meta.frameCount
  )
    throw Error('Incomplete GLB motion or skin')
  // Read animation data only. Require the exported A-pose hierarchy so that
  // the local rotations have the same meaning when applied to the viewer rig.
  rig.joints.forEach((bone, i) => {
    const node = data.nodes[bones[i]]
    const children = rig.joints.flatMap((b, k) => (b.parent === i ? [bones[k]] : []))
    const actual = node?.children ?? []
    if (
      node?.name !== bone.name ||
      node.matrix ||
      node.rotation ||
      node.scale ||
      node.translation?.length !== 3 ||
      node.translation.some((v, k) => !Number.isFinite(v) || Math.abs(v - bone.offset[k]) > 1e-6) ||
      children.length !== actual.length ||
      children.some((k) => !actual.includes(k))
    )
      throw Error('Incompatible GLB bind joint ' + bone.name)
  })
  const frames: Sample[] = Array.from({ length: meta.frameCount }, () => ({
    root: [0, 0, 0],
    rotations: [],
    positions: [],
    contacts: ['air', 'air'],
  }))
  const tracks = new Set<string>()
  for (const { target, sampler } of anim.channels) {
    const key = data.nodes[target.node].name,
      id = rig.id(key)
    const { input, output, interpolation } = anim.samplers[sampler]
    const size = target.path === 'rotation' ? 4 : 3
    if (
      bones[id] !== target.node ||
      tracks.has(key + target.path) ||
      interpolation !== 'LINEAR' ||
      data.accessors[input]?.type !== 'SCALAR' ||
      data.accessors[output]?.type !== 'VEC' + size ||
      data.accessors[input].componentType !== 5126 ||
      data.accessors[output].componentType !== 5126
    )
      throw Error('Invalid animation channel for ' + key)
    const times = array(input),
      values = array(output)
    if (
      times.length !== frames.length ||
      times.some((t, i) => !Number.isFinite(t) || Math.abs(t - i / 60) > 0.00005)
    )
      throw Error('Inconsistent sample times')
    if (
      values.length !== size * frames.length ||
      !(size === 4 || (target.path === 'translation' && id === 0))
    )
      throw Error('Unexpected GLB track')
    tracks.add(key + target.path)
    frames.forEach((f, i) => {
      const v = Array.from(values.subarray(i * size, (i + 1) * size))
      if (size === 4) f.rotations[id] = v as Q
      else f.root = v as V
    })
  }
  if (tracks.size !== skeleton.joints.length + 1) throw Error('Incomplete GLB skeleton')
  frames.forEach((f, i) => {
    f.positions = rig.fk(f).p
    f.contacts = anim.extras.contacts[i]
  })
  return { ...meta, skeleton, frames }
}
