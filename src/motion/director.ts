import { add, lerp, mix, rotate, ry, type V } from '../core/math'
import { type Side, type Rig } from '../core/rig'
import { sign, type Flight, type Plant } from '../solver/limbs'
import { arc, crest, pulse, ramp, wave } from './curves'
import { kickCue } from './kicks'
import { turnCue, type Turn } from './footwork'
import { soloCue, type Solo } from './solo'
import type { ArmBlend } from '../solver/limbs'

export const strikes = ['Straight', 'Hook', 'Uppercut', 'Front kick', 'Side kick', 'Roundhouse'] as const
export type Strike = (typeof strikes)[number]
export interface Action {
  side: Side
  kind: Strike
  t: number
  intensity?: number
}
export interface ArmCue {
  protract: number
  lift: number
  guardOffset: V
  spread: number
  shape?: ArmBlend
  roll: number
  strike?: { kind: Strike; reach: number; travel: number; load: number; fan: number }
  sweep?: number
  armGuard: number
  fingerTension: number
  returnArc?: number
  carry?: number
}
export interface LegCue extends Plant {
  pole: number
  flight?: Flight
}
export interface State {
  guard: number
  pelvis: V
  hips: V
  chest: V
  gaze: V
  breath: number
  blink: number
  look: number
  arms: Record<Side, ArmCue>
  feet: Record<Side, LegCue>
  facing: number
}
export interface Score {
  guard?: number
  cycle?: number
  transition?: number
  actions?: Action[]
  solo?: Solo
  blink?: number
  look?: number
  turn?: Turn
}
export const kick = (kind: Strike) => strikes.indexOf(kind) >= 3
export const other = (s: Side) => (s === 'Left' ? 'Right' : 'Left')
const pairs = <T>(fn: (s: Side) => T) => ({ Left: fn('Left'), Right: fn('Right') })

function feet(rig: Rig, side: Side, score: Score): LegCue {
  const s = sign(side),
    lead = s > 0
  const step = score.transition
  const a = lead ? 0.555 : 0.163,
    b = lead ? 0.816 : 0.432
  const t = step === undefined ? (score.guard ?? 1) : ramp(step, a, b)
  const swing = step === undefined ? 0 : arc(step, a - 0.02, b + 0.02)
  const toe = rig.offset(side + 'ToeBase')
  const height = rig.rest(side + 'ToeBase')[1]
  const ball = (x: number, z: number, yaw: number) =>
    add([s * x, height, z], rotate(ry(yaw), [toe[0], 0, toe[2]]))
  const yaw = lead ? 6 : -36
  return {
    ball: lerp(ball(0.142, s * 0.013, s * 9), ball(lead ? 0.187 : 0.194, lead ? 0.176 : -0.209, yaw), t),
    yaw: mix(s * 9, yaw, t),
    heel: (lead ? 0 : 7) * t + 9 * swing,
    lift: swing * (lead ? 0.055 : 0.072),
    pole: mix(s * 8, lead ? 8 : -32, t),
  }
}

