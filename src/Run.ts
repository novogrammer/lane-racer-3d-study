import { Player } from './Player.ts'
import type { PlayerConfig } from './Player.ts'
import type { LaneDirection } from './LaneMovement.ts'
import type { Course } from './Course.ts'
import { LANE_ANGLES } from './Course.ts'
import type { ObstacleConfig } from './Obstacle.ts'
import type { BoostGateConfig } from './BoostGate.ts'

export interface RunConfig extends PlayerConfig {
  readonly course: Course
  readonly startDistance?: number
  readonly finishStopSeconds?: number
  readonly obstacles?: readonly ObstacleConfig[]
  readonly boostGates?: readonly BoostGateConfig[]
}

interface LaneInterval {
  id: string
  lane: number
  from: number
  to: number
}

export type RunPhase = 'racing' | 'finishing'

export class Run {
  static readonly stepSeconds = 1 / 120
  readonly player: Player
  private readonly obstacles: readonly LaneInterval[]
  private readonly boostGates: readonly LaneInterval[]
  private readonly hitIds = new Set<string>()
  private readonly boostedIds = new Set<string>()
  private readonly courseLength: number
  private readonly course: Course
  private readonly startDistance: number
  private pendingTime = 0
  private distanceValue = 0
  private elapsedValue = 0
  private phaseValue: RunPhase = 'racing'
  private paused = false
  private readonly finishDeceleration: number

  constructor(config: RunConfig) {
    const { course } = config
    this.player = new Player(config)
    const finishStopSeconds = config.finishStopSeconds ?? 2
    if (!Number.isFinite(finishStopSeconds) || finishStopSeconds <= 0) throw new Error('Finish stop time must be finite and positive.')
    this.finishDeceleration = config.speed / finishStopSeconds
    this.course = course
    this.courseLength = course.length
    this.startDistance = config.startDistance ?? 0
    if (!Number.isFinite(this.startDistance)) throw new Error('Start distance must be finite.')
    this.obstacles = this.createIntervals(config.obstacles ?? [], 'Obstacle')
    this.boostGates = this.createIntervals(config.boostGates ?? [], 'Boost gate')
  }

  private createIntervals(configs: readonly (ObstacleConfig | BoostGateConfig)[], label: string): LaneInterval[] {
    const intervals: LaneInterval[] = []
    const ids = new Set<string>()
    for (const obstacle of configs) {
      if (!obstacle.id || ids.has(obstacle.id) || !Number.isFinite(obstacle.distance)
        || !Number.isInteger(obstacle.lane) || obstacle.lane < 0 || obstacle.lane >= LANE_ANGLES.length
        || !Number.isFinite(obstacle.length) || obstacle.length <= 0 || obstacle.length >= this.courseLength) {
        throw new Error(`${label} must have a unique ID, finite distance, valid lane and length.`)
      }
      ids.add(obstacle.id)
      const center = ((obstacle.distance - this.startDistance) % this.courseLength + this.courseLength) % this.courseLength
      // Include intervals crossing either the start/finish or the course-definition seam.
      for (const shift of [-this.courseLength, 0, this.courseLength]) {
        const from = center + shift - obstacle.length / 2
        const to = center + shift + obstacle.length / 2
        if (to >= 0 && from <= this.courseLength) intervals.push({ id: obstacle.id, lane: obstacle.lane, from, to })
      }
    }
    return intervals
  }

  get distance(): number {
    return Math.min(this.distanceValue, this.courseLength)
  }

  get viewDistance(): number { return this.distanceValue }
  get phase(): RunPhase { return this.phaseValue }
  get isPaused(): boolean { return this.paused }

  get elapsed(): number {
    return this.elapsedValue
  }

  get speed(): number { return this.player.speed }
  get hitCount(): number { return this.hitIds.size }
  get boostCount(): number { return this.boostedIds.size }
  get hitFlashSecondsLeft(): number { return this.player.hitFlashSecondsLeft }
  get resistanceSecondsLeft(): number { return this.player.resistanceSecondsLeft }

