import type { Course } from './Course.ts'
import { LANE_ANGLES } from './Course.ts'
import { Run } from './Run.ts'
import type { Player } from './Player.ts'

export interface FinishMotionConfig {
  readonly course: Course
  readonly startDistance: number
  readonly distance: number
  readonly player: Player
  readonly deceleration: number
}

/** Post-goal distance integration; Player retains its speed, lanes and flash state. */
export class FinishMotion {
  private readonly course: Course
  private readonly startDistance: number
  private readonly deceleration: number
  private readonly offset: number
  private distanceValue: number
  private readonly player: Player
  private pendingTime = 0

  constructor(config: FinishMotionConfig) {
    this.course = config.course
    this.startDistance = config.startDistance
    this.deceleration = config.deceleration
    this.offset = config.course.config.pipeRadius * Math.sin(LANE_ANGLES[config.player.lane])
    this.distanceValue = config.distance
    this.player = config.player
    if (!Number.isFinite(this.deceleration) || this.deceleration <= 0) throw new Error('Finish deceleration must be finite and positive.')
  }

  get distance(): number { return this.distanceValue }
  get speed(): number { return this.player.speed }

  advance(delta: number): void {
    if ((this.player.speed === 0 && !this.player.isHitFlashing) || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Finish delta must be finite.')
    this.pendingTime += delta
    while (this.pendingTime + 1e-9 >= Run.stepSeconds && (this.player.speed > 0 || this.player.isHitFlashing)) {
      const seconds = Math.min(Run.stepSeconds, this.player.speed / this.deceleration)
      const location = this.course.locate(this.startDistance + this.distanceValue)
      const curvature = this.course.sections[location.sectionIndex].curvature
      this.distanceValue += this.player.speed / (1 - curvature * this.offset) * seconds
      // Flash time keeps advancing for the whole step, even after speed reaches zero.
      this.player.advanceAfterFinish(Run.stepSeconds, this.deceleration)
      this.pendingTime = Math.max(0, this.pendingTime - Run.stepSeconds)
    }
    if (this.player.speed === 0 && !this.player.isHitFlashing) this.pendingTime = 0
  }
}
