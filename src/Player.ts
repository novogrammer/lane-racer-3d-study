import { LaneMovement } from './LaneMovement.ts'
import type { LaneDirection, LaneTransition } from './LaneMovement.ts'
import type { ObstaclePenalty } from './Obstacle.ts'

export interface PlayerConfig {
  readonly speed: number
  readonly initialSpeed?: number
  readonly driveAcceleration?: number
  readonly laneMoveSeconds?: number
  readonly obstaclePenalty?: ObstaclePenalty
  readonly boostSpeedMultiplier?: number
  readonly boostDurationSeconds?: number
}

/** Player state survives the transition from racing to finish motion. */
export class Player {
  private readonly normalSpeed: number
  private readonly driveAcceleration: number
  private readonly obstaclePenalty: ObstaclePenalty
  private readonly boostDriveMultiplier: number
  private readonly boostDurationSeconds: number
  private readonly lanes: LaneMovement
  private speedValue: number
  private obstacleResistance = 0
  private resistanceSecondsValue = 0
  private hitFlashSecondsValue = 0
  private boostSecondsValue = 0

  constructor(config: PlayerConfig) {
    const { speed } = config
    if (!Number.isFinite(speed) || speed <= 0) throw new Error('Player speed must be finite and positive.')
    this.normalSpeed = speed
    this.speedValue = config.initialSpeed ?? 0
    if (!Number.isFinite(this.speedValue) || this.speedValue < 0) {
      throw new Error('Initial speed must be finite and non-negative.')
    }
    this.driveAcceleration = config.driveAcceleration ?? 24
    if (!Number.isFinite(this.driveAcceleration) || this.driveAcceleration <= 0) {
      throw new Error('Drive acceleration must be finite and positive.')
    }
    this.lanes = new LaneMovement(config.laneMoveSeconds ?? 0.2)
    const boostSpeedMultiplier = config.boostSpeedMultiplier ?? 2
    if (!Number.isFinite(boostSpeedMultiplier) || boostSpeedMultiplier <= 1) {
      throw new Error('Boost speed multiplier must be finite and greater than one.')
    }
    this.boostDriveMultiplier = boostSpeedMultiplier ** 2
    this.boostDurationSeconds = config.boostDurationSeconds ?? 1
    if (!Number.isFinite(this.boostDurationSeconds) || this.boostDurationSeconds <= 0) {
      throw new Error('Boost duration must be finite and positive.')
    }
    this.obstaclePenalty = { ...(config.obstaclePenalty ?? { resistance: 30, durationSeconds: 0.25 }) }
    if (!Number.isFinite(this.obstaclePenalty.resistance) || this.obstaclePenalty.resistance < 0
      || !Number.isFinite(this.obstaclePenalty.durationSeconds) || this.obstaclePenalty.durationSeconds <= 0) {
      throw new Error('Obstacle penalty must have non-negative resistance and positive duration.')
    }
  }

  get speed(): number { return this.speedValue }
  get lane(): number { return this.lanes.lane }
  get targetLane(): number { return this.lanes.targetLane }
  get laneAngle(): number { return this.lanes.angle }
  get laneTransition(): LaneTransition | undefined { return this.lanes.transition }
  get hitFlashSecondsLeft(): number { return this.hitFlashSecondsValue }
  get isHitFlashing(): boolean { return this.hitFlashSecondsValue > 0 }
  get resistanceSecondsLeft(): number { return this.resistanceSecondsValue }
  get boostSecondsLeft(): number { return this.boostSecondsValue }

  moveLane(direction: LaneDirection): void { this.lanes.move(direction) }

  boost(): void { this.boostSecondsValue = this.boostDurationSeconds }

  /** Called only for a newly detected contact; Run owns contact deduplication. */
  hit(): void {
    this.hitFlashSecondsValue = 0.5
    this.obstacleResistance = this.obstaclePenalty.resistance
    this.resistanceSecondsValue = this.obstaclePenalty.durationSeconds
  }

  /** Additional deceleration; the caller controls when it starts and ends. */
  setObstacleResistance(resistance: number): void {
    if (!Number.isFinite(resistance) || resistance < 0) throw new Error('Obstacle resistance must be finite and non-negative.')
    this.obstacleResistance = resistance
    this.resistanceSecondsValue = 0
  }

  advanceDriving(seconds: number, visit?: (lane: number, seconds: number, includesEnd: boolean) => void): void {
    this.advanceFlash(seconds)
    const acceleration = this.driveAcceleration * (1 - (this.speedValue / this.normalSpeed) ** 2)
    const boostSeconds = Math.min(seconds, this.boostSecondsValue)
    const boostAcceleration = this.driveAcceleration * (this.boostDriveMultiplier - 1)
    const resistanceSeconds = this.resistanceSecondsValue > 0 ? Math.min(seconds, this.resistanceSecondsValue) : seconds
    this.speedValue = Math.max(0,
      this.speedValue + acceleration * seconds + boostAcceleration * boostSeconds
      - this.obstacleResistance * resistanceSeconds)
    this.advanceBoost(seconds)
    if (this.resistanceSecondsValue > 0) {
      this.resistanceSecondsValue = Math.max(0, this.resistanceSecondsValue - seconds)
      if (this.resistanceSecondsValue < 1e-12) {
        this.resistanceSecondsValue = 0
        this.obstacleResistance = 0
      }
    }
    this.lanes.advance(seconds, visit)
  }

  advanceAfterFinish(seconds: number, deceleration: number): void {
    this.advanceFlash(seconds)
    this.advanceBoost(seconds)
    this.speedValue = Math.max(0, this.speedValue - deceleration * seconds)
    if (this.speedValue < 1e-12) this.speedValue = 0
  }

  private advanceBoost(seconds: number): void {
    this.boostSecondsValue = Math.max(0, this.boostSecondsValue - seconds)
    if (this.boostSecondsValue < 1e-9) this.boostSecondsValue = 0
  }

  private advanceFlash(seconds: number): void {
    this.hitFlashSecondsValue = Math.max(0, this.hitFlashSecondsValue - seconds)
    if (this.hitFlashSecondsValue < 1e-9) this.hitFlashSecondsValue = 0
  }
}
