import * as T from 'three'
import { instant } from '../solver/pressure'
import type { Contact, Pose } from '../core/rig'
import type { Stage } from './stage'

const teal = 0x00856f
const layer = (color: number, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    side: T.DoubleSide,
  })

/** Read-only analysis overlay. The marker shows the mass-weighted joint
 * estimate and its vertical projection. The hull is the available area
 * of support, not measured contact pressure. */
export class BalanceOverlay {
  readonly group = new T.Group()
  private mass = new T.Mesh(new T.SphereGeometry(0.023, 16, 10), layer(teal))
  private floor = new T.Mesh(new T.RingGeometry(0.025, 0.036, 36), layer(teal))
  private drop = new T.Line(
    new T.BufferGeometry(),
    new T.LineDashedMaterial({
      color: teal,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      dashSize: 0.035,
      gapSize: 0.021,
    }),
  )
  private patch = new T.Mesh(new T.BufferGeometry(), layer(teal, 0.27))
  private outline = new T.LineLoop(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: teal,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  )
  private coordinates = new T.Float32BufferAttribute(new Float32Array(12 * 3), 3)
  constructor(private stage: Stage) {
    const halo = new T.Mesh(new T.SphereGeometry(0.031, 16, 10), layer(0xffffff))
    halo.renderOrder = 10
    this.mass.renderOrder = 11
    this.mass.add(halo)
    this.floor.rotation.x = -Math.PI / 2
    this.patch.geometry.setAttribute('position', this.coordinates)
    this.patch.geometry.setIndex(Array.from({ length: 10 }, (_, i) => [0, i + 1, i + 2]).flat())
    this.outline.geometry.setAttribute('position', this.coordinates)
    this.drop.geometry.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(6), 3))
    this.drop.geometry.setAttribute('lineDistance', new T.Float32BufferAttribute([0, 1], 1))
    for (const item of [this.patch, this.outline, this.floor, this.drop]) {
      item.renderOrder = 3
      item.frustumCulled = false
    }
    this.group.add(this.patch, this.outline, this.floor, this.drop, this.mass)
    this.group.visible = false
    stage.scene.add(this.group)
  }
  update(pose: Pose, contacts: [Contact, Contact]) {
    const rig = this.stage.rig
    const { center, polygon } = instant(rig, rig.fk(pose), contacts)
    const [x, y, z] = center
    this.mass.position.set(x, y, z)
    this.floor.position.set(x, 0.004, z)
    const { position, lineDistance } = this.drop.geometry.attributes
    position.setXYZ(0, x, 0.005, z)
    position.setXYZ(1, x, y, z)
    lineDistance.setX(1, y)
    position.needsUpdate = lineDistance.needsUpdate = true
    polygon.forEach(([px, , pz], i) => this.coordinates.setXYZ(i, px, 0.002, pz))
    this.coordinates.needsUpdate = true
    this.patch.geometry.setDrawRange(0, Math.max(0, polygon.length - 2) * 3)
    this.outline.geometry.setDrawRange(0, polygon.length)
    return y
  }
}
