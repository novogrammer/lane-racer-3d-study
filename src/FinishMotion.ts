import type { Course } from './Course.ts'
import { LANE_ANGLES } from './Course.ts'
import { Run } from './Run.ts'

export interface FinishMotionConfig {
  readonly course: Course
  readonly startDistance: number
  readonly distance: number
  readonly speed: number
  readonly deceleration: number
  readonly lane: number
}

/** Presentation-only motion; race time, lane movement and contacts remain frozen in Run. */
export class FinishMotion {
  private readonly course: Course
  private readonly startDistance: number
  private readonly deceleration: number
  private readonly offset: number
  private distanceValue: number
  private speedValue: number
  private pendingTime = 0

  constructor(config: FinishMotionConfig) {
    this.course = config.course
    this.startDistance = config.startDistance
    this.deceleration = config.deceleration
    this.offset = config.course.config.pipeRadius * Math.sin(LANE_ANGLES[config.lane])
    this.distanceValue = config.distance
    this.speedValue = config.speed
    if (!Number.isFinite(this.deceleration) || this.deceleration <= 0) throw new Error('Finish deceleration must be finite and positive.')
  }

  get distance(): number { return this.distanceValue }
  get speed(): number { return this.speedValue }

  advance(delta: number): void {
    if (this.speedValue === 0 || delta <= 0) return
    if (!Number.isFinite(delta)) throw new Error('Finish delta must be finite.')
    this.pendingTime += delta
    while (this.pendingTime + 1e-9 >= Run.stepSeconds && this.speedValue > 0) {
      const seconds = Math.min(Run.stepSeconds, this.speedValue / this.deceleration)
      const location = this.course.locate(this.startDistance + this.distanceValue)
      const curvature = this.course.sections[location.sectionIndex].curvature
      this.distanceValue += this.speedValue / (1 - curvature * this.offset) * seconds
      this.speedValue = Math.max(0, this.speedValue - this.deceleration * seconds)
      if (this.speedValue < 1e-12) this.speedValue = 0
      this.pendingTime = Math.max(0, this.pendingTime - Run.stepSeconds)
    }
    if (this.speedValue === 0) this.pendingTime = 0
  }
}
