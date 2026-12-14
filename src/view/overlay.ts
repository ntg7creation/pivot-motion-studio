import * as T from 'three'
import type { Clip } from '../core/rig'
import { Stage } from './stage'

const vUp = new T.Vector3(0, 1, 0)
const material = (color: number, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity,
  })
export function readable(name: string) {
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d+)/g, '$1 $2')
    .replace('Up Leg', 'Thigh')
    .replace('Fore Arm', 'Forearm')
    .replace('Toe Base', 'Ball of foot')
}
const small = (name: string) => /Hand.+\d|Twist|Eye|Lid/.test(name)
export class Overlay {
  readonly bars = new T.Group()
  readonly dots = new T.Group()
  readonly trace = new T.Group()
  readonly nodes: T.Mesh[] = []
  readonly links: T.Mesh[] = []
  readonly positions: T.Vector3[] = []
  private dot = new T.SphereGeometry(1, 12, 8)
  private jointMaterial = material(0x007bad)
  private selectedMaterial = material(0xff592c)
  private ringMaterial = material(0xffffff)
  private active = new T.Mesh(this.dot, this.selectedMaterial)
  private halo = new T.Mesh(this.dot, this.ringMaterial)
  private past = material(0x016bb1, 0.95)
  private future = material(0x0578b5, 0.38)
  private segmentCount = 0
  private focus = 0
  constructor(readonly stage: Stage) {
    stage.scene.add(this.bars, this.dots, this.trace, this.active, this.halo)
    const bar = new T.CylinderGeometry(1, 1, 1, 8)
    const boneMat = material(0x153750, 0.94)
    stage.rig.joints.forEach((j, i) => {
      const sphere = new T.Mesh(this.dot, this.jointMaterial)
      sphere.renderOrder = 7
      sphere.scale.setScalar(small(j.name) ? 0.006 : 0.016)
      sphere.userData.index = i
      this.nodes.push(sphere)
      this.dots.add(sphere)
      const link = new T.Mesh(bar, boneMat)
      link.renderOrder = 6
      link.visible = i > 0
      this.links.push(link)
      this.bars.add(link)
      this.positions.push(new T.Vector3())
    })
    this.active.scale.setScalar(0.023)
    this.halo.scale.setScalar(0.03)
    this.halo.renderOrder = 8
    this.active.renderOrder = 9
    this.dots.visible = this.bars.visible = this.trace.visible = false
  }
  select(clip: Clip, index: number) {
    this.focus = index
    for (const child of this.trace.children) if (child instanceof T.Mesh) child.geometry.dispose()
    this.trace.clear()
    const points = clip.frames.map((f) => new T.Vector3(...f.positions[index]))
    this.segmentCount = points.length - 1
    // Straight sections between the actual saved samples. No smoothing
    // of the trace, so measurement and visualization agree at every frame.
    const geometry = new T.BufferGeometry()
    const pos: number[] = [],
      ix: number[] = []
    const basis = new T.Vector3(1, 0, 0)
    for (let i = 0; i < points.length; i++) {
      const dir = points[Math.min(i + 1, points.length - 1)]
        .clone()
        .sub(points[Math.max(0, i - 1)])
        .normalize()
      if (dir.lengthSq() < 0.01) dir.set(0, 0, 1)
      if (Math.abs(dir.dot(basis)) > 0.99)
        basis.copy(Math.abs(dir.y) < 0.9 ? vUp : new T.Vector3(0, 0, 1))
      basis.addScaledVector(dir, -basis.dot(dir)).normalize()
      const side = new T.Vector3().crossVectors(dir, basis)
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4
        pos.push(
          ...points[i]
            .clone()
            .addScaledVector(basis, 0.006 * Math.cos(a))
            .addScaledVector(side, 0.006 * Math.sin(a))
            .toArray(),
        )
        if (i > 0) {
          const l = (i - 1) * 8 + k,
            h = (i - 1) * 8 + ((k + 1) % 8)
          ix.push(l, h, h + 8, l, h + 8, l + 8)
        }
      }
    }
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geometry.setIndex(ix)
    const tube = new T.Mesh(geometry, [this.past, this.future])
    tube.renderOrder = 4
    this.trace.add(tube)
  }
  update(cursor: number) {
    const { joints } = this.stage.rig
    const target = this.positions[this.focus]
    this.active.visible = this.halo.visible = this.trace.visible || this.dots.visible
    if (this.bars.visible || this.dots.visible || this.trace.visible) {
      for (let i = 0; i < joints.length; i++) {
        const v = this.positions[i].setFromMatrixPosition(this.stage.bones[i].matrixWorld)
        this.nodes[i].position.copy(v)
        if (i === 0 || !this.bars.visible) continue
        const from = this.positions[joints[i].parent],
          link = this.links[i]
        const dir = v.clone().sub(from)
        link.position.copy(from).lerp(v, 0.5)
        const width = small(joints[i].name) ? 0.0028 : this.stage.actor.visible ? 0.007 : 0.012
        link.scale.set(width, dir.length(), width)
        link.quaternion.setFromUnitVectors(vUp, dir.normalize())
      }
      this.active.position.copy(target)
      this.halo.position.copy(target)
      const line = this.trace.children[0] as T.Mesh
      if (line) {
        const end = Math.round(cursor) * 48
        line.geometry.clearGroups()
        line.geometry.addGroup(0, end, 0)
        line.geometry.addGroup(end, this.segmentCount * 48 - end, 1)
      }
    }
    return target
  }
  pick(x: number, y: number) {
    if (!this.dots.visible) return
    const rect = this.stage.canvas.getBoundingClientRect(),
      ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2((2 * (x - rect.left)) / rect.width - 1, 1 - (2 * (y - rect.top)) / rect.height),
      this.stage.camera,
    )
    return ray.intersectObjects(this.nodes, false)[0]?.object.userData.index as number | undefined
  }
}
