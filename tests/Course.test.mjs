import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Course, LANE_ANGLES } from '../src/Course.ts'

const course = new Course({ straightLengths: [80, 55], turnRadius: 32, pipeRadius: 7 })
const near = (actual, expected, tolerance = 1e-8) => assert.ok(
  Math.abs(actual - expected) < tolerance,
  `${actual} != ${expected}`,
)

test('four straights and quarter circles close with continuous position and tangent', () => {
  assert.equal(course.sections.length, 8)
  near(course.length, 270 + 64 * Math.PI)
  for (const section of course.sections) {
    const boundary = section.startDistance + section.length
    const before = course.sample(boundary - 1e-7)
    const after = course.sample(boundary + 1e-7)
    near(before.x, after.x, 1e-6)
    near(before.z, after.z, 1e-6)
    near(before.tangentX, after.tangentX, 1e-6)
    near(before.tangentZ, after.tangentZ, 1e-6)
  }
  assert.deepEqual(course.sample(0), course.sample(course.length))
  const negative = course.sample(-10)
  const wrapped = course.sample(course.length - 10)
  near(negative.x, wrapped.x)
  near(negative.z, wrapped.z)
})

test('seven lane positions lie on a semicircle, with the middle at the bottom', () => {
  const frame = course.sample(40)
  assert.equal(LANE_ANGLES.length, 7)
  const bottom = course.pointAt(40, LANE_ANGLES[3])
  near(bottom.y, 0)
  for (const angle of LANE_ANGLES) {
    const point = course.pointAt(40, angle)
    near(Math.hypot(point.x - frame.x, point.y - frame.y, point.z - frame.z), 7)
  }
  near(course.pointAt(40, LANE_ANGLES[0]).y, 7)
  near(course.pointAt(40, LANE_ANGLES[6]).y, 7)
  near(course.pointAt(40, 0, 0.63).y, 0.63)
  assert.throws(() => new Course({ straightLengths: [80, 55], turnRadius: 7, pipeRadius: 7 }))
})