export function direct(rig: Rig, score: Score): State {
  const g = score.guard ?? 1,
    t = score.cycle ?? 0
  const breath = wave(t) * 0.68 + wave(t * 2, -0.12) * 0.13
  const sway = 0.85 * wave(t, 0.047) + 0.24 * wave(2 * t, 0.19)
  const bounce = 0.72 * wave(3 * t, -0.07) + 0.28 * wave(2 * t, 0.091) + 0.19 * wave(4 * t)
  const step = score.transition
  const balance = step === undefined ? 0 : 0.108 * arc(step, 0, 0.53) - 0.121 * arc(step, 0.41, 1)
  const state: State = {
    guard: g,
    breath,
    blink: score.blink ?? 0,
    look: score.look ?? 0,
    facing: 0,
    pelvis: [
      mix(-0.009, 0.002, g) + balance + (0.023 + 0.013 * g) * sway,
      mix(0.974, 0.916, g) +
        0.004 * breath +
        0.016 * g * bounce -
        (step === undefined ? 0 : 0.035 * arc(step, 0.05, 0.95)),
      mix(-0.01, -0.038, g) + 0.01 * wave(t, -0.12) + balance * 0.44,
    ],
    hips: [mix(0, 3, g), mix(-2, -23, g) + 2.1 * wave(t), -1.1 + 1.2 * g - 0.88 * sway],
    chest: [
      mix(0, 10, g) + 1.25 * breath,
      mix(2, -27, g) + 2.2 * wave(t, -0.04),
      mix(1, 2.4, g) + 1.55 * sway - balance * 20,
    ],
    gaze: [
      mix(0.8, 9, g) + 0.8 * wave(t, 0.07),
      mix(3, -4, g) + 2.4 * wave(t, -0.06),
      -1 + 1.6 * g + 0.43 * sway,
    ],
    arms: pairs((side) => ({
      protract: mix(-3, side === 'Left' ? 13 : 12, g) + breath * 2,
      lift: mix(-2, 5, g) + breath * 1.25,
      guardOffset: [
        sign(side) * 0.007 * breath,
        0.012 * wave(t * 2, sign(side) * 0.09),
        0.009 * wave(t, sign(side) * 0.13),
      ],
      armGuard: g,
      fingerTension: 0,
      spread: 0,
      roll: 0,
    })),
    feet: pairs((side) => feet(rig, side, score)),
  }
  // The lead hand floats in front of the rear hand. Give the two sides
  // distinct phase, including during step-in and release.
  state.feet.Right.heel += g * (2.1 * wave(2 * t) + 0.75 * wave(3 * t))
  state.gaze[1] += (1 - g) * 5.4 * pulse(t, 0.08, 0.29, 0.47, 0.82) - g * 1.65 * wave(2 * t, 0.061)
  state.gaze[0] += (1 - g) * 1.6 * arc(t, 0.31, 0.71)
  state.hips[2] -= (1 - g) * 1.2 * sway
  for (const side of ['Left', 'Right'] as const) {
    const s = sign(side),
      a = state.arms[side]
    const lag = wave(t, 0.085 * s)
    a.armGuard += s * 0.079 * Math.sin(Math.PI * g)
    a.fingerTension = 0.035 * lag - 0.023 * wave(t * 2, s * 0.043)
    a.roll += 3.6 * lag + 1.8 * wave(t * 2, -s * 0.107)
    a.guardOffset = add(a.guardOffset, [
      s * 0.009 * lag,
      0.005 * wave(3 * t, 0.1 * s),
      s * 0.013 * wave(2 * t, -s * 0.19),
    ])
    a.protract += s * 1.94 * lag
    a.lift += s * 0.85 * wave(t * 2)
    a.spread = 0.056 * lag
    if (step !== undefined) {
      a.guardOffset[0] +=
        s * (0.044 * arc(step, 0.08, 0.88) + (s < 0 ? 0.026 : 0) * arc(step, 0.034, 0.482))
      a.guardOffset[1] += 0.026 * arc(step, 0.36, 0.94)
      a.protract += s * 4 * arc(step, 0.15, 0.86)
    }
  }
  if (score.turn) turnCue(state, score.turn)
  if (score.solo) soloCue(state, score.solo)
  for (const action of score.actions ?? []) {
    if (action.t < 0 || action.t > 1) continue
    if (kick(action.kind)) kickCue(state, action, rig)
    else punchCue(state, action)
  }
  return state
}

