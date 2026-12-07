import { LaneMovement } from './LaneMovement.ts'
import type { LaneDirection } from './LaneMovement.ts'
import type { Course } from './Course.ts'
import { LANE_ANGLES } from './Course.ts'
import type { ObstacleConfig, ObstaclePenalty } from './Obstacle.ts'

export interface RunConfig {
  readonly speed: number
  readonly initialSpeed?: number
  readonly driveAcceleration?: number
  readonly course: Course
  readonly startDistance?: number
  readonly laneMoveSeconds?: number
  readonly obstacles?: readonly ObstacleConfig[]
  readonly obstaclePenalty?: ObstaclePenalty
}

export type RunStatus = 'running' | 'paused' | 'finished'

export class Run {
  static readonly stepSeconds = 1 / 120
  private readonly normalSpeed: number
  private readonly driveAcceleration: number
  private speedValue: number
  private obstacleResistance = 0
  private recoveringFromContact = false
  private hitFlashSecondsValue = 0
  private resistanceSecondsValue = 0
  private readonly obstaclePenalty: ObstaclePenalty
  private readonly obstacles: { id: string; lane: number; from: number; to: number }[] = []
  private readonly hitIds = new Set<string>()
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
    this.speedValue = config.initialSpeed ?? 0
    if (!Number.isFinite(this.speedValue) || this.speedValue < 0 || this.speedValue > speed) {
      throw new Error('Initial speed must be finite and between zero and normal speed.')
    }
    this.driveAcceleration = config.driveAcceleration ?? 24
    if (!Number.isFinite(this.driveAcceleration) || this.driveAcceleration <= 0) {
      throw new Error('Drive acceleration must be finite and positive.')
    }
    this.course = course
    this.courseLength = course.length
    this.startDistance = config.startDistance ?? 0
    if (!Number.isFinite(this.startDistance)) throw new Error('Start distance must be finite.')
    this.lanes = new LaneMovement(config.laneMoveSeconds ?? 0.2)
    this.obstaclePenalty = { ...(config.obstaclePenalty ?? { resistance: 30, durationSeconds: 0.25 }) }
    if (!Number.isFinite(this.obstaclePenalty.resistance) || this.obstaclePenalty.resistance < 0
      || !Number.isFinite(this.obstaclePenalty.durationSeconds) || this.obstaclePenalty.durationSeconds <= 0) {
      throw new Error('Obstacle penalty must have non-negative resistance and positive duration.')
    }
    const ids = new Set<string>()
    for (const obstacle of config.obstacles ?? []) {
      if (!obstacle.id || ids.has(obstacle.id) || !Number.isFinite(obstacle.distance)
        || !Number.isInteger(obstacle.lane) || obstacle.lane < 0 || obstacle.lane >= LANE_ANGLES.length
        || !Number.isFinite(obstacle.length) || obstacle.length <= 0 || obstacle.length >= this.courseLength) {
        throw new Error('Obstacle must have a unique ID, finite distance, valid lane and length.')
      }
      ids.add(obstacle.id)
      const center = ((obstacle.distance - this.startDistance) % this.courseLength + this.courseLength) % this.courseLength
      // Include intervals crossing either the start/finish or the course-definition seam.
      for (const shift of [-this.courseLength, 0, this.courseLength]) {
        const from = center + shift - obstacle.length / 2
        const to = center + shift + obstacle.length / 2
        if (to >= 0 && from <= this.courseLength) this.obstacles.push({ id: obstacle.id, lane: obstacle.lane, from, to })
      }
    }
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
  get isSlowed(): boolean { return this.recoveringFromContact }
  get hitCount(): number { return this.hitIds.size }
  get hitFlashSecondsLeft(): number { return this.hitFlashSecondsValue }
  get resistanceSecondsLeft(): number { return this.resistanceSecondsValue }

  /** Additional deceleration; the caller controls when it starts and ends. */
  setObstacleResistance(resistance: number): void {
    if (!Number.isFinite(resistance) || resistance < 0) {
      throw new Error('Obstacle resistance must be finite and non-negative.')
    }
    this.obstacleResistance = resistance
    if (resistance > 0) this.recoveringFromContact = true
    this.resistanceSecondsValue = 0
  }

  get lane(): number { return this.lanes.lane }
  get targetLane(): number { return this.lanes.targetLane }
  get laneAngle(): number { return this.lanes.angle }

