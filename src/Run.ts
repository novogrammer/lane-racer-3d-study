import { LaneMovement } from './LaneMovement.ts'
import type { LaneDirection } from './LaneMovement.ts'

export interface RunConfig {
  readonly speed: number
  readonly courseLength: number
  readonly laneMoveSeconds?: number
}

export type RunStatus = 'running' | 'paused' | 'finished'

export class Run {
  private readonly speed: number
  private readonly courseLength: number
  private readonly lanes: LaneMovement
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
    this.lanes = new LaneMovement(config.laneMoveSeconds ?? 0.2)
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

  get lane(): number { return this.lanes.lane }
  get targetLane(): number { return this.lanes.targetLane }
  get laneAngle(): number { return this.lanes.angle }

  moveLane(direction: LaneDirection): void {
    if (this.statusValue === 'running') this.lanes.move(direction)
  }

  /** Clamp the final step to the finish line, preserving its exact crossing time. */
  advance(delta: number): void {
    if (this.statusValue !== 'running' || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Run delta must be finite.')
    const timeToFinish = Math.max(0, this.courseLength - this.distanceValue) / this.speed
    const step = Math.min(delta, timeToFinish)
    this.lanes.advance(step)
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
