import { LaneMovement } from './LaneMovement.ts'
import type { LaneDirection, LaneTransition } from './LaneMovement.ts'
import type { ObstaclePenalty } from './Obstacle.ts'

export interface PlayerConfig {
  readonly speed: number
  readonly initialSpeed?: number
  readonly driveAcceleration?: number
  readonly laneMoveSeconds?: number
  readonly obstaclePenalty?: ObstaclePenalty
}

/** Player state survives the transition from racing to finish motion. */
export class Player {
  private readonly normalSpeed: number
  private readonly driveAcceleration: number
  private readonly obstaclePenalty: ObstaclePenalty
  private readonly lanes: LaneMovement
  private speedValue: number
  private obstacleResistance = 0
  private resistanceSecondsValue = 0
  private recoveringFromContact = false
  private hitFlashSecondsValue = 0

  constructor(config: PlayerConfig) {
    const { speed } = config
    if (!Number.isFinite(speed) || speed <= 0) throw new Error('Player speed must be finite and positive.')
    this.normalSpeed = speed
    this.speedValue = config.initialSpeed ?? 0
    if (!Number.isFinite(this.speedValue) || this.speedValue < 0 || this.speedValue > speed) {
      throw new Error('Initial speed must be finite and between zero and normal speed.')
    }
    this.driveAcceleration = config.driveAcceleration ?? 24
    if (!Number.isFinite(this.driveAcceleration) || this.driveAcceleration <= 0) {
      throw new Error('Drive acceleration must be finite and positive.')
    }
    this.lanes = new LaneMovement(config.laneMoveSeconds ?? 0.2)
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
  get isSlowed(): boolean { return this.recoveringFromContact }
  get hitFlashSecondsLeft(): number { return this.hitFlashSecondsValue }
  get isHitFlashing(): boolean { return this.hitFlashSecondsValue > 0 }
  get resistanceSecondsLeft(): number { return this.resistanceSecondsValue }

  moveLane(direction: LaneDirection): void { this.lanes.move(direction) }

  /** Called only for a newly detected contact; Run owns contact deduplication. */
  hit(): void {
    this.hitFlashSecondsValue = 0.5
    this.recoveringFromContact = true
    this.obstacleResistance = this.obstaclePenalty.resistance
    this.resistanceSecondsValue = this.obstaclePenalty.durationSeconds
  }

  /** Additional deceleration; the caller controls when it starts and ends. */
  setObstacleResistance(resistance: number): void {
    if (!Number.isFinite(resistance) || resistance < 0) throw new Error('Obstacle resistance must be finite and non-negative.')
    this.obstacleResistance = resistance
    if (resistance > 0) this.recoveringFromContact = true
    this.resistanceSecondsValue = 0
  }

  advanceDriving(seconds: number, visit?: (lane: number, seconds: number, includesEnd: boolean) => void): void {
    this.advanceFlash(seconds)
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
    this.lanes.advance(seconds, visit)
  }

  advanceAfterFinish(seconds: number, deceleration: number): void {
    this.advanceFlash(seconds)
    this.speedValue = Math.max(0, this.speedValue - deceleration * seconds)
    if (this.speedValue < 1e-12) this.speedValue = 0
  }

  private advanceFlash(seconds: number): void {
    this.hitFlashSecondsValue = Math.max(0, this.hitFlashSecondsValue - seconds)
    if (this.hitFlashSecondsValue < 1e-9) this.hitFlashSecondsValue = 0
  }
}
