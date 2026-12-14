import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import {
  createIcons,
  createElement,
  PanelLeft,
  Keyboard,
  FolderOpen,
  Download,
  ChevronDown,
  ChevronUp,
  Box,
  Bone,
  Braces,
  Activity,
  X,
  Search,
  Layers2,
  PersonStanding,
  CircleDot,
  Spline,
  Grid3x3,
  Scan,
  Maximize2,
  Minimize2,
  SkipBack,
  StepBack,
  Play,
  Pause,
  StepForward,
  SkipForward,
  Repeat,
  Scale,
} from 'lucide'
import { Rig, type Clip, type ClipInfo, type Skeleton } from './core/rig'
import { decodeFile, encodeFile, type Format } from './io/motion'
import { encodeMotionGLB } from './io/glb'
import { encodeGodot } from './io/godot'
import { Player } from './playback/player'
import { Stage } from './view/stage'
import { cameraFor } from './view/framing'
import { Overlay, readable } from './view/overlay'
import { BalanceOverlay } from './view/balance'
import { compass } from './view/compass'
import { renderLibrary } from './view/library'
import { drawRuler } from './view/timeline'
import { asset, file, download, portable } from './view/resources'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const buttons = (selector: string) => Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
const pressed = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on))
const expanded = (el: HTMLElement, on: boolean) => el.setAttribute('aria-expanded', String(on))

let timeout = 0
function toast(msg: string) {
  get('toast').textContent = msg
  get('toast').hidden = false
  clearTimeout(timeout)
  timeout = window.setTimeout(() => (get('toast').hidden = true), 3400)
}
function report(e: unknown) {
  console.error(e)
  toast(e instanceof Error ? e.message : 'Unable to read this motion.')
}

createIcons({
  icons: {
    PanelLeft,
    Keyboard,
    FolderOpen,
    Download,
    ChevronDown,
    ChevronUp,
    Box,
    Bone,
    Braces,
    Activity,
    X,
    Search,
    Layers2,
    PersonStanding,
    CircleDot,
    Spline,
    Grid3x3,
    Scan,
    Maximize2,
    SkipBack,
    StepBack,
    Play,
    StepForward,
    SkipForward,
    Repeat,
    Scale,
  },
})

