export type LaneDirection = -1 | 1

export interface LaneTransition {
  readonly direction: LaneDirection
  readonly progress: number
}

export class LaneMovement {
  private readonly moveSeconds: number
  private settledLane = 3
  private targetLaneValue = 3
  private arrivalLane: number | undefined
  private elapsed = 0

  constructor(moveSeconds: number) {
    if (!Number.isFinite(moveSeconds) || moveSeconds <= 0) throw new Error('Lane move time must be finite and positive.')
    this.moveSeconds = moveSeconds
  }

  get targetLane(): number { return this.targetLaneValue }

  get transition(): LaneTransition | undefined {
    return this.arrivalLane === undefined ? undefined : {
      direction: Math.sign(this.arrivalLane - this.settledLane) as LaneDirection,
      progress: this.elapsed / this.moveSeconds,
    }
  }

  get lane(): number {
    return this.arrivalLane !== undefined && this.elapsed + 1e-12 >= this.moveSeconds / 2
      ? this.arrivalLane : this.settledLane
  }

  get angle(): number {
    const position = this.arrivalLane === undefined ? this.settledLane
      : this.settledLane + (this.arrivalLane - this.settledLane) * this.elapsed / this.moveSeconds
    return (position - 3) * Math.PI / 6
  }

  move(direction: LaneDirection): void {
    this.targetLaneValue = Math.max(0, Math.min(6, this.targetLaneValue + direction))
  }

  /** Report swept membership intervals; the old lane excludes the switching midpoint. */
  advance(delta: number, visit?: (lane: number, seconds: number, includesEnd: boolean) => void): void {
    if (!Number.isFinite(delta) || delta < 0) throw new Error('Lane delta must be finite and non-negative.')
    let remaining = delta
    while (remaining > 0) {
      if (this.arrivalLane === undefined) {
        if (this.targetLaneValue === this.settledLane) {
          visit?.(this.settledLane, remaining, true)
          break
        }
        this.arrivalLane = this.settledLane + Math.sign(this.targetLaneValue - this.settledLane)
      }
      const lane = this.lane
      const boundary = this.elapsed + 1e-12 < this.moveSeconds / 2 ? this.moveSeconds / 2 : this.moveSeconds
      const needed = boundary - this.elapsed
      const step = Math.min(remaining, needed)
      this.elapsed += step
      if (step === needed) this.elapsed = boundary
      remaining -= step
      visit?.(lane, step, this.lane === lane)
      if (this.elapsed < this.moveSeconds) continue
      this.settledLane = this.arrivalLane
      this.arrivalLane = undefined
      this.elapsed = 0
    }
  }
}
