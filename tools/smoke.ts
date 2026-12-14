/** End-to-end exercise of the production bundle, with no dev-mode hooks. */
import { strict as assert } from 'node:assert'
import { readFileSync, mkdirSync } from 'node:fs'
import { preview } from 'vite'
import { pathToFileURL } from 'node:url'
import { browser } from './browser'
import { rig, save } from './assets'
import { encodeMotionGLB } from '../src/io/glb'
import { encodeGodot } from '../src/io/godot'
import { decodeFile } from '../src/io/motion'
import type { ClipInfo } from '../src/core/rig'
import { dist } from '../src/core/math'

const clips: ClipInfo[] = JSON.parse(readFileSync('public/motions/index.json', 'utf8'))
const hero = clips.find((c) => c.id === 'roundhouse-right')!
const portable = process.argv.includes('--portable')
const server = portable
  ? null
  : await preview({ preview: { host: '127.0.0.1', port: 5182, open: false } })
const base = server ? server.resolvedUrls!.local[0] : pathToFileURL('release/Pivot.html').href
const b = await browser()
const failures: string[] = [],
  checks: string[] = []
const complete = (msg: string) => {
  console.log(msg)
  checks.push(msg)
}
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  if (portable) await p.context().setOffline(true)
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => failures.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text())
  })
  p.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.url() + ' ' + r.status())
  })
  p.on('request', (req) => {
    if (req.url().startsWith('http') && !req.url().startsWith(base))
      failures.push('External request ' + req.url())
  })
  const $ = (q: string) => p.locator(q)
  const click = (q: string) => $(q).click()
  const view = (name: string) => '[data-view="' + name + '"]'
  const layer = (name: string) => '[data-layer="' + name + '"]'
  const frame = async (f: number) =>
    p.waitForFunction(
      (i) => (document.querySelector('#frame') as HTMLInputElement).value === String(i),
      f,
    )
  const open = async (path = '') => {
    await p.goto(base + path)
    await $('#loading').waitFor({ state: 'hidden' })
    await p.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((img) => img.decode()))
    })
    assert.equal(await $('.clip').count(), clips.length)
    assert.equal(await p.evaluate(() => !!(window as any).review), false)
  }
  const shot = async (name: string) => {
    await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
    await p.waitForTimeout(200)
    if (!portable) await p.screenshot({ path: 'docs/' + name + '.png' })
  }
  const rendered = () =>
    p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
  const pixels = async () => {
    await rendered()
    return p.evaluate(() =>
      (document.querySelector('#scene') as HTMLCanvasElement).toDataURL('image/jpeg', 0.6),
    )
  }
  mkdirSync('docs/validation', { recursive: true })
  await open()
  await frame(hero.highlight)
  await shot('viewer')
  await click('#export')
  await shot('export')
  await click('#export')
  complete('Production viewer, thumbnails, fonts and saved start pose')
  await click('#start')
  await frame(0)
  await click('#next')
  await frame(1)
  await click('#prev')
  await frame(0)
  await click('#end')
  await frame(hero.frameCount - 1)
  await $('#frame').fill('23')
  await $('#frame').press('Enter')
  await frame(23)
  await rendered()
  assert.equal(await $('#scrub').inputValue(), '23')
  await $('#scrub').focus()
  await $('#scrub').press('ArrowRight')
  await frame(24)
  const box = (await $('#scrub').boundingBox())!
  await p.mouse.click(box.x + box.width * 0.5, box.y + 10)
  await rendered()
  assert.ok(
    Math.abs(+(await $('#frame').inputValue()) - (hero.frameCount - 1) * 0.5) <= 1,
    'click at midpoint returned ' + (await $('#frame').inputValue()),
  )
  await click('#markers button[data-highlight]')
  await frame(hero.highlight)
  await $('#speed').selectOption('.5')
  await click('#play')
  await p.waitForFunction(
    (i) => +(document.querySelector('#frame') as HTMLInputElement).value > i + 3,
    hero.highlight,
  )
  await click('#play')
  await $('#play[data-running=false]').waitFor()
  await $('#speed').selectOption('2')
  await click('#loop')
  await click('#end')
  await click('#prev')
  await click('#play')
  await frame(hero.frameCount - 1)
  await $('#play[data-running=false]').waitFor()
  await click('#loop')
  await click('#prev')
  await click('#play')
  await p.waitForFunction(() => +(document.querySelector('#frame') as HTMLInputElement).value < 40)
  await click('#play')
  complete('Transport, typed frame, scrub, phase markers, half and double speed, loop on and off')
  await $('#speed').selectOption('1')
  await click('#markers button[data-highlight]')
  await frame(hero.highlight)
  const shots = new Set<string>()
  for (const name of ['front', 'side', 'back', 'top', 'free']) {
    await click(view(name))
    await $(view(name) + '[aria-pressed="true"]').waitFor()
    shots.add(await pixels())
  }
  assert.equal(shots.size, 5)
  const canvas = (await $('#scene').boundingBox())!
  const x = canvas.x + canvas.width / 2,
    y = canvas.y + canvas.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 137, y - 45, { steps: 5 })
  await p.mouse.up()
  await p.waitForTimeout(420)
  const rotated = await pixels()
  assert.ok(!shots.has(rotated))
  await p.mouse.wheel(0, 450)
  await p.waitForTimeout(350)
  assert.ok((await pixels()) !== rotated)
  await click('#fit')
  complete('Five camera presets, orbit drag, zoom wheel and reset')
  for (const l of ['joints', 'skeleton', 'trail']) await click(layer(l))
  assert.equal(await $('#joint option').count(), rig.joints.length)
  await $('#joint').selectOption(String(rig.id('RightFoot')))
  const doc = JSON.parse(readFileSync('public/motions/' + hero.id + '.json', 'utf8'))
  const expected = doc.frames[hero.highlight].globalPositions[rig.id('RightFoot')].map(
    (x: number) => x.toFixed(3) + ' m',
  )
  await rendered()
  assert.deepEqual(await $('#coords b').allTextContents(), expected)
  await shot('inspect')
  await click(layer('balance'))
  await rendered()
  const metrics = JSON.parse(readFileSync('public/reports/' + hero.id + '.json', 'utf8'))
  const height = metrics.balance.trace[hero.highlight].centerM[1]
  assert.equal(await $('#mass-height').textContent(), height.toFixed(3) + ' m')
  assert.equal(await $('#left-contact').textContent(), 'Forefoot')
  assert.equal(await $('#right-contact').textContent(), 'Air')
  await shot('balance')
  await click(layer('balance'))
  complete('Center of mass height and left/right support agree with the saved evaluation')
  await click(layer('mesh'))
  await click(layer('grid'))
  await click(view('front'))
  await shot('skeleton')
  await $('#joint').selectOption(String(rig.id('Head')))
  await p.waitForFunction(() => document.querySelector('#coords')!.textContent!.includes(' m'))
  await rendered()
  assert.notDeepEqual(await $('#coords b').allTextContents(), expected)
  await click('#expand')
  await p.keyboard.press('Escape')
  assert.ok(await $('#library').isVisible())
  await click('#help')
  assert.ok(await $('#shortcuts').isVisible())
  await click('#dismiss')
  complete('Mesh, skeleton, joints, numerical position, trail, grid, focus, shortcuts')
  await p.keyboard.press('/')
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'filter')
  await $('#filter').fill('nonsense')
  assert.equal(await $('.clip').count(), 0)
  await $('#filter').fill('right straight')
  assert.equal(
    await $('.clip').count(),
    clips.filter((c) => c.name.toLowerCase().includes('right straight')).length,
  )
  await click('.clip[data-id="straight-right"]')
  await $('#play[data-running=true]').waitFor()
  await click('#start')
  assert.equal(await $('#title').textContent(), 'Right straight')
  await $('#filter').fill('')
  complete('Search, library selection, auto-play and clip change')
  async function download(format: string) {
    await click('#export')
    const wait = p.waitForEvent('download')
    await click(format === 'report' ? '#report-link' : '[data-format="' + format + '"]')
    const item = await wait
    return readFileSync(await item.path())
  }
  for (const ext of ['glb', 'json', 'bvh', 'report']) {
    const path =
      ext === 'report' ? 'public/reports/straight-right.json' : 'public/motions/straight-right.' + ext
    assert.ok((await download(ext)).equals(readFileSync(path)), ext + ' download')
  }
  const original = decodeFile(
    readFileSync('public/motions/straight-right.json'),
    'source.json',
    rig.skeleton,
  )
  const motion = await download('motion')
  assert.ok(motion.equals(Buffer.from(encodeMotionGLB(original))))
  assert.ok((await download('godot')).equals(Buffer.from(encodeGodot([original]))))
  complete('Character, motion-only, Godot, BVH and JSON downloads match their sources')
  if (portable) {
    let count = 0
    for (const c of clips) {
      await click('.clip[data-id="' + c.id + '"]')
      await $('.clip[data-id="' + c.id + '"][aria-current=true]').waitFor()
      await click('#start')
      await frame(0)
      for (const ext of ['glb', 'json', 'bvh', 'report']) {
        if (ext === 'report' && (await $('#report-link').evaluate((e) => e.hasAttribute('hidden'))))
          continue
        count++
        const path =
          ext === 'report' ? 'public/reports/' + c.id + '.json' : 'public/motions/' + c.id + '.' + ext
        assert.ok((await download(ext)).equals(readFileSync(path)), c.id + ' ' + ext + ' embedded')
      }
    }
    complete('Browser offline, all ' + count + ' embedded downloads byte-identical')
  }
  for (const [n, [id, ext, out]] of [
    ['side-kick-right', 'glb', 'bvh'],
    ['uppercut-right', 'json', 'glb'],
    ['hook-left', 'bvh', 'json'],
  ].entries()) {
    const path = 'public/motions/' + id + '.' + ext
    const reference = decodeFile(readFileSync(path), path, rig.skeleton)
    const file = p.waitForEvent('filechooser')
    await click('#import')
    await (await file).setFiles(path)
    await $('.clip[data-id="import-' + (n + 1) + '"][aria-current=true]').waitFor()
    await click('#end')
    await frame(reference.frameCount - 1)
    const c = decodeFile(await download(out), 'roundtrip.' + out, rig.skeleton)
    assert.equal(c.frameCount, reference.frameCount)
    c.frames.forEach((f, i) =>
      f.positions.forEach((p, k) => assert.ok(dist(p, reference.frames[i].positions[k]) < 1e-6)),
    )
  }
  complete('Import GLB, JSON and BVH, then export each to a different format and compare every joint')
  await $('#file').setInputFiles({
    name: 'test.motion.glb',
    mimeType: 'model/gltf-binary',
    buffer: motion,
  })
  await $('.clip[data-id="import-4"][aria-current=true]').waitFor()
  await click('#end')
  await frame(original.frameCount - 1)
  const roundTrip = decodeFile(await download('json'), 'roundtrip.json', rig.skeleton)
  roundTrip.frames.forEach((f, i) =>
    f.positions.forEach((v, k) => assert.ok(dist(v, original.frames[i].positions[k]) < 1e-6)),
  )
  // Encode the exact source the viewer imported. An extra GLB encode/decode
  // would round normalized rotations through a second float32 conversion.
  const imported = decodeFile(motion, 'test.motion.glb', rig.skeleton)
  imported.id = 'import-4'
  imported.category = 'Imported'
  assert.ok((await download('godot')).equals(Buffer.from(encodeGodot([imported]))))
  assert.ok((await download('motion')).equals(Buffer.from(encodeMotionGLB(imported))))
  await click('.clip[data-id="inward-crescent-left"]')
  await $('.clip[data-id="inward-crescent-left"][aria-current=true]').waitFor()
  await click('#start')
  assert.equal(await $('#report-link').evaluate((e) => e.hasAttribute('hidden')), true)
  const crescent = decodeFile(await download('motion'), 'crescent.motion.glb', rig.skeleton)
  assert.equal(crescent.id, 'inward-crescent-left')
  complete('Motion-only import, re-export to JSON and Godot, and single-action export')
  await p.setViewportSize({ width: 390, height: 844 })
  await open('?clip=shadow-flow')
  await shot('mobile')
  await click('#library-toggle')
  await click('.clip[data-id="front-kick-right"]')
  await $('#play[data-running=true]').waitFor()
  await click('#prev')
  await click('#layer-toggle')
  await click(layer('joints'))
  await $('#coords b').first().waitFor({ state: 'visible' })
  await click('#layer-toggle')
  await click('#library-toggle')
  await click('.clip[data-id="shadow-flow"]')
  await $('#play[data-running=true]').waitFor()
  await click('#prev')
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1000, 710],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await rendered()
    await p.waitForTimeout(210)
    const offenders = await p.evaluate(() => {
      const visible = [
        ...document.querySelectorAll(
          'header button,#bar button,#bar select,#bar input,#camera,.viewport-buttons,#markers button',
        ),
      ]
        .map((el) => ({ box: el.getBoundingClientRect(), id: el.id || el.textContent }))
        .filter((o) => o.box.width && o.box.height)
      return visible
        .filter(
          ({ box }, i) =>
            box.x < -0.5 ||
            box.y < 0 ||
            box.right > innerWidth + 0.5 ||
            box.bottom > innerHeight + 1 ||
            visible
              .slice(i + 1)
              .some(
                ({ box: b }) =>
                  Math.min(box.right, b.right) > Math.max(box.left, b.left) + 1 &&
                  Math.min(box.bottom, b.bottom) > Math.max(box.top, b.top) + 1,
              ),
        )
        .map((o) => o.id)
    })
    if (offenders.length) failures.push(width + 'px overlap: ' + offenders.join(', '))
  }
  complete('Mobile controls and responsive layouts across five viewport sizes')
  await open('?clip=shadow-flow&play=1')
  await $('#play[data-running=true]').waitFor()
  assert.equal(await $('#title').textContent(), 'Shadowboxing flow')
  await p.waitForFunction(() => Number((document.querySelector('#frame') as HTMLInputElement).value) > 0)
  await click('#play')
  assert.ok(Number(await $('#frame').inputValue()) < 200)
  complete('Linked performance starts playing from the entrance')
  assert.deepEqual(failures, [])
  save('docs/validation/' + (portable ? 'portable' : 'viewer') + '.json', { checks, failures })
} finally {
  await b.close()
  server?.httpServer.close()
}
