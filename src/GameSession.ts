import { Run } from './Run.ts'
import type { RunConfig } from './Run.ts'
import type { LaneDirection } from './LaneMovement.ts'
import { LANE_ANGLES } from './Course.ts'
import type { ObstacleConfig } from './Obstacle.ts'
import type { Player } from './Player.ts'

export interface GameSessionConfig extends RunConfig {
  readonly randomizeObstacleLanes?: boolean
}

export type GamePhase = 'title' | 'countdown' | 'running' | 'paused' | 'result'

export interface GameSessionEvents {
  onStart?: () => void
  onHit?: () => void
  onBoost?: () => void
  onFinish?: () => void
  onPause?: () => void
  onResume?: () => void
  onTitle?: () => void
}

/** Owns play flow; environmental recovery never resumes a paused run by itself. */
export class GameSession {
  private readonly runConfig: GameSessionConfig
  private readonly random: () => number
  private readonly events: GameSessionEvents
  private obstaclesValue: readonly ObstacleConfig[]
  private run: Run
  private phaseValue: GamePhase = 'title'
  private resumePhase: 'countdown' | 'running' = 'running'
  private countdownSeconds = 0
  private readyValue = false
  private visibleValue = true
  private portraitValue = false

  constructor(config: GameSessionConfig, random: () => number = Math.random, events: GameSessionEvents = {}) {
    this.runConfig = { ...config }
    this.random = random
    this.events = events
    this.obstaclesValue = config.obstacles ?? []
    this.run = new Run(this.runConfig)
  }

  get phase(): GamePhase { return this.phaseValue }
  get countdownNumber(): number { return Math.ceil(this.countdownSeconds) }
  get distance(): number { return this.run.distance }
  get viewDistance(): number { return this.run.viewDistance }
  get elapsed(): number { return this.run.elapsed }
  get player(): Player { return this.run.player }
  get speed(): number { return this.player.speed }
  get isAdvancing(): boolean {
    return this.canPlay && (this.phaseValue === 'countdown' || this.phaseValue === 'running'
      || this.phaseValue === 'result')
  }
  get isHitFlashing(): boolean { return this.player.isHitFlashing }
  get hitCount(): number { return this.run.hitCount }
  get obstacles(): readonly ObstacleConfig[] { return this.obstaclesValue }
  get lane(): number { return this.player.lane }
  get targetLane(): number { return this.player.targetLane }
  get laneAngle(): number { return this.player.laneAngle }
  get portrait(): boolean { return this.portraitValue }
  get canPlay(): boolean { return this.readyValue && this.visibleValue && !this.portraitValue }

  setReady(): void {
    this.readyValue = true
  }

  setEnvironment(visible: boolean, portrait: boolean): void {
    const wasAdvancing = this.isAdvancing
    this.visibleValue = visible
    this.portraitValue = portrait
    if (!this.canPlay) this.pause()
    // Results resume automatically; countdown and racing still require Resume.
    if (this.phaseValue === 'result' && wasAdvancing !== this.isAdvancing) {
      if (this.isAdvancing) this.events.onResume?.()
      else this.events.onPause?.()
    }
  }

  begin(): boolean {
    if (this.phaseValue !== 'title' || !this.canPlay) return false
    if (this.runConfig.randomizeObstacleLanes) {
      const length = this.runConfig.course.length
      const travelDistance = (distance: number) => ((distance - (this.runConfig.startDistance ?? 0)) % length + length) % length
      this.obstaclesValue = (this.runConfig.obstacles ?? []).map(obstacle => {
        const candidates = LANE_ANGLES.map((_, lane) => lane).filter(lane =>
          !(this.runConfig.boostGates ?? []).some(gate => {
            const ahead = travelDistance(obstacle.distance) - travelDistance(gate.distance)
            return gate.lane === lane && ahead >= 0 && ahead <= 20
          }))
        if (candidates.length === 0) throw new Error('Boost gates leave no available obstacle lane.')
        return { ...obstacle, lane: candidates[Math.floor(this.random() * candidates.length)]! }
      })
    }
    this.run = new Run({ ...this.runConfig, obstacles: this.obstaclesValue })
    this.countdownSeconds = 3
    this.phaseValue = 'countdown'
    this.events.onStart?.()
    return true
  }

  advance(delta: number): void {
    if (!this.isAdvancing || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Session delta must be finite.')
    if (this.phaseValue === 'countdown') {
      const consumed = Math.min(delta, this.countdownSeconds)
      this.countdownSeconds -= consumed
      delta -= consumed
      if (this.countdownSeconds > 1e-9) return
      this.countdownSeconds = 0
      this.phaseValue = 'running'
    }
    const hitCount = this.run.hitCount
    const boostCount = this.run.boostCount
    this.run.advance(delta)
    if (this.run.hitCount > hitCount) this.events.onHit?.()
    if (this.run.boostCount > boostCount) this.events.onBoost?.()
    if (this.phaseValue === 'running' && this.run.phase === 'finishing') {
      this.phaseValue = 'result'
      this.events.onFinish?.()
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
    this.events.onPause?.()
  }

  resume(): boolean {
    if (this.phaseValue !== 'paused' || !this.canPlay) return false
    this.run.resume()
    this.phaseValue = this.resumePhase
    this.events.onResume?.()
    return true
  }

  returnToTitle(): void {
    if (this.phaseValue !== 'result') return
    this.run = new Run({ ...this.runConfig, obstacles: this.obstaclesValue })
    this.countdownSeconds = 0
    this.phaseValue = 'title'
    this.events.onTitle?.()
  }
}
