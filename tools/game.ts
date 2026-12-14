/** Assemble the game files from the same saved poses used by the viewer. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { ClipInfo } from '../src/core/rig'
import { decodeFile } from '../src/io/motion'
import { encodeMotionGLB } from '../src/io/glb'
import { encodeGodot } from '../src/io/godot'
import { rig, save } from './assets'

const out = 'release/Pivot-Game/'
for (const dir of ['Motion', 'Godot']) mkdirSync(out + dir, { recursive: true })
const catalog: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
const index = catalog.map((c) => ({
  ...c,
  motion: 'Motion/' + c.id + '.motion.glb',
  godot: 'Godot/' + c.id + '.tres',
  loopInGodot: c.category === 'Stances' && c.loop,
}))
const clips = index.map(({ id, motion, godot }) => {
  const file = 'public/motions/' + id + '.json'
  const c = decodeFile(readFileSync(file), file, rig.skeleton)
  writeFileSync(out + motion, encodeMotionGLB(c))
  writeFileSync(out + godot, encodeGodot([c]))
  return c
})
writeFileSync(out + 'Pivot.tres', encodeGodot(clips))
save(out + 'index.json', index)
copyFileSync('docs/GODOT.md', out + 'README.md')
copyFileSync('public/character/skeleton.json', out + 'skeleton.json')
console.log('Saved', clips.length, 'motion GLBs, individual Godot libraries and Pivot.tres in', out)
