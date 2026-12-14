import type { Rig } from '../core/rig'
import { add, along, product, rotate, ry, type V } from '../core/math'
import type { Score, State } from './director'
import { balance, contactsOf, refitLegs, solve } from './pose'
import { Profile } from '../solver/banded'
import { instant, residual, gravity } from '../solver/pressure'

const fps = 60
const allAxes = [0, 1, 2] as const,
  horizontal = [0, 2] as const

/** Whole-take pelvis refinement. Fit a smooth COM path, then solve a
 * constrained least-squares problem for the horizontal coordinates.
 * Each iteration transfers COM corrections to the pelvis and re-anchors
 * the feet. No renderer, per-take recording or motion templates are used. */
export function trajectory(rig: Rig, states: State[], scores: Score[], refine = true) {
  const n = states.length
  const bodies = states.map((s, i) => balance(rig, s, scores[i]))
  if (!refine) return bodies
  // Finite differences must use one inertial frame even across a turn.
  const toWorld = states.map((s) => ry(s.facing))
  const toLocal = states.map((s) => ry(-s.facing))
  const tracks = () =>
    bodies.map((b, i) => {
      const s = states[i],
        a = toWorld[i]
      const p = s.facing ? b.positions.map((v) => rotate(a, v)) : b.positions
      const q = s.facing ? b.world.map((q) => product(a, q)) : b.world
      return instant(rig, { p, q }, contactsOf(s))
    })
  let track = tracks()
  let reference = track.map((t) => t.center)
  const dual: V[] = states.map(() => [0, 0, 0])

  function pass(constrained: boolean) {
    const axes = constrained ? horizontal : allAxes
    const profiles = allAxes.map(() => new Profile(n))
    for (let i = 0; i < n; i++) {
      const f = track[i],
        c = f.center
      for (const k of axes) {
        const system = profiles[k]
        system.pin(i, reference[i][k] - c[k])
        const edge = Math.min(i, n - 1 - i)
        // Preserve splice positions and incoming/outgoing velocities.
        if (edge < 2) system.pin(i, 0, constrained ? 1e11 : 1e9)
        if (edge < 1) continue
        const second = (j: number) =>
          track[j - 1].center[k] - 2 * track[j].center[k] + track[j + 1].center[k]
        // The unknown is a displacement. Cancel the current second and
        // third differences, with softer smoothing for vertical dynamics.
        if (i + 2 < n) system.jerk(i, second(i) - second(i + 1), k === 1 ? 6000 : 75000)
        system.row(i, 1, -2, 1, -second(i), k === 1 ? 4 ** 4 : 3.7 ** 4)
      }
      if (i > 0 && i < n - 1) {
        const { error, weight } = residual(track, i, fps, constrained ? dual[i] : undefined)
        const inertia = (c[1] * fps ** 2) / gravity
        // Augmented Lagrangian. Project the shifted wrench onto the
        // instantaneous contact polygon. Accumulate the remaining error
        // so unsupported moments are not accepted as a persistent bias.
        if (constrained) dual[i] = add(dual[i], error)
        const rhs = add(error, dual[i])
        const penalty = constrained ? 0.9 : f.single ? 0.56 : 0.46
        // Linearized translated-particle moment at fixed vertical force.
        for (const k of horizontal)
          profiles[k].row(i, -inertia, weight + 2 * inertia, -inertia, -rhs[k], penalty)
      }
    }
    const delta = profiles.map((p, k) => (constrained && k === 1 ? new Float64Array(n) : p.solve()))
    for (let i = 2; i < n - 2; i++) {
      const state = states[i]
      const change = rotate(toLocal[i], [delta[0][i], delta[1][i], delta[2][i]])
      state.pelvis = along(state.pelvis, change, constrained ? 0.86 : 0.87)
      refitLegs(bodies[i], state)
    }
    track = tracks()
  }
  // Establish vertical loading before the horizontal pressure solve.
  for (let i = 0; i < 9; i++) pass(false)
  reference = track.map((t) => t.center)
  for (let i = 0; i < 26; i++) pass(true)
  return states.map((s) => solve(rig, s))
}
