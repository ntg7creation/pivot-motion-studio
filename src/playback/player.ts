import { clamp, lerp, slerp } from '../core/math'
import type { Clip, Pose } from '../core/rig'

/** Playback is a consumer of saved samples. The angular interpolation
 * between two frames stays on the unit sphere. */
export class Player {
  playing = false
  speed = 1
  loop = true
  cursor = 0
  constructor(public clip: Clip) {
    this.loop = clip.loop
  }
  get last() {
    return this.clip.frameCount - 1
  }
  get frame() {
    return Math.round(this.cursor)
  }
  get time() {
    return this.cursor / this.clip.fps
  }
  load(c: Clip, play = false) {
    this.clip = c
    this.loop = c.loop
    this.cursor = play ? 0 : c.highlight
    this.playing = play
  }
  play() {
    if (this.cursor >= this.last) this.cursor = 0
    this.playing = true
  }
  toggle() {
    if (this.playing) this.playing = false
    else this.play()
  }
  seek(frame: number) {
    this.playing = false
    this.cursor = clamp(frame, 0, this.last)
  }
  step(n: number) {
    this.seek(this.frame + n)
  }
  advance(seconds: number) {
    if (!this.playing) return
    this.cursor += seconds * this.speed * this.clip.fps
    if (this.cursor >= this.last) {
      if (this.loop) this.cursor %= this.last
      else this.seek(this.last)
    }
  }
  pose(): Pose {
    const i = Math.floor(this.cursor),
      alpha = this.cursor - i
    const a = this.clip.frames[i]
    if (alpha === 0) return a
    const b = this.clip.frames[i + 1]
    return {
      root: lerp(a.root, b.root, alpha),
      rotations: a.rotations.map((r, k) => slerp(r, b.rotations[k], alpha)),
    }
  }
}
