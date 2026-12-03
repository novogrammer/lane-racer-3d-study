import { LaneMovement } from './LaneMovement.ts'
import type { LaneDirection } from './LaneMovement.ts'
import type { Course } from './Course.ts'
import { LANE_ANGLES } from './Course.ts'

export interface RunConfig {
  readonly speed: number
  readonly driveAcceleration?: number
  readonly course: Course
  readonly startDistance?: number
  readonly laneMoveSeconds?: number
}

export type RunStatus = 'running' | 'paused' | 'finished'

export class Run {
  static readonly stepSeconds = 1 / 120
  private readonly normalSpeed: number
  private readonly driveAcceleration: number
  private speedValue: number
  private obstacleResistance = 0
  private readonly courseLength: number
  private readonly course: Course
  private readonly startDistance: number
  private pendingTime = 0
  private readonly lanes: LaneMovement
  private distanceValue = 0
  private elapsedValue = 0
  private statusValue: RunStatus = 'running'

  constructor(config: RunConfig) {
    const { speed, course } = config
    if (!Number.isFinite(speed) || speed <= 0) throw new Error('Run speed must be finite and positive.')
    this.normalSpeed = speed
    this.speedValue = speed
    this.driveAcceleration = config.driveAcceleration ?? 24
    if (!Number.isFinite(this.driveAcceleration) || this.driveAcceleration <= 0) {
      throw new Error('Drive acceleration must be finite and positive.')
    }
    this.course = course
    this.courseLength = course.length
    this.startDistance = config.startDistance ?? 0
    if (!Number.isFinite(this.startDistance)) throw new Error('Start distance must be finite.')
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

  get speed(): number { return this.speedValue }

  /** Additional deceleration; the caller controls when it starts and ends. */
  setObstacleResistance(resistance: number): void {
    if (!Number.isFinite(resistance) || resistance < 0) {
      throw new Error('Obstacle resistance must be finite and non-negative.')
    }
    this.obstacleResistance = resistance
  }

  get lane(): number { return this.lanes.lane }
  get targetLane(): number { return this.lanes.targetLane }
  get laneAngle(): number { return this.lanes.angle }

  moveLane(direction: LaneDirection): void {
    if (this.statusValue === 'running') this.lanes.move(direction)
  }

  /** Keep fractional active time for the next 120 Hz simulation step. */
  advance(delta: number): void {
    if (this.statusValue !== 'running' || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Run delta must be finite.')
    this.pendingTime += delta
    while (this.pendingTime + 1e-12 >= Run.stepSeconds && this.statusValue === 'running') {
      this.advanceStep()
      this.pendingTime = Math.max(0, this.pendingTime - Run.stepSeconds)
    }
    if (this.distanceValue === this.courseLength) this.pendingTime = 0
  }

  private advanceStep(): void {
    const location = this.course.locate(this.startDistance + this.distanceValue)
    const curvature = this.course.sections[location.sectionIndex].curvature
    const offset = this.course.config.pipeRadius * Math.sin(LANE_ANGLES[this.lanes.lane])
    const progressSpeed = this.speedValue / (1 - curvature * offset)
    const distanceLeft = Math.max(0, this.courseLength - this.distanceValue)
    const finishes = progressSpeed > 0 && progressSpeed * Run.stepSeconds >= distanceLeft
    const seconds = finishes ? distanceLeft / progressSpeed : Run.stepSeconds

    // Explicit Euler: both distance and acceleration use the speed at the start of this step.
    const acceleration = this.driveAcceleration * (1 - (this.speedValue / this.normalSpeed) ** 2)
      - this.obstacleResistance
    this.speedValue = Math.max(0, Math.min(this.normalSpeed, this.speedValue + acceleration * seconds))
    this.lanes.advance(seconds)
    this.elapsedValue += seconds
    this.distanceValue += progressSpeed * seconds
    if (finishes) {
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