function punchCue(b: State, { side, kind, t, intensity = 1 }: Action) {
  const s = sign(side),
    rear = s < 0
  const hook = kind === 'Hook',
    upper = kind === 'Uppercut'
  const load = pulse(t, 0.015, 0.236, 0.236, 0.439) * intensity
  const drive = pulse(t, 0.16, 0.417, 0.428, 0.884) * intensity
  const rib = pulse(t, 0.202, 0.459, 0.469, 0.852) * intensity
  const shoulder = pulse(t, 0.228, 0.453, 0.453, 0.786) * intensity
  const reach = crest(
    t,
    hook ? 0.209 : upper ? 0.239 : 0.181,
    0.462,
    upper ? 0.782 : 0.779,
    hook ? 0.63 : 0.81,
  )
  const fan = pulse(t, 0.121, 0.337, 0.471, 0.69)
  const follow = arc(t, 0.48, 0.985) * intensity
  const yaw = rear ? (hook ? 69 : upper ? 45 : 53) : hook ? 33 : upper ? 12 : 16
  b.hips[1] += s * ((hook ? 20 : upper ? 12 : 7) * load - yaw * 0.79 * drive)
  b.chest[1] += s * ((hook ? 24 : upper ? 16 : 8) * load - yaw * rib)
  b.pelvis[0] +=
    s * ((hook ? 0.044 : 0.022) * load - (rear ? 0.065 : hook ? 0.052 : 0.008) * drive + 0.014 * follow)
  b.pelvis[1] +=
    (upper ? -0.082 : hook ? -0.046 : -0.022) * load + (upper ? 0.031 : 0.008) * drive - 0.016 * follow
  b.pelvis[2] += (rear ? 0.087 : 0.038) * drive - (rear ? 0.03 : 0.015) * load - 0.009 * follow
  b.hips[2] -= s * 3.3 * drive
  b.chest[0] += (upper ? 8 : 3.6) * load + (upper ? -6 : hook ? 1 : 4.6) * rib
  b.chest[2] += s * ((upper ? -9 : -3.8) * load + (upper ? 8 : hook ? 4.5 : 3.7) * rib)
  b.gaze[1] += s * (4 * load - 6 * rib)
  b.gaze[0] += 3.5 * load - 1.5 * shoulder
  b.gaze[2] += s * (1.7 * load - 2.8 * drive)
  const foot = b.feet[side]
  const pivot = pulse(t, 0.137, 0.423, 0.497, 0.936) * intensity
  const turn = rear ? (hook ? 43 : 34) : hook ? 36 : upper ? 14 : 6
  foot.heel +=
    (rear ? 28 : hook ? 20 : upper ? 14 : 5) * pulse(t, 0.065, 0.367, 0.563, 0.995) * intensity
  foot.yaw -= s * turn * pivot
  foot.pole -= s * (turn + 3) * drive
  b.feet[other(side)].pole -= s * (rear ? 6 : 4) * drive
  const a = b.arms[side],
    op = b.arms[other(side)]
  a.protract += (upper ? 12 : hook ? 19 : 23) * shoulder - 8 * load
  a.lift += (upper ? 7 : hook ? 12 : 15) * shoulder - (upper ? 12 : 3) * load
  const returnArc = arc(t, 0.444, 0.823)
  a.strike = { kind, reach, travel: shoulder, load, fan }
  a.returnArc = returnArc
  a.fingerTension += 0.034 * fan - 0.052 * follow
  a.roll += 9 * returnArc - 3.5 * follow
  a.guardOffset = add(a.guardOffset, [
    s * 0.025 * returnArc,
    -0.045 * returnArc + 0.017 * follow,
    -0.022 * follow,
  ])
  b.chest[1] += s * 3.7 * arc(t, 0.629, 0.983)
  b.gaze[2] += s * 1.15 * arc(t, 0.49, 0.918)
  op.protract += -5 * shoulder + 3 * load
  // The quiet hand follows part of the ribcage turn. A head-fixed
  // target forces the humerus to unwind as the shoulder crosses under it.
  op.carry = (rear ? 0.44 : 0.29) * pulse(t, 0.021, 0.221, 0.65, 0.949)
  op.guardOffset = add(op.guardOffset, [
    s * 0.008 * shoulder,
    0.025 * rib,
    -(rear ? 0.043 : 0.016) * rib,
  ])
  op.spread += 0.045 * rib
}
