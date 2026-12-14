/** Deterministic visual regression run. Chrome renders the public, decoded
 * motion files in the real player. Each encoded frame is a separate render. */
import { createServer } from 'vite'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import sharp from 'sharp'
import { browser } from './browser'
import type { ClipInfo } from '../src/core/rig'
import { fitMotion } from '../src/view/framing'
import { decodeJSON } from '../src/io/motion'

const output = process.env.REVIEW_DIR ?? 'docs/validation'
const sheets = !process.argv.includes('--movies-only'),
  movies = !process.argv.includes('--sheets-only')
const size = Number(process.env.CAPTURE_SIZE ?? (movies ? 1080 : 360))
const clips: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
const list = clips.filter((c) => !process.env.CLIP || c.id.match(process.env.CLIP))
const server = await createServer({
  server: { host: '127.0.0.1', port: 5184, watch: null, hmr: false, open: false },
})
await server.listen()
const b = await browser()
const stats = []
mkdirSync(output, { recursive: true })

function phases(c: ClipInfo) {
  const n = c.frameCount - 1
  if (c.category === 'Recoveries')
    return [0, 0.13, 0.25, 0.4, 0.57, 0.74, 1].map((t) => Math.round(n * t))
  if (c.category === 'Footwork')
    return [0, 0.123, 0.27, c.highlight / n, 0.69, 0.84, 1].map((t) => Math.round(n * t))
  if (c.category === 'Transitions' || c.category === 'Stances')
    return [0, 0.16, 0.29, 0.45, 0.62, 0.78, 0.96].map((t) => Math.round(n * t))
  if (c.id === 'shadow-flow')
    return [40, ...c.markers.slice(0, 3).map((m) => m.frame), c.markers[3].frame, c.highlight, n - 38]
  if (c.category === 'Combinations') return [0, ...c.markers.flatMap((m) => [m.frame - 10, m.frame])]
  return [
    0,
    Math.round(0.2 * n),
    Math.round(0.34 * n),
    c.highlight,
    Math.round(0.61 * n),
    Math.round(0.73 * n),
    Math.round(0.9 * n),
  ]
}
function labels(title: string, frames: number[], w: number, h: number) {
  const a = ['Front', 'Profile', 'Rear ¾']
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 7 + 68}" height="${h * 3 + 74}">
    <style>text{font:14px Arial;fill:#525b68} .title{font:bold 22px Arial;fill:#202a34}</style>
    <text x="14" y="30" class="title">${title}</text>
    ${frames.map((f, i) => `<text x="${68 + (i + 0.5) * w}" y="60" text-anchor="middle">F ${f}   /   ${(f / 60).toFixed(2)} s</text>`).join('')}
    ${a.map((s, i) => `<text x="32" y="${74 + (i + 0.5) * h}" text-anchor="middle">${s}</text>`).join('')}
    </svg>`)
}

try {
  const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
  p.on('pageerror', (err) => console.error(err))
  await p.goto(server.resolvedUrls!.local[0] + '?review')
  await p.waitForFunction(() => !!(window as any).review)
  await p.addStyleTag({
    content:
      'header,#library,#transport,#scrim,.clip-heading,.view-tools,.viewport-buttons,#camera,#compass{display:none!important}',
  })
  await p.evaluate((size) => {
    const { stage } = (window as any).review
    stage.resize()
    if (stage.canvas.width !== size || stage.canvas.height !== size)
      throw Error('Invalid review viewport')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const bg = ctx.createLinearGradient(0, 0, 0, size)
    bg.addColorStop(0, '#e9eef2')
    bg.addColorStop(0.6, '#f5f7f9')
    bg.addColorStop(1, '#dce2e8')
    ;(window as any).snap = (args: [number, number, number, number, number[]]) => {
      ;(window as any).review.pose(...args)
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, size, size)
      ctx.drawImage(stage.canvas, 0, 0)
      return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
  }, size)
  const shot = async (i: number, az: number, el: number, r: number, target: number[]) =>
    Buffer.from(
      (await p.evaluate(
        ([i, az, el, r, target]) => (window as any).snap([i, az, el, r, target]),
        [i, az, el, r, target],
      )) as string,
      'base64',
    )
  for (const c of list) {
    const started = Date.now(),
      base = output + '/' + c.id
    await p.evaluate((id) => (window as any).review.show(id), c.id)
    const sign = c.focus.startsWith('Left') ? 1 : -1
    const kick = c.focus.endsWith('Foot') && c.category !== 'Transitions'
    const az = (c.heading * Math.PI) / 180,
      z = kick ? 0.358 : 0.205
    const clip = decodeJSON(readFileSync('public/motions/' + c.id + '.json', 'utf8'))
    const fit = (yaw: number, pitch: number, distance: number) =>
      fitMotion(
        clip,
        yaw,
        pitch,
        1,
        [z * Math.sin(az), 0.891, z * Math.cos(az)],
        distance,
        [0.9, 0.9, 0.93, 0.93],
      )
    const times = phases(c)
    const views = [
      [0, 4],
      [sign * 90, 4],
      [-sign * 138, 14],
    ]
    const movieAngle = c.heading ? 0 : sign * (kick ? 50 : 42)
    const movieView = fit(movieAngle, 7, kick ? 4.58 : 4.3)
    const sheetViews = views.map(([yaw, pitch]) => fit(yaw, pitch, kick ? 4.61 : 4.28))
    const sequence =
      c.id === 'shadow-flow'
        ? [
            0,
            38,
            c.markers[0].frame,
            c.markers[1].frame,
            c.markers[2].frame,
            226,
            c.markers[3].frame,
            c.markers[4].frame,
            c.highlight - 18,
            c.highlight,
            c.frameCount - 62,
            c.frameCount - 1,
          ]
        : Array.from({ length: 12 }, (_, i) =>
            i === 5 && c.category === 'Footwork'
              ? c.highlight
              : Math.round((i * (c.frameCount - 1)) / 11),
          )
    if (sheets) {
      const w = 232,
        h = w
      const sheet: sharp.OverlayOptions[] = [{ input: labels(c.name, times, w, h), top: 0, left: 0 }]
      for (let k = 0; k < views.length; k++) {
        const { azimuth, elevation, radius, center } = sheetViews[k]
        for (let j = 0; j < times.length; j++) {
          const data = await shot(times[j], azimuth, elevation, radius, center)
          const input = await sharp(data)
            .resize(w - 2, h - 2)
            .png()
            .toBuffer()
          sheet.push({ input, left: 68 + w * j, top: 74 + h * k })
        }
      }
      await sharp({ create: { width: 7 * w + 68, height: h * 3 + 74, channels: 3, background: '#fff' } })
        .composite(sheet)
        .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
        .toFile(base + '.jpg')
    }

    if (movies) {
      const path = base + '.mp4'
      const encoder = spawn(
        ffmpeg.path,
        [
          '-y',
          '-v',
          'error',
          '-f',
          'image2pipe',
          '-framerate',
          '60',
          '-vcodec',
          'mjpeg',
          '-i',
          'pipe:0',
          '-an',
          '-c:v',
          'libx264',
          '-threads',
          '4',
          '-preset',
          'fast',
          '-crf',
          '15',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          path,
        ],
        { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] },
      )
      const done = once(encoder, 'exit')
      for (let i = 0; i < c.frameCount; i++) {
        const pixels = await shot(i, movieAngle, 7, movieView.radius, movieView.center)
        if (!encoder.stdin.write(pixels)) await once(encoder.stdin, 'drain')
      }
      encoder.stdin.end()
      if ((await done)[0] !== 0) throw Error('Could not encode ' + c.id)
      // Decode the actual recording, verify frame count and make a sequence
      // sheet for playback review, independent of the source screenshots.
      const selection = sequence.map((i) => 'eq(n\\,' + i + ')').join('+')
      const result = spawnSync(
        ffmpeg.path,
        [
          '-v',
          'error',
          '-y',
          '-i',
          path,
          '-vf',
          'select=' + selection + ',scale=208:208,tile=6x2',
          '-frames:v',
          '1',
          '-q:v',
          '2',
          base + '-sequence.jpg',
        ],
        { windowsHide: true },
      )
      if (result.status !== 0) throw Error(result.stderr.toString())
      const verify = spawnSync(ffmpeg.path, ['-v', 'error', '-i', path, '-f', 'framemd5', '-'], {
        windowsHide: true,
      })
      const count = verify.stdout
        .toString()
        .split(/\r?\n/)
        .filter((l) => l.startsWith('0,')).length
      if (count !== c.frameCount) throw Error('Incomplete recording ' + c.id + ' (' + count + ' frames)')
    }
    stats.push({
      id: c.id,
      inspectedFrames: times,
      cameraAngles: views,
      movieFrames: movies ? c.frameCount : 0,
      recordingSize: size,
      movieAngle: [movieAngle, 7],
      movieView,
      sheetViews,
      decodedSamples: movies ? sequence : [],
    })
    console.log(c.id, (Date.now() - started) / 1000 + 's')
  }
  writeFileSync(output + '/capture.json', JSON.stringify(stats, null, 2) + '\n')
} finally {
  await b.close()
  await server.close()
}
