import type { State } from './director'
import { pulse, wave } from './curves'

/** Short lid closures are scheduled in quieter parts of the score.
 * They use the same 60 Hz clock even in the longer continuous routine. */
const closures: Record<string, number[]> = {
  idle: [45, 210],
  ready: [103],
  enter: [20],
  exit: [85],
  'turn-left-cross': [177],
  'turn-right-kick': [66, 222],
  'rising-turn': [80],
  'shadow-flow': [31, 228, 493],
}
export function expression(states: State[], id: string) {
  for (const [frame, s] of states.entries()) {
    const t = frame / (states.length - 1)
    const closed = (closures[id] ?? []).reduce(
      (max, i) => Math.max(max, pulse(frame, i - 6, i, i + 1, i + 10)),
      0,
    )
    // Shift fixation ahead of the slower head turn when standing at rest.
    if (id === 'idle') {
      s.look += 5.2 * pulse(t, 0.102, 0.132, 0.359, 0.39) - 2.7 * pulse(t, 0.631, 0.65, 0.735, 0.762)
      s.look += 0.58 * wave(3 * t, 0.085)
    } else if (id === 'ready' || id === 'shadow-flow') {
      const cycles = id === 'ready' ? 1 : 4
      s.look += 0.92 * wave(t * cycles * 2, 0.07) + 0.41 * wave(t * cycles * 3, 0.16)
    }
    s.blink = Math.max(s.blink, closed)
  }
}
