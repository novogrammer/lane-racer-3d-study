export interface CourseConfig {
  straightLengths: readonly [number, number]
  turnRadius: number
  pipeRadius: number
}

export interface CourseSection {
  startDistance: number
  length: number
  x: number
  z: number
  heading: number
  curvature: number
}

export interface Course {
  config: CourseConfig
  sections: readonly CourseSection[]
  length: number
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

export interface CoursePoint {
  x: number
  y: number
  z: number
}

export const LANE_ANGLES = Array.from({ length: 7 }, (_, i) => -Math.PI / 2 + i * Math.PI / 6)

export function createCourse(config: CourseConfig): Course {
  const { straightLengths, turnRadius, pipeRadius } = config
  if (![...straightLengths, turnRadius, pipeRadius].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Course dimensions must be finite and positive.')
  }
  if (turnRadius <= pipeRadius) {
    throw new Error('Turn radius must be larger than pipe radius.')
  }

  const sections: CourseSection[] = []
  let x = 0
  let z = 0
  let heading = 0
  let distance = 0

  for (let side = 0; side < 4; side++) {
    const straightLength = straightLengths[side % 2]
    sections.push({ startDistance: distance, length: straightLength, x, z, heading, curvature: 0 })
    x += Math.cos(heading) * straightLength
    z += Math.sin(heading) * straightLength
    distance += straightLength

    const arcLength = Math.PI * turnRadius / 2
    sections.push({ startDistance: distance, length: arcLength, x, z, heading, curvature: 1 / turnRadius })
    const nextHeading = heading + Math.PI / 2
    x += turnRadius * (Math.sin(nextHeading) - Math.sin(heading))
    z += turnRadius * (Math.cos(heading) - Math.cos(nextHeading))
    heading = nextHeading
    distance += arcLength
  }

  return { config, sections, length: distance }
}

/** The centerline is at the cross-section center; its bottom is at world y=0. */
export function sampleCourse(course: Course, distance: number): CourseFrame {
  const wrapped = ((distance % course.length) + course.length) % course.length
  const section = course.sections.find(item => wrapped < item.startDistance + item.length)!
  const localDistance = wrapped - section.startDistance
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
    x, y: course.config.pipeRadius, z,
    tangentX: Math.cos(heading), tangentZ: Math.sin(heading),
    rightX: -Math.sin(heading), rightZ: Math.cos(heading),
  }
}

export function pointOnCourse(
  course: Course,
  distance: number,
  angle: number,
  inwardOffset = 0,
): CoursePoint {
  const frame = sampleCourse(course, distance)
  const radius = course.config.pipeRadius - inwardOffset
  return {
    x: frame.x + radius * Math.sin(angle) * frame.rightX,
    y: frame.y - radius * Math.cos(angle),
    z: frame.z + radius * Math.sin(angle) * frame.rightZ,
  }
}
