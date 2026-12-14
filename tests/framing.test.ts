import { strict as assert } from 'node:assert'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { cameraFor, angles, fov } from '../src/view/framing'
import { decodeJSON } from '../src/io/motion'
import type { ClipInfo } from '../src/core/rig'
import { deg } from '../src/core/math'

test('every preset keeps the whole performance inside the perspective frustum', () => {
  const index: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
  const v = new Vector3()
  for (const entry of index) {
    const clip = decodeJSON(readFileSync('public/motions/' + entry.id + '.json', 'utf8'))
    for (const [w, h] of [
      [1174, 684],
      [716, 730],
      [390, 664],
      [320, 384],
      [844, 209],
    ]) {
      for (const mode of Object.keys(angles)) {
        const { azimuth, elevation, center, radius } = cameraFor(clip, mode, w, h)
        const camera = new PerspectiveCamera(fov, w / h, 0.028, 70)
        camera.position
          .setFromSphericalCoords(radius, (90 - elevation) * deg, azimuth * deg)
          .add(v.fromArray(center))
        camera.lookAt(v)
        camera.updateMatrixWorld(true)
        let maxX = 0,
          maxY = 0
        for (const f of clip.frames)
          for (const p of f.positions) {
            v.fromArray(p).project(camera)
            maxX = Math.max(maxX, Math.abs(v.x))
            maxY = Math.max(maxY, Math.abs(v.y))
          }
        assert.ok(
          maxX <= 0.91 && maxY <= 0.916,
          entry.id + ' ' + mode + ' ' + w + 'px ' + JSON.stringify({ maxX, maxY }),
        )
      }
    }
  }
})
