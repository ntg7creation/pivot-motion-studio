import { mkdirSync, writeFileSync } from 'node:fs'
import { mesh, rig, save } from './assets'
import { generate, library } from '../src/motion/library'
import { encodeFile } from '../src/io/motion'
import type { ClipInfo } from '../src/core/rig'

const target = 'public/motions'
mkdirSync(target, { recursive: true })
const manifest: ClipInfo[] = []
let total = 0,
  bytes = 0
for (const routine of library) {
  const clip = generate(rig, routine)
  const { frames, skeleton, ...summary } = clip
  manifest.push(summary)
  total += clip.frameCount
  for (const type of ['glb', 'bvh', 'json'] as const) {
    const data = encodeFile(clip, type, mesh)
    writeFileSync(target + '/' + clip.id + '.' + type, data)
    bytes += data.byteLength
  }
}
save(target + '/index.json', manifest)
console.log(
  manifest.length +
    ' independent clips · ' +
    total +
    ' samples · ' +
    (bytes / 1e6).toFixed(1) +
    ' MB in ' +
    target,
)
