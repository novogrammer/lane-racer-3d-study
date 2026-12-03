export interface RunState {
  distance: number
  elapsed: number
  status: 'running' | 'paused' | 'finished'
}

export function createRun(): RunState {
  return { distance: 0, elapsed: 0, status: 'running' }
}

/** Clamp the final step to the finish line, preserving its exact crossing time. */
export function advanceRun(state: RunState, delta: number, speed: number, courseLength: number): void {
  if (state.status !== 'running' || delta <= 0) return
  if (![delta, speed, courseLength].every(Number.isFinite) || speed <= 0 || courseLength <= 0) {
    throw new Error('Invalid run update.')
  }
  const timeToFinish = Math.max(0, courseLength - state.distance) / speed
  const step = Math.min(delta, timeToFinish)
  state.elapsed += step
  state.distance += step * speed
  if (delta >= timeToFinish) {
    state.distance = courseLength
    state.status = 'finished'
  }
}