  moveLane(direction: LaneDirection): void {
    if (this.statusValue === 'running') this.lanes.move(direction)
  }

  /** Keep fractional active time for the next 120 Hz simulation step. */
  advance(delta: number): number {
    if (this.statusValue !== 'running' || delta <= 0) return 0
    if (!Number.isFinite(delta)) throw new Error('Run delta must be finite.')
    this.pendingTime += delta
    while (this.pendingTime + 1e-9 >= Run.stepSeconds && this.statusValue === 'running') {
      const before = this.elapsedValue
      this.advanceStep()
      if (this.distanceValue === this.courseLength) {
        const remaining = Math.max(0, this.pendingTime - (this.elapsedValue - before))
        this.pendingTime = 0
        return remaining
      }
      this.pendingTime = Math.max(0, this.pendingTime - Run.stepSeconds)
    }
    return 0
  }

  private advanceStep(): void {
    const location = this.course.locate(this.startDistance + this.distanceValue)
    const curvature = this.course.sections[location.sectionIndex].curvature
    const offset = this.course.config.pipeRadius * Math.sin(LANE_ANGLES[this.lanes.lane])
    const progressSpeed = this.speedValue / (1 - curvature * offset)
    const distanceLeft = Math.max(0, this.courseLength - this.distanceValue)
    const finishes = progressSpeed > 0 && progressSpeed * Run.stepSeconds >= distanceLeft
    const seconds = finishes ? distanceLeft / progressSpeed : Run.stepSeconds
    this.hitFlashSecondsValue = Math.max(0, this.hitFlashSecondsValue - seconds)
    if (this.hitFlashSecondsValue < 1e-9) this.hitFlashSecondsValue = 0

    // Explicit Euler: both distance and acceleration use the speed at the start of this step.
    const acceleration = this.driveAcceleration * (1 - (this.speedValue / this.normalSpeed) ** 2)
    const resistanceSeconds = this.resistanceSecondsValue > 0 ? Math.min(seconds, this.resistanceSecondsValue) : seconds
    this.speedValue = Math.max(0, Math.min(this.normalSpeed,
      this.speedValue + acceleration * seconds - this.obstacleResistance * resistanceSeconds))
    if (this.resistanceSecondsValue > 0) {
      this.resistanceSecondsValue = Math.max(0, this.resistanceSecondsValue - seconds)
      if (this.resistanceSecondsValue < 1e-12) {
        this.resistanceSecondsValue = 0
        this.obstacleResistance = 0
      }
    }
    if (this.obstacleResistance === 0 && this.speedValue >= this.normalSpeed * 0.99) {
      this.speedValue = this.normalSpeed
      this.recoveringFromContact = false
    }

    let sweptDistance = this.distanceValue
    this.lanes.advance(seconds, (lane, duration, includesEnd) => {
      const nextDistance = sweptDistance + progressSpeed * duration
      this.checkContacts(lane, sweptDistance, nextDistance, includesEnd)
      sweptDistance = nextDistance
    })
    this.elapsedValue += seconds
    this.distanceValue += progressSpeed * seconds
    // A hop ending exactly at its midpoint belongs to the destination lane.
    this.checkContacts(this.lanes.lane, this.distanceValue, this.distanceValue, true)
    if (finishes) {
      this.distanceValue = this.courseLength
      this.statusValue = 'finished'
    }
  }

  private checkContacts(lane: number, from: number, to: number, includesEnd: boolean): void {
    for (const obstacle of this.obstacles) {
      if (obstacle.lane !== lane || this.hitIds.has(obstacle.id)) continue
      const overlapFrom = Math.max(from, obstacle.from)
      const overlapTo = Math.min(to, obstacle.to)
      if (overlapFrom > overlapTo
        || (overlapFrom === overlapTo && overlapFrom === to && from < to && !includesEnd)) continue
      this.hitIds.add(obstacle.id)
      this.hitFlashSecondsValue = 0.5
      this.recoveringFromContact = true
      // Contacts found in this sweep affect speed from the following fixed step.
      this.obstacleResistance = this.obstaclePenalty.resistance
      this.resistanceSecondsValue = this.obstaclePenalty.durationSeconds
    }
  }

  pause(): void {
    if (this.statusValue === 'running') this.statusValue = 'paused'
  }

  resume(): void {
    if (this.statusValue === 'paused') this.statusValue = 'running'
  }
}
