import { Run } from './Run.ts'
import type { RunConfig } from './Run.ts'
import type { LaneDirection } from './LaneMovement.ts'
import { LANE_ANGLES } from './Course.ts'
import type { ObstacleConfig } from './Obstacle.ts'
import { FinishMotion } from './FinishMotion.ts'

export interface GameSessionConfig extends RunConfig {
  readonly randomizeObstacleLanes?: boolean
  readonly finishStopSeconds?: number
}

export type GamePhase = 'title' | 'countdown' | 'running' | 'paused' | 'result'

/** Owns play flow; environmental recovery never resumes a paused run by itself. */
export class GameSession {
  private readonly runConfig: GameSessionConfig
  private readonly random: () => number
  private obstaclesValue: readonly ObstacleConfig[]
  private run: Run
  private finishMotion: FinishMotion | undefined
  private finishFlashSeconds = 0
  private readonly finishStopSeconds: number
  private phaseValue: GamePhase = 'title'
  private resumePhase: 'countdown' | 'running' = 'running'
  private countdownSeconds = 0
  private readyValue = false
  private visibleValue = true
  private portraitValue = false

  constructor(config: GameSessionConfig, random: () => number = Math.random) {
    this.runConfig = { ...config }
    this.finishStopSeconds = config.finishStopSeconds ?? 2
    if (!Number.isFinite(this.finishStopSeconds) || this.finishStopSeconds <= 0) throw new Error('Finish stop time must be finite and positive.')
    this.random = random
    this.obstaclesValue = config.obstacles ?? []
    this.run = new Run(this.runConfig)
  }

  get phase(): GamePhase { return this.phaseValue }
  get countdownNumber(): number { return Math.ceil(this.countdownSeconds) }
  get countdownElapsed(): number { return 3 - this.countdownSeconds }
  get distance(): number { return this.run.distance }
  get viewDistance(): number { return this.finishMotion?.distance ?? this.run.distance }
  get elapsed(): number { return this.run.elapsed }
  get speed(): number { return this.finishMotion?.speed ?? this.run.speed }
  get isAdvancing(): boolean {
    return this.canPlay && (this.phaseValue === 'countdown' || this.phaseValue === 'running'
      || (this.phaseValue === 'result' && (this.speed > 0 || this.isHitFlashing)))
  }
  get isSlowed(): boolean { return this.run.isSlowed }
  get isHitFlashing(): boolean {
    return (this.phaseValue === 'result' ? this.finishFlashSeconds : this.run.hitFlashSecondsLeft) > 1e-9
  }
  get hitCount(): number { return this.run.hitCount }
  get obstacles(): readonly ObstacleConfig[] { return this.obstaclesValue }
  get lane(): number { return this.run.lane }
  get targetLane(): number { return this.run.targetLane }
  get laneAngle(): number { return this.run.laneAngle }
  get portrait(): boolean { return this.portraitValue }
  get canPlay(): boolean { return this.readyValue && this.visibleValue && !this.portraitValue }

  setReady(): void {
    this.readyValue = true
  }

  setEnvironment(visible: boolean, portrait: boolean): void {
    this.visibleValue = visible
    this.portraitValue = portrait
    if (!this.canPlay) this.pause()
  }

  begin(): boolean {
    if (this.phaseValue !== 'title' || !this.canPlay) return false
    if (this.runConfig.randomizeObstacleLanes) {
      this.obstaclesValue = (this.runConfig.obstacles ?? []).map(obstacle => ({
        ...obstacle, lane: Math.floor(this.random() * LANE_ANGLES.length),
      }))
    }
    this.run = new Run({ ...this.runConfig, obstacles: this.obstaclesValue })
    this.finishMotion = undefined
    this.finishFlashSeconds = 0
    this.countdownSeconds = 3
    this.phaseValue = 'countdown'
    return true
  }

  advance(delta: number): void {
    if (!this.isAdvancing || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Session delta must be finite.')
    if (this.phaseValue === 'result') {
      this.finishMotion!.advance(delta)
      this.finishFlashSeconds = Math.max(0, this.finishFlashSeconds - delta)
      return
    }
    if (this.phaseValue === 'countdown') {
      const consumed = Math.min(delta, this.countdownSeconds)
      this.countdownSeconds -= consumed
      delta -= consumed
      if (this.countdownSeconds > 1e-9) return
      this.countdownSeconds = 0
      this.phaseValue = 'running'
    }
    const remaining = this.run.advance(delta)
    if (this.run.status === 'finished') {
      this.finishMotion = new FinishMotion({
        course: this.runConfig.course,
        startDistance: this.runConfig.startDistance ?? 0,
        distance: this.run.distance,
        speed: this.run.speed,
        deceleration: this.runConfig.speed / this.finishStopSeconds,
        lane: this.run.lane,
      })
      this.phaseValue = 'result'
      this.finishFlashSeconds = Math.max(0, this.run.hitFlashSecondsLeft - remaining)
      this.finishMotion.advance(remaining)
    }
  }

  moveLane(direction: LaneDirection): void {
    if (this.phaseValue === 'running' && this.canPlay) this.run.moveLane(direction)
  }

  pause(): void {
    if (this.phaseValue !== 'running' && this.phaseValue !== 'countdown') return
    this.resumePhase = this.phaseValue
    this.run.pause()
    this.phaseValue = 'paused'
  }

  resume(): boolean {
    if (this.phaseValue !== 'paused' || !this.canPlay) return false
    this.run.resume()
    this.phaseValue = this.resumePhase
    return true
  }

  returnToTitle(): void {
    if (this.phaseValue !== 'result') return
    this.run = new Run({ ...this.runConfig, obstacles: this.obstaclesValue })
    this.finishMotion = undefined
    this.finishFlashSeconds = 0
    this.countdownSeconds = 0
    this.phaseValue = 'title'
  }
}
