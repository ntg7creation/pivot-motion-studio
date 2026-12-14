import { dotQ, scaleQ } from '../core/math'
import { Rig, sides, type Clip, type Side } from '../core/rig'
import { ramp } from './curves'
import { kickPeak } from './kicks'
import { direct, kick, strikes, type Score, type Strike } from './director'
import { followThrough } from './follow'
import { expression } from './expression'
import { place } from './pose'
import { trajectory } from './trajectory'
import { solos } from './solo'

export interface Routine {
  id: string
  name: string
  category: string
  intervals: number
  heading?: number
  events: [number, string][]
  focus: string
  highlight: number
  loop?: boolean
  score: (u: number) => Score
  source?: Routine
}
const fps = 60
const numberOfIntervals: Record<Strike, number> = {
  Straight: 60,
  Hook: 70,
  Uppercut: 74,
  'Front kick': 96,
  'Side kick': 121,
  Roundhouse: 110,
}
const peak = (k: Strike) => (kick(k) ? kickPeak(k) : 0.462)
/** Extra preparation and settling time for the COM without time-scaling
 * the action. Integrate smoothstep velocity at either end. In the middle
 * dt/d(frame) is the original rate. Events lie in this linear interval. */
function settle(source: Routine, pad: number): Routine {
  const n = source.intervals,
    intervals = n + 2 * pad
  const score = (u: number) => {
    const i = u * intervals,
      t = Math.min(i, intervals - i)
    if (t >= 2 * pad) return source.score((i - pad) / n)
    const x = t / (2 * pad)
    const fraction = (2 * pad * (x ** 3 - 0.5 * x ** 4)) / n
    return source.score(i === t ? fraction : 1 - fraction)
  }
  const at = (t: number) => (pad + t * n) / intervals
  const events = source.events.map(([t, label]): [number, string] => [at(t), label])
  return { ...source, intervals, events, highlight: at(source.highlight), score }
}
function single(kind: Strike, side: Side, heading = 0): Routine {
  const isKick = kick(kind),
    t = peak(kind)
  const suffix = heading === 0 ? '' : ' · ' + (heading > 0 ? '+' : '') + heading + '°'
  // The larger displacement from the rear side needs extra transfer time
  // on both sides of the action. Its extension plays at the original rate.
  const pad = kind === 'Side kick' ? (side === 'Right' ? 10 : 6) : isKick ? 7 : 3
  return settle(
    {
      id:
        (kind + '-' + side).toLowerCase().replace(' ', '-') +
        (heading === 0 ? '' : heading < 0 ? '-m' + -heading : '-p' + heading),
      name: side + ' ' + kind.toLowerCase() + suffix,
      category: heading ? 'Directions' : isKick ? 'Kicks' : 'Punches',
      intervals: numberOfIntervals[kind] + (side === 'Right' ? 6 : 0),
      heading,
      events: [
        [0.18, 'Load'],
        [isKick ? 0.362 : 0.294, isKick ? 'Chamber' : 'Drive'],
        [t, 'Extension'],
        [isKick ? 0.707 : 0.667, 'Return'],
      ],
      focus: side + (isKick ? 'Foot' : 'Hand'),
      highlight: t,
      loop: true,
      score: (u) => ({ actions: [{ side, kind, t: u }] }),
    },
    pad,
  )
}
function recovery(kind: Strike, side: Side): Routine {
  const source = single(kind, side)
  const from = Math.round(source.highlight * source.intervals) / source.intervals
  return {
    ...source,
    source,
    category: 'Recoveries',
    name: source.name + ' recovery',
    id: 'recover-' + source.id,
    intervals: Math.round((1 - from) * source.intervals),
    highlight: 0.27,
    loop: false,
    events: [
      [0.42, kick(kind) ? 'Chamber' : 'Retract'],
      [0.84, 'Reset'],
    ],
    score: (u) => source.score(from + (1 - from) * u),
  }
}

type Beat = [start: number, end: number, kind: Strike, side: Side, intensity?: number]
function combination(id: string, name: string, beats: Beat[]): Routine {
  const intervals = beats[beats.length - 1][1]
  const events = beats.map(([a, b, k, s]): [number, string] => [
    (a + (b - a) * peak(k)) / intervals,
    s + ' ' + k.toLowerCase(),
  ])
  return {
    id,
    name,
    intervals,
    category: 'Combinations',
    events,
    highlight: events[events.length - 1][0],
    loop: true,
    focus: beats.at(-1)![3] + (kick(beats.at(-1)![2]) ? 'Foot' : 'Hand'),
    score: (u) => ({
      actions: beats.map(([a, b, kind, side, intensity]) => ({
        kind,
        side,
        t: (u * intervals - a) / (b - a),
        intensity,
      })),
    }),
  }
}

/** One uninterrupted take. Accents overlap before the previous release,
 * and the background weight/breathing cycle runs across the whole score.
 * The balance solve spans the steps and a single three-action phrase. */
