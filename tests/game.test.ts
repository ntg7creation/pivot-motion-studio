import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dist } from '../src/core/math'
import { type ClipInfo, Rig } from '../src/core/rig'
import { decodeFile } from '../src/io/motion'
import { encodeMotionGLB, parseGLB } from '../src/io/glb'
import { encodeGodot } from '../src/io/godot'

const catalog: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
const rig = new Rig(JSON.parse(readFileSync('public/character/skeleton.json', 'utf8')))
function clip(id: string) {
  const path = 'public/motions/' + id + '.json'
  return decodeFile(readFileSync(path), path, rig.skeleton)
}

test('motion-only GLBs have no visual assets and round-trip the full catalog', async () => {
  const validator = createRequire(import.meta.url)('gltf-validator')
  for (const { id } of catalog) {
    const c = clip(id)
    const bytes = encodeMotionGLB(c)
    const { data } = parseGLB(bytes)
    for (const key of ['meshes', 'materials', 'images', 'textures']) assert.ok(!(key in data))
    assert.deepEqual(
      data.nodes.map((n) => n.name),
      rig.joints.map((j) => j.name),
    )
    const { issues } = await validator.validateBytes(bytes)
    assert.equal(issues.numErrors + issues.numWarnings, 0, id)
    const copy = decodeFile(bytes, id + '.motion.glb', rig.skeleton)
    assert.equal(copy.frameCount, c.frameCount)
    assert.equal(copy.id, id)
    copy.frames.forEach((f, i) =>
      f.positions.forEach((v, k) => {
        assert.ok(dist(v, c.frames[i].positions[k]) < 1e-6, id + ' frame ' + i + ' joint ' + k)
      }),
    )
  }
})

test('Godot libraries bind to one shared skeleton with no scene dependencies', () => {
  const c = clip('ready'),
    action = clip('backfist-right')
  const output = new TextDecoder().decode(encodeGodot([c, action]))
  assert.match(output, /type="AnimationLibrary"/)
  assert.doesNotMatch(output, /ext_resource|PackedScene|MeshInstance/)
  assert.equal(output.split('loop_mode = 1').length, 2)
  assert.equal(output.split('loop_mode = 0').length, 2)
  assert.equal(output.split('NodePath("Skeleton3D:').length, 1 + 2 * (rig.joints.length + 1))
  assert.throws(() => encodeGodot([c, c]), /Duplicate/)
})
