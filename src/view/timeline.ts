import type { Player } from '../playback/player'
const el = (id: string) => document.getElementById(id)!
export function drawRuler(player: Player) {
  const { clip, last } = player
  const ticks = el('ticks'),
    markers = el('markers'),
    width = ticks.clientWidth
  ticks.replaceChildren()
  markers.replaceChildren()
  const big =
    [5, 10, 15, 20, 30, 40, 60, 90, 120, 180, 300, 600, 1200, 2400, 6000].find(
      (k) => (width * k) / last >= 54,
    ) ?? 12000
  const small = big >= 15 ? big / 5 : 1
  function tick(i: number, major: boolean) {
    const bar = document.createElement('div')
    bar.className = 'tick' + (major ? ' major' : '')
    bar.style.left = (i / last) * 100 + '%'
    if (major) {
      const label = document.createElement('b')
      label.textContent = String(i)
      bar.append(label)
    }
    ticks.append(bar)
  }
  for (let i = 0; i < last; i += small) tick(i, i % big === 0 && ((last - i) * width) / last > 30)
  tick(last, true)
  let previousRight = -Infinity
  for (const [index, m] of clip.markers.entries()) {
    const button = document.createElement('button')
    button.style.left = (m.frame / last) * 100 + '%'
    const compact =
      (width < 1250 && clip.markers.length > 4) || (width < 670 && clip.category === 'Combinations')
    const title = m.label
      .replace(/^(L|Left) straight$/, 'Jab')
      .replace(/^(R|Right) straight$/, 'Cross')
      .replace(/^(L|Left|R|Right) /, '')
    button.textContent = compact && title ? title[0].toUpperCase() + title.slice(1) : m.label
    button.title = m.label + ' · Frame ' + m.frame
    button.setAttribute('aria-label', button.title)
    if (m.frame === clip.highlight) button.dataset.highlight = ''
    button.onclick = () => player.seek(m.frame)
    markers.append(button)
    const x = (m.frame / last) * width
    const half = button.offsetWidth / 2
    const tight = width < 865 && clip.markers.length > 4
    if (tight ? index % 2 !== 0 : x - half < previousRight + 4) {
      button.classList.add('stagger')
    } else previousRight = x + half
  }
}
