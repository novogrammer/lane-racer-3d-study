import { Course } from '../../src/Course.ts'

export function createCircleCourse(length) {
  const radius = length / (2 * Math.PI)
  return new Course({
    pipeRadius: radius / 10,
    segments: Array.from({ length: 4 }, () => ({ type: 'turn', direction: 'right', radius })),
  })
}

export function createRectangleCourse(direction = 'right', pipeRadius = 7) {
  return new Course({
    pipeRadius,
    segments: [80, 55, 80, 55].flatMap(length => [
      { type: 'straight', length },
      { type: 'turn', direction, radius: 32 },
    ]),
  })
}
