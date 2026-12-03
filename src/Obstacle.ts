export interface ObstacleConfig {
  readonly id: string
  /** Distance along the course centerline, independent of lane and curvature. */
  readonly distance: number
  readonly lane: number
  readonly length: number
}

export interface ObstaclePenalty {
  readonly resistance: number
  readonly durationSeconds: number
}
