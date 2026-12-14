import { strict as assert } from 'node:assert'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { decodeFile } from '../src/io/motion'
import { parseGLB } from '../src/io/glb'
import { rig } from '../tools/assets'

const motion = (ext: string) => readFileSync('public/motions/straight-left.' + ext)
const check = (data: Uint8Array, ext: string) => decodeFile(data, 'motion.' + ext, rig.skeleton)

test('JSON rejects inconsistent timestamps, roots, rest poses and clip metadata', () => {
  const source = motion('json').toString()
  for (const patch of [
    (doc: any) => delete doc.frames[1].time,
    (doc: any) => (doc.frames[0].rootRotation[3] = 4),
    (doc: any) => (doc.skeleton.axes = 'Z up'),
    (doc: any) => (doc.skeleton.joints[7].restPosition[0] += 0.01),
    (doc: any) => (doc.skeleton.joints[0].restRotation = [1, 0, 0, 0]),
    (doc: any) => (doc.markers[0].label = ''),
    (doc: any) => (doc.frames[2].contacts = ['air', 'unknown']),
    (doc: any) => (doc.loop = 1),
  ]) {
    const doc = JSON.parse(source)
    patch(doc)
    assert.throws(() => check(Buffer.from(JSON.stringify(doc)), 'json'))
  }
})

test('GLB checks bind hierarchy, sampler structure, timing and embedded buffers', () => {
  const source = motion('glb')
  assert.equal(check(source, 'glb').id, 'straight-left')
  for (const [from, to] of [
    ['"children":[1,27,51]', '"children":[1,27,50]'],
    ['"interpolation":"LINEAR"', '"interpolation":"SMOOTH"'],
    ['"path":"translation"', '"path":"translatioX"'],
  ]) {
    const bytes = Buffer.from(source)
    const offset = bytes.indexOf(from)
    assert.ok(offset >= 0)
    assert.equal(from.length, to.length)
    bytes.write(to, offset)
    assert.throws(() => check(bytes, 'glb'))
  }
  const corrupt = Buffer.from(source)
  const { array, data } = parseGLB(corrupt)
  array(data.animations![0].samplers[0].input)[1] = Number.NaN
  assert.throws(() => check(corrupt, 'glb'), /times/)
  assert.throws(() => check(source.subarray(0, -4), 'glb'))
})

test('BVH requires the original parentage, units and sample rate', () => {
  const text = motion('bvh').toString()
  for (const incompatible of [
    text.replace('Frame Time: 0.016666666667', 'Frame Time: 0.033333333333'),
    text.replace('OFFSET 0 0 0', 'OFFSET 0 100 0'),
    text.replace('JOINT LeftLeg', 'JOINT RightLeg'),
    text.replace('Zrotation Yrotation Xrotation', 'Xrotation Yrotation Zrotation'),
  ]) {
    assert.throws(() => check(Buffer.from(incompatible), 'bvh'))
  }
})
