import { Run } from './Run.ts'
import type { RunConfig } from './Run.ts'
import type { LaneDirection } from './LaneMovement.ts'

export type GamePhase = 'title' | 'running' | 'paused' | 'result'

/** Owns play flow; environmental recovery never resumes a paused run by itself. */
export class GameSession {
  private readonly runConfig: RunConfig
  private run: Run
  private phaseValue: GamePhase = 'title'
  private readyValue = false
  private visibleValue = true
  private portraitValue = false

  constructor(config: RunConfig) {
    this.runConfig = { ...config }
    this.run = new Run(this.runConfig)
  }

  get phase(): GamePhase { return this.phaseValue }
  get distance(): number { return this.run.distance }
  get elapsed(): number { return this.run.elapsed }
  get speed(): number { return this.run.speed }
  get isSlowed(): boolean { return this.run.isSlowed }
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
    this.run = new Run(this.runConfig)
    this.phaseValue = 'running'
    return true
  }

  advance(delta: number): void {
    if (this.phaseValue !== 'running' || !this.canPlay) return
    this.run.advance(delta)
    if (this.run.status === 'finished') this.phaseValue = 'result'
  }

  moveLane(direction: LaneDirection): void {
    if (this.phaseValue === 'running' && this.canPlay) this.run.moveLane(direction)
  }

  pause(): void {
    if (this.phaseValue !== 'running') return
    this.run.pause()
    this.phaseValue = 'paused'
  }

  resume(): boolean {
    if (this.phaseValue !== 'paused' || !this.canPlay) return false
    this.run.resume()
    this.phaseValue = 'running'
    return true
  }

  returnToTitle(): void {
    if (this.phaseValue !== 'result') return
    this.run = new Run(this.runConfig)
    this.phaseValue = 'title'
  }
}
