import { Run } from './Run.ts'
import type { RunConfig } from './Run.ts'
import type { LaneDirection } from './LaneMovement.ts'
import { LANE_ANGLES } from './Course.ts'
import type { ObstacleConfig } from './Obstacle.ts'

export interface GameSessionConfig extends RunConfig {
  readonly randomizeObstacleLanes?: boolean
}

export type GamePhase = 'title' | 'countdown' | 'running' | 'paused' | 'result'

/** Owns play flow; environmental recovery never resumes a paused run by itself. */
export class GameSession {
  private readonly runConfig: GameSessionConfig
  private readonly random: () => number
  private obstaclesValue: readonly ObstacleConfig[]
  private run: Run
  private phaseValue: GamePhase = 'title'
  private resumePhase: 'countdown' | 'running' = 'running'
  private countdownSeconds = 0
  private readyValue = false
  private visibleValue = true
  private portraitValue = false

  constructor(config: GameSessionConfig, random: () => number = Math.random) {
    this.runConfig = { ...config }
    this.random = random
    this.obstaclesValue = config.obstacles ?? []
    this.run = new Run(this.runConfig)
  }

  get phase(): GamePhase { return this.phaseValue }
  get countdownNumber(): number { return Math.ceil(this.countdownSeconds) }
  get distance(): number { return this.run.distance }
  get elapsed(): number { return this.run.elapsed }
  get speed(): number { return this.run.speed }
  get isSlowed(): boolean { return this.run.isSlowed }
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
    this.countdownSeconds = 3
    this.phaseValue = 'countdown'
    return true
  }

  advance(delta: number): void {
    if ((this.phaseValue !== 'running' && this.phaseValue !== 'countdown') || !this.canPlay || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Session delta must be finite.')
    if (this.phaseValue === 'countdown') {
      const consumed = Math.min(delta, this.countdownSeconds)
      this.countdownSeconds -= consumed
      delta -= consumed
      if (this.countdownSeconds > 1e-9) return
      this.countdownSeconds = 0
      this.phaseValue = 'running'
    }
    this.run.advance(delta)
    if (this.run.status === 'finished') this.phaseValue = 'result'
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
    this.countdownSeconds = 0
    this.phaseValue = 'title'
  }
}
