import { compose, deg, normalize, rotate, rx, ry, rz, X, Y, Z, type Q, type V } from '../core/math'
import { Rig, sides, type Clip, type Skeleton, type Sample } from '../core/rig'

// ZYX intrinsic angles. Equivalent solutions are unwrapped toward the
// previous sample to prevent full-turn spikes in downstream curve editors.
function euler(q: Q, last: V): V {
  const x = rotate(q, X),
    y = rotate(q, Y),
    z = rotate(q, Z)
  const pitch = Math.atan2(-x[2], Math.hypot(x[0], x[1])) / deg
  const roll = Math.atan2(y[2], z[2]) / deg
  const yaw = Math.atan2(x[1], x[0]) / deg
  const unwrap = (values: V) => values.map((v, i) => v + 360 * Math.round((last[i] - v) / 360)) as V
  const a = unwrap([yaw, pitch, roll]),
    b = unwrap([yaw + 180, 180 - pitch, roll + 180])
  const cost = (v: V) => v.reduce((s, n, i) => s + (n - last[i]) ** 2, 0)
  return cost(a) < cost(b) ? a : b
}
const number = (v: number) => Number(v.toFixed(8)).toString()

export function encodeBVH(clip: Clip) {
  const { joints } = clip.skeleton
  const lines = ['HIERARCHY'],
    order: number[] = []
  function visit(k: number, indent: string) {
    const j = joints[k],
      tab = indent + '  ',
      kids = joints.map((b, i) => (b.parent === k ? i : -1)).filter((i) => i >= 0)
    order.push(k)
    lines.push(
      indent + (k ? 'JOINT ' : 'ROOT ') + j.name,
      indent + '{',
      tab + 'OFFSET ' + (k ? j.offset.map(number).join(' ') : '0 0 0'),
      tab +
        'CHANNELS ' +
        (k ? '3 ' : '6 Xposition Yposition Zposition ') +
        'Zrotation Yrotation Xrotation',
    )
    for (const child of kids) visit(child, tab)
    if (!kids.length) {
      const end =
        j.name === 'Head'
          ? [0, 0.15, 0]
          : j.name.endsWith('ToeBase')
            ? [0, 0, 0.066]
            : /Eye|Lid/.test(j.name)
              ? [0, 0, 0.014]
              : j.offset.map((v) => v * 0.75)
      lines.push(tab + 'End Site', tab + '{', tab + '  OFFSET ' + end.map(number).join(' '), tab + '}')
    }
    lines.push(indent + '}')
  }
  visit(0, '')
  lines.push('MOTION', 'Frames: ' + clip.frameCount, 'Frame Time: ' + (1 / clip.fps).toFixed(12))
  const prev: V[] = joints.map(() => [0, 0, 0])
  for (const f of clip.frames) {
    const values: number[] = [...f.root]
    for (const k of order) {
      prev[k] = euler(f.rotations[k], prev[k])
      values.push(...prev[k])
    }
    lines.push(values.map(number).join(' '))
  }
  return lines.join('\n') + '\n'
}

/** Reader for this project's BVH profile. Verify hierarchy and offsets
 * explicitly instead of silently retargeting arbitrary user rigs. */
export function decodeBVH(text: string, skeleton: Skeleton, name = 'Imported motion'): Clip {
  const r = new Rig(skeleton),
    lines = text
      .trim()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  let line = 0
  const order: number[] = [],
    seen = new Set<number>()
  const expect = (s: string) => {
    if (lines[line++] !== s) throw Error('Unsupported BVH structure at line ' + line)
  }
  function joint(parent: number) {
    const [tag, key] = lines[line++].split(/\s+/)
    const k = r.id(key),
      j = skeleton.joints[k]
    if (seen.has(k) || j.parent !== parent || tag !== (k === 0 ? 'ROOT' : 'JOINT'))
      throw Error('Incompatible BVH hierarchy')
    seen.add(k)
    order.push(k)
    expect('{')
    const [token, ...rest] = lines[line++].split(/\s+/)
    if (token !== 'OFFSET') throw Error('Expected bone offsets')
    const offset = rest.map(Number)
    if (offset.length !== 3 || !offset.every((v, i) => Math.abs(v - (k ? j.offset[i] : 0)) < 1e-5))
      throw Error('Bone offsets differ from the Pivot rig')
    expect(
      'CHANNELS ' + (k ? '3 ' : '6 Xposition Yposition Zposition ') + 'Zrotation Yrotation Xrotation',
    )
    while (lines[line]?.startsWith('JOINT ')) joint(k)
    if (lines[line] === 'End Site') {
      line++
      expect('{')
      const [label, ...v] = lines[line++].split(/\s+/)
      if (label !== 'OFFSET' || v.length !== 3 || !v.every((x) => Number.isFinite(+x)))
        throw Error('Invalid BVH end site')
      expect('}')
    }
    expect('}')
  }
  expect('HIERARCHY')
  joint(-1)
  expect('MOTION')
  if (order.length !== r.joints.length) throw Error('BVH is missing joints')
  if (!lines[line]?.startsWith('Frames:') || !lines[line + 1]?.startsWith('Frame Time:'))
    throw Error('Missing BVH timing')
  const count = Number(lines[line++].slice(7)),
    dt = Number(lines[line++].slice(11))
  if (
    count !== lines.length - line ||
    count < 2 ||
    count > 36000 ||
    !Number.isFinite(dt) ||
    Math.abs(dt - 1 / 60) > 1e-7
  )
    throw Error('Expected 60 Hz BVH samples')
  const frames: Sample[] = lines.slice(line).map((row) => {
    const v = row.split(/\s+/).map(Number)
    if (v.length !== 3 + order.length * 3 || !v.every(Number.isFinite))
      throw Error('Bad BVH channel count or value')
    const rotations: Q[] = []
    order.forEach((k, i) => {
      const n = 3 + 3 * i
      rotations[k] = normalize(compose(rz(v[n]), ry(v[n + 1]), rx(v[n + 2])))
    })
    const pose = { root: v.slice(0, 3) as V, rotations }
    const positions = r.fk(pose).p
    // BVH carries no phase labels. Infer approximate support for re-export.
    const contacts = sides.map((side) => {
      const ball = side + 'ToeBase',
        ankle = side + 'Foot'
      if (positions[r.id(ball)][1] - r.rest(ball)[1] > 0.001) return 'air'
      return positions[r.id(ankle)][1] - r.rest(ankle)[1] > 0.0006 ? 'ball' : 'flat'
    }) as Sample['contacts']
    return { ...pose, positions, contacts }
  })
  return {
    name,
    id: 'imported',
    category: 'Imported',
    frameCount: count,
    fps: 60,
    duration: (count - 1) / 60,
    focus: 'LeftHand',
    highlight: Math.floor(count / 2),
    loop: true,
    markers: [],
    heading: 0,
    frames,
    skeleton,
  }
}
