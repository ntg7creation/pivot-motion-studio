import { createElement, ChevronDown, FileUp } from 'lucide'
import type { ClipInfo } from '../core/rig'
import { asset } from './resources'

export function renderLibrary(clips: ClipInfo[], active: string, onPick: (id: string) => void) {
  const nav = document.getElementById('motions')!
  const search = document.getElementById('filter') as HTMLInputElement
  const query = search.value.trim().toLowerCase()
  const shown = clips.filter((c) => (c.name + ' ' + c.category).toLowerCase().includes(query))
  const groups = [
    'Imported',
    'Kicks',
    'Punches',
    'Knees & elbows',
    'Blocks & parries',
    'Evasions',
    'Stances',
    'Combinations',
    'Footwork',
    'Directions',
    'Transitions',
    'Recoveries',
  ]
  const closed = new Set(
    Array.from(nav.querySelectorAll<HTMLElement>('.group-heading[aria-expanded=false]')).map(
      (el) => el.dataset.group,
    ),
  )
  nav.replaceChildren()
  document.getElementById('count')!.textContent = String(shown.length)
  if (!shown.length) {
    const message = document.createElement('p')
    message.textContent = 'No motions found.'
    nav.append(message)
  }
  for (const category of groups) {
    const subset = shown.filter((c) => c.category === category)
    if (!subset.length) continue
    const group = document.createElement('section'),
      header = document.createElement('button'),
      list = document.createElement('div')
    group.append(header, list)
    nav.append(group)
    header.className = 'group-heading'
    header.dataset.group = category
    header.textContent = category
    header.append(createElement(ChevronDown))
    const fold = (value: boolean) => {
      list.hidden = value
      header.setAttribute('aria-expanded', String(!value))
    }
    fold(!query && closed.has(category))
    header.onclick = () => fold(!list.hidden)
    for (const c of subset) {
      const btn = document.createElement('button')
      btn.className = 'clip'
      btn.dataset.id = c.id
      btn.title = c.name
      btn.setAttribute('aria-current', String(active === c.id))
      if (c.category === 'Imported') {
        const icon = document.createElement('span')
        icon.className = 'placeholder'
        icon.append(createElement(FileUp))
        btn.append(icon)
      } else {
        const img = document.createElement('img')
        img.src = asset('thumbnails/' + c.id + '.webp')
        img.alt = ''
        btn.append(img)
      }
      const label = document.createElement('span'),
        duration = document.createElement('small')
      label.className = 'name'
      label.textContent = c.name
      duration.textContent = c.duration.toFixed(2) + 's'
      btn.append(label, duration)
      btn.onclick = () => onPick(c.id)
      list.append(btn)
    }
  }
}