function shadowFlow(): Routine {
  const beats: Beat[] = [
    [92, 173, 'Uppercut', 'Right'],
    [135, 211, 'Hook', 'Left', 0.91],
    [185, 305, 'Roundhouse', 'Right'],
  ]
  const end = beats.at(-1)![1]
  const intervals = end + 101
  const events = beats.map(([a, b, k, s]): [number, string] => [
    (a + (b - a) * peak(k)) / intervals,
    s[0] + ' ' + k.toLowerCase(),
  ])
  return {
    id: 'shadow-flow',
    name: 'Shadowboxing flow',
    category: 'Combinations',
    intervals,
    events,
    focus: 'RightFoot',
    highlight: events.at(-1)![0],
    loop: true,
    score: (u) => {
      const i = u * intervals
      const entering = i / 94,
        exiting = (i - end) / 101
      return {
        guard: ramp(entering, 0.09, 0.876) - ramp(exiting, 0.165, 0.939),
        transition: i < 94 ? entering : i > end ? 1 - exiting : undefined,
        cycle: 2 * u,
        actions: beats.map(([a, b, kind, side, intensity]) => ({
          kind,
          side,
          t: (i - a) / (b - a),
          intensity,
        })),
      }
    },
  }
}
function turnAndReturn(left: boolean): Routine {
  const degrees = left ? 35 : -45
  const kind = left ? 'Straight' : 'Front kick',
    side = left ? 'Right' : 'Left'
  const actionFrames = left ? 68 : 98
  const inFrames = 86,
    outFrames = 93
  const intervals = inFrames + actionFrames + outFrames
  const highlight = (inFrames + peak(kind) * actionFrames) / intervals
  return settle(
    {
      id: left ? 'turn-left-cross' : 'turn-right-kick',
      name: left ? 'Step left · Right straight' : 'Step right · Left front kick',
      category: 'Footwork',
      intervals,
      highlight,
      loop: true,
      focus: left ? 'RightHand' : 'LeftFoot',
      events: [
        [0.122, 'First step'],
        [0.26, 'Turn'],
        [highlight, left ? 'Straight' : 'Kick'],
        [0.794, 'Return'],
      ],
      score: (u) => {
        const i = u * intervals,
          t = (i - inFrames) / actionFrames
        const returning = t >= 1
        const phase = returning ? (intervals - i) / outFrames : Math.min(1, i / inFrames)
        return { cycle: 2 * u, turn: { degrees, phase, returning }, actions: [{ side, kind, t }] }
      },
    },
    6,
  )
}

export const library: Routine[] = [
  {
    id: 'idle',
    name: 'Standing idle',
    category: 'Stances',
    intervals: 258,
    events: [
      [0.25, 'Inhale'],
      [0.74, 'Exhale'],
    ],
    focus: 'Chest',
    highlight: 0.27,
    loop: true,
    score: (u) => ({ guard: 0, cycle: u }),
  },
  {
    id: 'ready',
    name: 'Athletic guard',
    category: 'Stances',
    intervals: 142,
    events: [
      [0.18, 'Shift'],
      [0.67, 'Shift'],
    ],
    focus: 'Hips',
    highlight: 0.24,
    loop: true,
    score: (u) => ({ cycle: u }),
  },
  ...strikes.flatMap((kind) => sides.map((side) => single(kind, side))),
  ...solos().map((r) => settle(r, r.intervals >= 80 ? 7 : 3)),
  turnAndReturn(true),
  turnAndReturn(false),
  settle(shadowFlow(), 6),
  settle(
    combination('one-two-hook', 'Jab · Cross · Hook', [
      [0, 57, 'Straight', 'Left', 0.91],
      [24, 84, 'Straight', 'Right', 0.94],
      [56, 126, 'Hook', 'Left'],
    ]),
    3,
  ),
  settle(
    combination('rising-turn', 'Uppercut · Hook · Roundhouse', [
      [0, 72, 'Uppercut', 'Right'],
      [34, 107, 'Hook', 'Left', 0.88],
      [80, 196, 'Roundhouse', 'Right'],
    ]),
    6,
  ),
  single('Straight', 'Right', 35),
  single('Hook', 'Left', -45),
  single('Front kick', 'Left', 45),
  single('Roundhouse', 'Right', -35),
  settle(
    {
      id: 'enter',
      name: 'Idle to guard',
      category: 'Transitions',
      intervals: 94,
      events: [
        [0.29, 'Rear step'],
        [0.68, 'Lead step'],
      ],
      focus: 'LeftFoot',
      highlight: 0.53,
      score: (u) => ({ guard: ramp(u, 0.09, 0.876), transition: u }),
    },
    6,
  ),
  settle(
    {
      id: 'exit',
      name: 'Guard to idle',
      category: 'Transitions',
      intervals: 101,
      events: [
        [0.29, 'Lead step'],
        [0.68, 'Rear step'],
      ],
      focus: 'RightFoot',
      highlight: 0.63,
      score: (u) => ({ guard: 1 - ramp(u, 0.165, 0.939), transition: 1 - u }),
    },
    6,
  ),
  ...strikes.flatMap((kind) => sides.map((side) => recovery(kind, side))),
]
export function generate(rig: Rig, routine: Routine): Clip {
  const { intervals: n, id, name, category, focus, loop = false, heading = 0 } = routine
  const frames: Clip['frames'] = []
  // Recoveries inherit the stateful follower's entire preparation so the
  // splice has the same position and velocity as the full performance.
  const take = routine.source ?? routine
  const scores = Array.from({ length: take.intervals + 1 }, (_, i) => take.score(i / take.intervals))
  const states = scores.map((s) => direct(rig, s))
  if (take.category !== 'Stances') followThrough(states)
  expression(states, take.id)
  const bodies = trajectory(rig, states, scores, take.category !== 'Stances')
  for (let i = 0; i <= n; i++) {
    const k = i + take.intervals - n
    const frame = place(rig, states[k], bodies[k], heading)
    if (i > 0)
      frame.rotations.forEach((q, k) => {
        if (dotQ(q, frames[i - 1].rotations[k]) < 0) frame.rotations[k] = scaleQ(q, -1)
      })
    frames.push(frame)
  }
  return {
    id,
    name,
    category,
    heading,
    focus,
    loop,
    fps,
    duration: n / fps,
    frameCount: n + 1,
    highlight: Math.round(routine.highlight * n),
    markers: routine.events.map(([t, label]) => ({ frame: Math.round(t * n), label })),
    skeleton: rig.skeleton,
    frames,
  }
}
