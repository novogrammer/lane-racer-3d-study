export interface RunConfig {
  readonly speed: number
  readonly courseLength: number
}

export type RunStatus = 'running' | 'paused' | 'finished'

export class Run {
  private readonly speed: number
  private readonly courseLength: number
  private distanceValue = 0
  private elapsedValue = 0
  private statusValue: RunStatus = 'running'

  constructor(config: RunConfig) {
    const { speed, courseLength } = config
    if (![speed, courseLength].every(Number.isFinite) || speed <= 0 || courseLength <= 0) {
      throw new Error('Run speed and course length must be finite and positive.')
    }
    this.speed = speed
    this.courseLength = courseLength
  }

  get distance(): number {
    return this.distanceValue
  }

  get elapsed(): number {
    return this.elapsedValue
  }

  get status(): RunStatus {
    return this.statusValue
  }

  /** Clamp the final step to the finish line, preserving its exact crossing time. */
  advance(delta: number): void {
    if (this.statusValue !== 'running' || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Run delta must be finite.')
    const timeToFinish = Math.max(0, this.courseLength - this.distanceValue) / this.speed
    const step = Math.min(delta, timeToFinish)
    this.elapsedValue += step
    this.distanceValue += step * this.speed
    if (delta >= timeToFinish) {
      this.distanceValue = this.courseLength
      this.statusValue = 'finished'
    }
  }

  pause(): void {
    if (this.statusValue === 'running') this.statusValue = 'paused'
  }

  resume(): void {
    if (this.statusValue === 'paused') this.statusValue = 'running'
  }
}