  setObstacleResistance(resistance: number): void { this.player.setObstacleResistance(resistance) }

  get lane(): number { return this.player.lane }
  get targetLane(): number { return this.player.targetLane }
  get laneAngle(): number { return this.player.laneAngle }

  moveLane(direction: LaneDirection): void {
    if (!this.paused && this.phaseValue === 'racing') this.player.moveLane(direction)
  }

  /** One clock for both racing and post-goal updates. */
  advance(delta: number): void {
    if (this.paused || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Run delta must be finite.')
    this.pendingTime += delta
    while (this.pendingTime + 1e-9 >= Run.stepSeconds) {
      this.advanceStep()
      this.pendingTime = Math.max(0, this.pendingTime - Run.stepSeconds)
    }
  }

  private advanceStep(): void {
    if (this.phaseValue === 'racing') {
      const consumed = this.advanceRacing(Run.stepSeconds)
      if (consumed < Run.stepSeconds) this.advanceFinishing(Run.stepSeconds - consumed)
    } else {
      this.advanceFinishing(Run.stepSeconds)
    }
  }

  private progressSpeed(): number {
    const location = this.course.locate(this.startDistance + this.distanceValue)
    const curvature = this.course.sections[location.sectionIndex].curvature
    const offset = this.course.config.pipeRadius * Math.sin(LANE_ANGLES[this.player.lane])
    return this.player.speed / (1 - curvature * offset)
  }

  private advanceRacing(stepSeconds: number): number {
    const progressSpeed = this.progressSpeed()
    const distanceLeft = Math.max(0, this.courseLength - this.distanceValue)
    const finishes = progressSpeed > 0 && progressSpeed * stepSeconds >= distanceLeft
    const seconds = finishes ? distanceLeft / progressSpeed : stepSeconds
    // Progress uses speed at the start of this step (explicit Euler).
    let sweptDistance = this.distanceValue
    this.player.advanceDriving(seconds, (lane, duration, includesEnd) => {
      const nextDistance = sweptDistance + progressSpeed * duration
      this.checkTriggers(lane, sweptDistance, nextDistance, includesEnd)
      sweptDistance = nextDistance
    })
    this.elapsedValue += seconds
    this.distanceValue += progressSpeed * seconds
    // A hop ending exactly at its midpoint belongs to the destination lane.
    this.checkTriggers(this.player.lane, this.distanceValue, this.distanceValue, true)
    if (finishes) {
      this.distanceValue = this.courseLength
      this.phaseValue = 'finishing'
    }
    return seconds
  }

  private advanceFinishing(seconds: number): void {
    if (this.player.speed > 0) {
      const movingSeconds = Math.min(seconds, this.player.speed / this.finishDeceleration)
      this.distanceValue += this.progressSpeed() * movingSeconds
    }
    this.player.advanceAfterFinish(seconds, this.finishDeceleration)
  }

  private overlaps(interval: LaneInterval, lane: number, from: number, to: number, includesEnd: boolean): boolean {
    if (interval.lane !== lane) return false
    const overlapFrom = Math.max(from, interval.from)
    const overlapTo = Math.min(to, interval.to)
    return overlapFrom <= overlapTo
      && !(overlapFrom === overlapTo && overlapFrom === to && from < to && !includesEnd)
  }

  private checkTriggers(lane: number, from: number, to: number, includesEnd: boolean): void {
    for (const obstacle of this.obstacles) {
      if (this.hitIds.has(obstacle.id) || !this.overlaps(obstacle, lane, from, to, includesEnd)) continue
      this.hitIds.add(obstacle.id)
      // Contacts found in this sweep affect speed from the following fixed step.
      this.player.hit()
    }
    for (const gate of this.boostGates) {
      if (this.boostedIds.has(gate.id) || !this.overlaps(gate, lane, from, to, includesEnd)) continue
      this.boostedIds.add(gate.id)
      this.player.boost()
    }
  }

  pause(): void {
    if (this.phaseValue === 'racing') this.paused = true
  }

  resume(): void {
    this.paused = false
  }
}
