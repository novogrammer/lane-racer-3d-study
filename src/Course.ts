export interface StraightSegment {
  readonly type: 'straight'
  readonly length: number
}

export interface TurnSegment {
  readonly type: 'turn'
  readonly direction: 'left' | 'right'
  readonly radius: number
}

export type CourseSegment = StraightSegment | TurnSegment

export interface CourseConfig {
  readonly pipeRadius: number
  readonly segments: readonly CourseSegment[]
}

export interface CourseSection {
  readonly startDistance: number
  readonly length: number
  readonly x: number
  readonly z: number
  readonly heading: number
  readonly curvature: number
}

export interface CourseFrame {
  x: number
  y: number
  z: number
  tangentX: number
  tangentZ: number
  rightX: number
  rightZ: number
}

export interface CourseLocation {
  readonly sectionIndex: number
  readonly offset: number
}

export interface CoursePoint {
  x: number
  y: number
  z: number
}

export const LANE_ANGLES = Array.from({ length: 7 }, (_, i) => -Math.PI / 2 + i * Math.PI / 6)

export class Course {
  readonly config: CourseConfig
  readonly sections: readonly CourseSection[]
  readonly length: number

  constructor(config: CourseConfig) {
    const { pipeRadius, segments } = config
    if (!Number.isFinite(pipeRadius) || pipeRadius <= 0) throw new Error('Pipe radius must be finite and positive.')
    if (segments.length === 0) throw new Error('Course must contain segments.')

    const sections: CourseSection[] = []
    let x = 0
    let z = 0
    let heading = 0
    let distance = 0

    for (const segment of segments) {
      if (segment.type === 'straight') {
        if (!Number.isFinite(segment.length) || segment.length <= 0) {
          throw new Error('Straight length must be finite and positive.')
        }
        sections.push({ startDistance: distance, length: segment.length, x, z, heading, curvature: 0 })
        x += Math.cos(heading) * segment.length
        z += Math.sin(heading) * segment.length
        distance += segment.length
      } else if (segment.type === 'turn') {
        if (!Number.isFinite(segment.radius) || segment.radius <= pipeRadius) {
          throw new Error('Turn radius must be finite and larger than pipe radius.')
        }
        if (segment.direction !== 'left' && segment.direction !== 'right') {
          throw new Error('Turn direction must be left or right.')
        }
        const curvature = (segment.direction === 'right' ? 1 : -1) / segment.radius
        const length = Math.PI * segment.radius / 2
        sections.push({ startDistance: distance, length, x, z, heading, curvature })
        const nextHeading = heading + curvature * length
        x += (Math.sin(nextHeading) - Math.sin(heading)) / curvature
        z += (Math.cos(heading) - Math.cos(nextHeading)) / curvature
        heading = nextHeading
        distance += length
      } else {
        throw new Error('Unknown course segment type.')
      }
    }

    if (![distance, x, z, heading].every(Number.isFinite)) throw new Error('Course dimensions are too large.')
    const positionTolerance = Math.max(1, distance) * 1e-9
    if (Math.hypot(x, z) > positionTolerance || Math.abs(Math.sin(heading)) > 1e-9 || Math.abs(Math.cos(heading) - 1) > 1e-9) {
      throw new Error('Course must close with matching position and direction.')
    }

    this.config = { pipeRadius, segments: segments.map(segment => ({ ...segment })) }
    this.sections = sections
    this.length = distance
  }

  locate(distance: number): CourseLocation {
    if (!Number.isFinite(distance)) throw new Error('Course distance must be finite.')
    const remainder = distance % this.length
    const normalized = remainder < 0 ? remainder + this.length : remainder
    const wrapped = normalized === this.length ? 0 : normalized
    const sectionIndex = this.sections.findIndex(item => wrapped < item.startDistance + item.length)
    return { sectionIndex, offset: wrapped - this.sections[sectionIndex].startDistance }
  }

  /** The centerline is at the cross-section center; its bottom is at world y=0. */
  sample(distance: number): CourseFrame {
    const { sectionIndex, offset: localDistance } = this.locate(distance)
    const section = this.sections[sectionIndex]
    const heading = section.heading + section.curvature * localDistance
    let x = section.x
    let z = section.z

    if (section.curvature === 0) {
      x += Math.cos(heading) * localDistance
      z += Math.sin(heading) * localDistance
    } else {
      x += (Math.sin(heading) - Math.sin(section.heading)) / section.curvature
      z += (Math.cos(section.heading) - Math.cos(heading)) / section.curvature
    }

    return {
      x, y: this.config.pipeRadius, z,
      tangentX: Math.cos(heading), tangentZ: Math.sin(heading),
      rightX: -Math.sin(heading), rightZ: Math.cos(heading),
    }
  }

  pointAt(distance: number, angle: number, inwardOffset = 0): CoursePoint {
    const frame = this.sample(distance)
    const radius = this.config.pipeRadius - inwardOffset
    return {
      x: frame.x + radius * Math.sin(angle) * frame.rightX,
      y: frame.y - radius * Math.cos(angle),
      z: frame.z + radius * Math.sin(angle) * frame.rightZ,
    }
  }
}
