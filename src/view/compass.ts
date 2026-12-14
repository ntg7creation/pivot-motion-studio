import { Camera, Vector3 } from 'three'

/** The axes follow the view, regardless of clip heading. */
export function compass(canvas: HTMLCanvasElement, camera: Camera) {
  const ctx = canvas.getContext('2d')!,
    q = camera.quaternion.clone().invert()
  ctx.clearRect(0, 0, 144, 144)
  const axes = [
    ['X', '#c6533e', 1, 0, 0],
    ['Y', '#298466', 0, 1, 0],
    ['Z', '#3970ad', 0, 0, 1],
  ] as const
  const dir = axes.map(([label, color, x, y, z]) => ({
    label,
    color,
    p: new Vector3(x, y, z).applyQuaternion(q),
  }))
  // Separate labels when the X and Z projections nearly coincide.
  const marks = dir.map(({ label, color, p }) => ({
    label,
    color,
    p,
    x: 72 + p.x * 50,
    y: 72 - p.y * 50,
  }))
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < i; j++) {
      const a = marks[i],
        b = marks[j]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (d >= 27) continue
      const shift = (27 - d) / 2,
        dx = (a.x - b.x) / (d || 1),
        dy = (a.y - b.y) / (d || 1)
      a.x += dx * shift
      b.x -= dx * shift
      a.y += dy * shift
      b.y -= dy * shift
    }
  for (const { label, color, p, x, y } of marks.sort((a, b) => a.p.z - b.p.z)) {
    ctx.beginPath()
    ctx.moveTo(72 - p.x * 24, 72 + p.y * 24)
    ctx.lineTo(72, 72)
    ctx.strokeStyle = '#9ea7b1'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(72, 72)
    ctx.lineTo(x, y)
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, 12, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.font = 'bold 16px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, x, y + 1)
  }
}
