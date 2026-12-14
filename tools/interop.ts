import { createServer } from 'vite'
import { readFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { browser } from './browser'
import { save, rig } from './assets'
import type { ClipInfo } from '../src/core/rig'
import type { checkThree } from './three-check'

const validator = createRequire(import.meta.url)('gltf-validator')
const server = await createServer({
  server: { host: '127.0.0.1', port: 5183, hmr: false, watch: null, open: false },
})
await server.listen()
const b = await browser()
try {
  const page = await b.newPage()
  page.on('pageerror', (err) => console.error(err))
  await page.goto(server.resolvedUrls!.local[0] + 'preview.html')
  await page.waitForFunction(() => !!(window as any).ready)
  const rows = []
  const clips: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
  for (const { id, frameCount } of clips) {
    const result = await page.evaluate(async (id) => {
      const modulePath = '/tools/three-check.ts'
      const check: typeof checkThree = (await import(/* @vite-ignore */ modulePath)).checkThree
      return check(id)
    }, id)
    const { issues } = await validator.validateBytes(
      new Uint8Array(readFileSync('public/motions/' + id + '.glb')),
    )
    const { numErrors, numWarnings } = issues
    console.log(
      id,
      'errors',
      numErrors,
      'warnings',
      numWarnings,
      'GLB µm',
      +(result.glb.maxM * 1e6).toFixed(3),
      'BVH µm',
      +(result.bvh.maxM * 1e6).toFixed(3),
    )
    assert.equal(numErrors + numWarnings, 0)
    assert.equal(result.glb.checks, frameCount * rig.joints.length)
    assert.equal(result.bvh.checks, frameCount * rig.joints.length)
    assert.ok(Math.max(result.glb.maxM, result.bvh.maxM) < 0.00001)
    assert.ok(Math.max(result.glb.maxDegrees, result.bvh.maxDegrees) < 0.001, id + ' rotations')
    rows.push({ ...result, numErrors, numWarnings })
  }
  mkdirSync('docs/validation', { recursive: true })
  save('docs/validation/interop.json', rows)
} finally {
  await b.close()
  await server.close()
}
