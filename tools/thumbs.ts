import { browser } from './browser'
import { readFileSync, mkdirSync } from 'node:fs'
import type { ClipInfo } from '../src/core/rig'
import sharp from 'sharp'
import { createServer } from 'vite'
const server = await createServer({ server: { host: '127.0.0.1', port: 5181 } })
await server.listen()
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 280, height: 280 } })
  await page.goto(server.resolvedUrls!.local[0] + 'preview.html')
  await page.waitForFunction(() => !!(window as any).ready)
  const clips: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
  mkdirSync('public/thumbnails', { recursive: true })
  for (const clip of clips) {
    const png = await page.evaluate(async (info) => {
      const { stage } = window as any
      const doc = await (await fetch('/motions/' + info.id + '.json')).json()
      const f = doc.frames[info.highlight]
      stage.grid.visible = false
      const left = info.focus.startsWith('Left')
      const kick = info.focus.includes('Foot') && info.category !== 'Transitions'
      const az = (left ? 1 : -1) * (kick ? 57 : 43) + info.heading * 0.6
      stage.pose({ root: f.rootTranslation, rotations: f.localRotations })
      stage.view(az, 6, kick ? 4.65 : 4.08, [0, 0.884, kick ? 0.33 : 0.17])
      stage.render()
      return stage.canvas.toDataURL()
    }, clip)
    await sharp(Buffer.from(png.split(',')[1], 'base64'))
      .resize(120, 120)
      .webp({ quality: 93 })
      .toFile('public/thumbnails/' + clip.id + '.webp')
  }
  console.log('Rendered ' + clips.length + ' key poses')
} finally {
  await b.close()
  await server.close()
}
