import { browser } from './browser'
import sharp from 'sharp'
const b = await browser()
try {
  const width = Number(process.env.W) || 480,
    height = Number(process.env.H) || 640
  const p = await b.newPage({ viewport: { width, height } })
  p.on('pageerror', console.error)
  p.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text())
  })
  await p.goto('http://127.0.0.1:5173/preview.html')
  await p.waitForFunction(() => !!(window as any).ready)
  const frames = JSON.parse(process.env.FRAMES ?? '[[0,4],[90,4],[180,4]]') as number[][]
  const cols = Number(process.env.C) || Math.min(frames.length, 4)
  const shots = []
  for (let i = 0; i < frames.length; i++) {
    const src = await p.evaluate((args) => {
      const w = window as any
      const [az, el, r, x, y, z, frame] = args
      if (frame != null) w.show(frame)
      w.stage.view(az, el, r, x != null ? [x, y, z] : undefined)
      w.stage.render()
      return w.stage.canvas.toDataURL()
    }, frames[i])
    shots.push({
      input: Buffer.from(src.split(',')[1], 'base64'),
      left: width * (i % cols),
      top: height * Math.floor(i / cols),
    })
  }
  await sharp({
    create: {
      width: cols * width,
      height: Math.ceil(frames.length / cols) * height,
      channels: 3,
      background: '#e2e7ec',
    },
  })
    .composite(shots)
    .png()
    .toFile('.work/' + (process.env.OUT || 'look') + '.png')
} finally {
  await b.close()
}
