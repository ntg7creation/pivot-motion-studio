import { add, ID, inv, normalize, product, rotate, type Q, type V } from './math'

export interface Joint {
  name: string
  parent: number
  offset: V
  restRotation: Q
  restPosition: V
}
export interface Skeleton {
  id: string
  unit: 'm'
  axes: string
  joints: Joint[]
}
export const sides = ['Left', 'Right'] as const
export type Side = (typeof sides)[number]
export interface Pose {
  root: V
  rotations: Q[]
}
export interface World {
  p: V[]
  q: Q[]
}
export type Contact = 'flat' | 'ball' | 'air'
export interface Sample extends Pose {
  positions: V[]
  contacts: [Contact, Contact]
}
export interface ClipInfo {
  id: string
  name: string
  category: string
  fps: number
  frameCount: number
  duration: number
  heading: number
  focus: string
  highlight: number
  loop: boolean
  markers: { label: string; frame: number }[]
}
export interface Clip extends ClipInfo {
  frames: Sample[]
  skeleton: Skeleton
}

export class Rig {
  readonly indices: Record<string, number> = Object.create(null)
  readonly joints: Joint[]
  constructor(readonly skeleton: Skeleton) {
    this.joints = skeleton.joints
    this.joints.forEach((j, i) => {
      if (j.name in this.indices || j.parent >= i || (i === 0 ? j.parent !== -1 : j.parent < 0))
        throw Error('Invalid hierarchy at ' + j.name)
      this.indices[j.name] = i
    })
  }
  id(name: string) {
    const index = this.indices[name]
    if (index === undefined) throw Error('Unknown joint ' + name)
    return index
  }
  rest(name: string) {
    return this.joints[this.id(name)].restPosition
  }
  offset(name: string) {
    return this.joints[this.id(name)].offset
  }
  bindPose(): Pose {
    return { root: this.joints[0].offset, rotations: this.joints.map((j) => j.restRotation) }
  }
  fk(pose: Pose): World {
    const p: V[] = [],
      q: Q[] = []
    for (let i = 0; i < this.joints.length; i++) {
      const { parent, offset } = this.joints[i]
      p[i] = i === 0 ? pose.root : add(p[parent], rotate(q[parent], offset))
      q[i] = i === 0 ? pose.rotations[i] : product(q[parent], pose.rotations[i])
    }
    return { p, q }
  }
}

/** Top-down pose builder. Parents must be set before children. */
export class Body {
  readonly rotations: Q[]
  readonly world: Q[]
  readonly positions: V[]
  constructor(
    readonly rig: Rig,
    readonly root: V,
    heading: Q,
  ) {
    this.rotations = rig.joints.map(() => ID)
    this.world = rig.joints.map(() => ID)
    this.positions = rig.joints.map((j) => j.restPosition)
    this.rotations[0] = this.world[0] = heading
    this.positions[0] = root
  }
  start(name: string) {
    const { parent, offset } = this.rig.joints[this.rig.id(name)]
    return add(this.positions[parent], rotate(this.world[parent], offset))
  }
  pos(name: string) {
    return this.positions[this.rig.id(name)]
  }
  orientation(name: string) {
    return this.world[this.rig.id(name)]
  }
  set(name: string, q: Q, absolute = false) {
    const i = this.rig.id(name),
      p = this.rig.joints[i].parent
    this.positions[i] = this.start(name)
    this.rotations[i] = normalize(absolute ? product(inv(this.world[p]), q) : q)
    this.world[i] = product(this.world[p], this.rotations[i])
  }
  global(name: string, q: Q) {
    this.set(name, q, true)
  }
}