async function main() {
  const scene = get<HTMLCanvasElement>('scene')
  const [skeleton, clips, base, reports] = await Promise.all([
    file('character/skeleton.json').then((r) => r.json() as Promise<Skeleton>),
    file('motions/index.json').then((r) => r.json() as Promise<ClipInfo[]>),
    file('character/athlete.glb').then(async (r) => new Uint8Array(await r.arrayBuffer())),
    file('reports/index.json')
      .then((r) => r.json() as Promise<{ id: string; frameCount: number }[]>)
      .catch(() => []),
  ])
  const rig = new Rig(skeleton),
    stage = new Stage(scene, rig)
  const params = new URLSearchParams(location.search)
  const first =
    clips.find((c) => c.id === params.get('clip')) ?? clips.find((c) => c.id === 'roundhouse-right')!
  const imports = new Map<string, Clip>()
  async function load(id: string) {
    if (imports.has(id)) return imports.get(id)!
    const path = 'motions/' + id + '.json'
    return decodeFile(new Uint8Array(await (await file(path)).arrayBuffer()), path, skeleton)
  }
  const [initial] = await Promise.all([load(first.id), stage.load(base)])
  const player = new Player(initial),
    overlay = new Overlay(stage)
  const balance = new BalanceOverlay(stage)
  const joint = get<HTMLSelectElement>('joint')
  const filter = get<HTMLInputElement>('filter'),
    timeline = get<HTMLInputElement>('scrub'),
    frame = get<HTMLInputElement>('frame')
  const mobile = matchMedia('(max-width:970px)'),
    small = matchMedia('(max-width:730px), (max-height:640px)')
  const axes = get<HTMLCanvasElement>('axes'),
    menu = get('export-menu'),
    dialog = get<HTMLDialogElement>('shortcuts')
  const toggles = buttons('[data-layer]'),
    cameras = buttons('[data-view]')
  let mode = 'free',
    dirty = true,
    serial = 0,
    previous = -1,
    playing: boolean | undefined
  let lastTime = performance.now(),
    down = [0, 0]
  let compact = false
  const updateMode = (view: string) => {
    mode = view
    for (const btn of cameras) pressed(btn, btn.dataset.view === view)
  }
  function view(name: string) {
    stage.resize()
    const { azimuth, elevation, radius, center } = cameraFor(
      player.clip,
      name,
      scene.clientWidth || 1,
      scene.clientHeight || 1,
      document.body.classList.contains('focus'),
    )
    stage.view(azimuth, elevation, radius, center)
    updateMode(name)
    dirty = true
  }
  function focusJoint(k: number) {
    joint.value = String(k)
    overlay.select(player.clip, k)
    dirty = true
  }
  rig.joints
    .map((j, i) => [j.name, i] as const)
    .sort(([a], [b]) => Number(/Hand.+\d/.test(a)) - Number(/Hand.+\d/.test(b)))
    .forEach(([name, i]) => joint.add(new Option(readable(name), String(i))))
  joint.onchange = () => focusJoint(Number(joint.value))
  const libraryOpen = (open: boolean) => {
    get('library').classList.toggle('open', open)
    expanded(get('library-toggle'), open)
    if (open && !filter.value)
      get('motions').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
  }
  get('library-toggle').onclick = () => libraryOpen(!get('library').classList.contains('open'))
  get('close-library').onclick = get('scrim').onclick = () => libraryOpen(false)
  const catalog = () => renderLibrary(clips, player.clip.id, (id) => void select(id))
  filter.oninput = catalog
  function setLayers(open: boolean) {
    expanded(get('layer-toggle'), open)
    get('layer-list').hidden = !open
    refresh()
  }
  const layers: Record<string, boolean> = {
    mesh: true,
    skeleton: false,
    joints: false,
    trail: false,
    balance: false,
    grid: true,
  }
  function refresh() {
    toggles.forEach((el) => pressed(el, layers[el.dataset.layer!]))
    stage.actor.visible = layers.mesh
    overlay.bars.visible = layers.skeleton
    overlay.dots.visible = layers.joints
    overlay.trace.visible = layers.trail
    stage.grid.visible = layers.grid
    balance.group.visible = layers.balance
    get('balance-panel').hidden = !layers.balance || get('layer-list').hidden
    get('joint-panel').hidden = !(layers.joints || layers.trail) || get('layer-list').hidden
    dirty = true
  }
  for (const b of toggles)
    b.onclick = () => {
      const key = b.dataset.layer!
      layers[key] = !layers[key]
      if (!layers.mesh && !layers.skeleton && !layers.joints && !layers.trail)
        layers[key === 'mesh' ? 'skeleton' : 'mesh'] = true
      refresh()
    }
  get('layer-toggle').onclick = () => setLayers(get('layer-list').hidden)
  function responsiveLayers(first = false) {
    const narrow = small.matches || stage.camera.aspect < 1.5
    if (first || compact !== narrow) {
      compact = narrow
      setLayers(!narrow)
    }
  }
  responsiveLayers(true)
  scene.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]))
  scene.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return
    const k = overlay.pick(e.clientX, e.clientY)
    if (k !== undefined) {
      focusJoint(k)
      setLayers(true)
    }
  })
  stage.controls.addEventListener('start', () => updateMode('free'))
  stage.controls.addEventListener('change', () => {
    dirty = true
  })
  for (const button of cameras) button.onclick = () => view(button.dataset.view!)
  get('fit').onclick = () => view('free')
  const focusMode = () => {
    const focused = document.body.classList.toggle('focus')
    pressed(get('expand'), focused)
    get('expand').replaceChildren(createElement(focused ? Minimize2 : Maximize2))
    libraryOpen(false)
    dirty = true
  }
  get('expand').onclick = focusMode

  function updateClip(c: Clip, play = false) {
    player.load(c, play)
    get('category').textContent = c.category
    get('title').textContent = c.name
    get('meta').innerHTML =
      c.frameCount + ' frames<b>·</b>' + c.duration.toFixed(2) + ' s<b>·</b>' + c.fps + ' FPS'
    get('duration').textContent = c.duration.toFixed(2) + 's'
    timeline.max = frame.max = get('last').textContent = String(player.last)
    const reportLink = get<HTMLAnchorElement>('report-link')
    reportLink.hidden = !reports.some((r) => r.id === c.id && r.frameCount === c.frameCount)
    reportLink.href = asset('reports/' + c.id + '.json')
    reportLink.download = c.id + '-evaluation.json'
    for (const btn of buttons('.clip')) btn.setAttribute('aria-current', String(btn.dataset.id === c.id))
    drawRuler(player)
    pressed(get('loop'), player.loop)
    focusJoint(rig.id(c.focus))
    view(mode)
    previous = -1
    lastTime = performance.now()
  }
  async function select(id: string) {
    const ticket = ++serial
    libraryOpen(false)
    try {
      const c = await load(id)
      if (ticket === serial) updateClip(c, true)
    } catch (e) {
      report(e)
    }
  }
  const adjust = () => {
    view(mode)
    responsiveLayers()
    drawRuler(player)
    dirty = true
  }
  new ResizeObserver(adjust).observe(get('viewport'))
  mobile.onchange = () => libraryOpen(false)

  timeline.oninput = () => player.seek(+timeline.value)
  frame.onfocus = () => {
    player.playing = false
    frame.select()
  }
  frame.onchange = () => {
    player.seek(Math.round(+frame.value))
    // Keep the range's native keyboard cursor in sync even when the
    // visitor tabs straight from the number input before the next paint.
    timeline.value = frame.value = String(player.frame)
  }
  frame.onkeydown = (e) => {
    if (e.key === 'Enter') frame.blur()
  }
  get('start').onclick = () => player.seek(0)
  get('end').onclick = () => player.seek(player.last)
  get('prev').onclick = () => player.step(-1)
  get('next').onclick = () => player.step(1)
  get('play').onclick = () => player.toggle()
  get('loop').onclick = () => {
    player.loop = !player.loop
    pressed(get('loop'), player.loop)
  }
  const speed = get<HTMLSelectElement>('speed')
  speed.onchange = () => (player.speed = Number(speed.value))
  const menuOpen = (open: boolean) => {
    menu.hidden = !open
    expanded(get('export'), open)
  }
  get<HTMLButtonElement>('export').disabled = false
  get('export').onclick = () => menuOpen(menu.hidden)
  document.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.anchored')) menuOpen(false)
  })
  for (const b of buttons('[data-format]'))
    b.onclick = () => {
      const type = b.dataset.format as Format | 'motion' | 'godot'
      const clip = player.clip
      const name = clip.id + '.' + (type === 'motion' ? 'motion.glb' : type === 'godot' ? 'tres' : type)
      try {
        const bytes =
          type === 'motion'
            ? encodeMotionGLB(clip)
            : type === 'godot'
              ? encodeGodot([clip])
              : imports.has(clip.id)
                ? encodeFile(clip, type, base)
                : undefined
        void download('motions/' + name, name, bytes).catch(report)
      } catch (e) {
        report(e)
      }
      menuOpen(false)
    }
  get('report-link').onclick = (event) => {
    if (portable) {
      event.preventDefault()
      const id = player.clip.id
      void download('reports/' + id + '.json', id + '-evaluation.json').catch(report)
    }
    menuOpen(false)
  }

  async function importFile(f?: File) {
    if (!f) return
    try {
      if (f.size > 64 * 1024 * 1024) throw Error('Motion file exceeds 64 MB')
      const c = decodeFile(new Uint8Array(await f.arrayBuffer()), f.name, skeleton)
      ++serial
      c.category = 'Imported'
      c.id = 'import-' + (imports.size + 1)
      imports.set(c.id, c)
      const { frames, skeleton: source, ...info } = c
      clips.unshift(info)
      filter.value = ''
      catalog()
      updateClip(c)
      get('motions').scrollTop = 0
      toast('Loaded ' + c.name)
    } catch (e) {
      report(e)
    }
  }
  const input = get<HTMLInputElement>('file')
  input.onchange = () => {
    void importFile(input.files?.[0])
    input.value = ''
  }
  get('import').onclick = () => input.click()
  document.addEventListener('dragover', (e) => {
    e.preventDefault()
    document.body.classList.add('dragging')
  })
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) document.body.classList.remove('dragging')
  })
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    document.body.classList.remove('dragging')
    void importFile(e.dataTransfer?.files[0])
  })
  get('help').onclick = () => dialog.showModal()
  get('dismiss').onclick = () => dialog.close()
  document.addEventListener('keydown', (e) => {
    if (dialog.open || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Escape') {
      menuOpen(false)
      libraryOpen(false)
      if (document.body.classList.contains('focus')) focusMode()
    }
    if (
      e.target instanceof HTMLSelectElement ||
      (e.target instanceof HTMLInputElement && (e.target !== timeline || e.key !== ' '))
    )
      return
    const actions: Record<string, () => void> = {
      ' ': () => player.toggle(),
      arrowright: () => player.step(1),
      arrowleft: () => player.step(-1),
      home: () => player.seek(0),
      end: () => player.seek(player.last),
      r: () => view('free'),
      l: () => get('loop').click(),
      f: focusMode,
      '?': () => dialog.showModal(),
      '/': () => {
        if (document.body.classList.contains('focus')) focusMode()
        libraryOpen(true)
        filter.focus()
        filter.select()
      },
    }
    const fn = actions[e.key.toLowerCase()]
    if (fn) {
      e.preventDefault()
      fn()
    }
  })
  function render() {
    if (player.playing !== playing) {
      playing = player.playing
      const play = get('play')
      play.replaceChildren(createElement(playing ? Pause : Play))
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play')
      play.title = (playing ? 'Pause' : 'Play') + ' (Space)'
      play.dataset.running = String(playing)
    }
    if (previous !== player.cursor || dirty) {
      get('ruler').style.setProperty('--at', (player.cursor / player.last) * 100 + '%')
      if (document.activeElement !== frame) frame.value = String(player.frame)
      get('elapsed').textContent = player.time.toFixed(2) + 's'
      timeline.value = String(player.frame)
      previous = player.cursor
      const pose = player.pose()
      stage.pose(pose)
      if (layers.balance) {
        const contacts = player.clip.frames[player.frame].contacts
        const height = balance.update(pose, contacts)
        const labels = { air: 'Air', ball: 'Forefoot', flat: 'Flat' }
        get('mass-height').textContent = height.toFixed(3) + ' m'
        get('left-contact').textContent = labels[contacts[0]]
        get('right-contact').textContent = labels[contacts[1]]
      }
      const p = overlay.update(player.cursor)
      if (!get('joint-panel').hidden)
        get('coords').innerHTML = p
          .toArray()
          .map((v, i) => '<span>' + 'XYZ'[i] + '<b>' + v.toFixed(3) + ' m</b></span>')
          .join('')
      dirty = false
      stage.render()
      compass(axes, stage.camera)
    }
  }
  function tick(now: number) {
    player.advance(Math.min(0.15, Math.max(0, (now - lastTime) / 1000)))
    lastTime = now
    stage.controls.update()
    render()
    requestAnimationFrame(tick)
  }
  catalog()
  updateClip(initial, params.get('play') === '1')
  if (!mobile.matches)
    get('motions').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
  libraryOpen(false)
  get('loading').hidden = true
  render()
  if (import.meta.env.DEV && params.has('review')) {
    const show = async (id: string) => {
      updateClip(await load(id))
      render()
    }
    const pose = (i: number, az: number, el: number, radius: number, center: number[]) => {
      player.seek(i)
      stage.view(az, el, radius, center)
      dirty = true
      render()
    }
    Object.assign(window, { review: { stage, player, show, pose, overlay, render } })
  }
  requestAnimationFrame(tick)
}
main().catch((e) => {
  report(e)
  get('loading').textContent = 'Could not start the viewer. Check WebGL and reload.'
})
