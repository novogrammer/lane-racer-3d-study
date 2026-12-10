import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Course, LANE_ANGLES } from '../src/Course.ts'

const course = new Course({
  pipeRadius: 7,
  segments: [
    { type: 'straight', length: 80 },
    { type: 'turn', direction: 'right', radius: 32 },
    { type: 'straight', length: 55 },
    { type: 'turn', direction: 'right', radius: 32 },
    { type: 'straight', length: 80 },
    { type: 'turn', direction: 'right', radius: 32 },
    { type: 'straight', length: 55 },
    { type: 'turn', direction: 'right', radius: 32 },
  ],
})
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
  const almostZero = course.sample(-Number.EPSILON)
  near(almostZero.x, 0)
  near(almostZero.z, 0)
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
})

test('the original rounded rectangle retains its section positions and arc shape', () => {
  const expected = [
    [0, 0, 0], [80, 0, 0], [112, 32, Math.PI / 2], [112, 87, Math.PI / 2],
    [80, 119, Math.PI], [0, 119, Math.PI], [-32, 87, 3 * Math.PI / 2], [-32, 32, 3 * Math.PI / 2],
  ]
  course.sections.forEach((section, i) => {
    near(section.x, expected[i][0])
    near(section.z, expected[i][1])
    near(section.heading, expected[i][2])
  })
  const midpoint = course.sample(80 + 8 * Math.PI)
  near(midpoint.x, 80 + 32 / Math.sqrt(2))
  near(midpoint.z, 32 - 32 / Math.sqrt(2))
  near(midpoint.tangentX, 1 / Math.sqrt(2))
  near(midpoint.tangentZ, 1 / Math.sqrt(2))
})

test('straight segments and both turn directions can form a non-rectangular closed course', () => {
  const concave = new Course({
    pipeRadius: 2,
    segments: [
      { type: 'straight', length: 80 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 20 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 20 },
      { type: 'turn', direction: 'left', radius: 10 },
      { type: 'straight', length: 20 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 40 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 60 },
      { type: 'turn', direction: 'right', radius: 10 },
    ],
  })
  assert.equal(concave.sections.length, 12)
  near(concave.length, 240 + 30 * Math.PI)
  const left = concave.sections[5]
  near(left.curvature, -0.1)
  const midpoint = concave.sample(left.startDistance + left.length / 2)
  near(midpoint.x, 60 - 10 / Math.sqrt(2))
  near(midpoint.z, 50 - 10 / Math.sqrt(2))
  for (const section of concave.sections) {
    const boundary = section.startDistance + section.length
    const before = concave.sample(boundary - 1e-7)
    const after = concave.sample(boundary + 1e-7)
    near(before.x, after.x, 1e-6)
    near(before.z, after.z, 1e-6)
    near(before.tangentX, after.tangentX, 1e-6)
    near(before.tangentZ, after.tangentZ, 1e-6)
  }
})

test('consecutive curves can have their own radii without any straight segments', () => {
  for (const direction of ['right', 'left']) {
    const loop = new Course({
      pipeRadius: 2,
      segments: [10, 20, 10, 20].map(radius => ({ type: 'turn', direction, radius })),
    })
    near(loop.length, 30 * Math.PI)
    const firstEnd = loop.sample(5 * Math.PI)
    near(firstEnd.x, 10)
    near(firstEnd.z, direction === 'right' ? 10 : -10)
    near(loop.sample(loop.length - 1e-7).x, 0, 1e-6)
    near(loop.sample(loop.length - 1e-7).z, 0, 1e-6)
  }
})

test('courses must close in position and heading, and must have valid dimensions', () => {
  assert.throws(() => new Course({ pipeRadius: 7, segments: [] }), /contain segments/)
  assert.throws(() => new Course({ pipeRadius: 7, segments: [{ type: 'straight', length: 80 }] }), /must close/)
  // This returns to the origin with a different heading (one corner is missing).
  assert.throws(() => new Course({
    pipeRadius: 2,
    segments: [
      { type: 'straight', length: 40 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 20 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 30 },
      { type: 'turn', direction: 'right', radius: 10 },
      { type: 'straight', length: 30 },
    ],
  }), /must close/)
  assert.throws(() => new Course({ pipeRadius: 0, segments: course.config.segments }), /Pipe radius/)
  assert.throws(() => new Course({ pipeRadius: 7, segments: [{ type: 'turn', direction: 'right', radius: 7 }] }), /Turn radius/)
  assert.throws(() => new Course({ pipeRadius: 7, segments: [{ type: 'straight', length: 0 }] }), /Straight length/)
  assert.throws(() => new Course({ pipeRadius: 7, segments: [{ type: 'turn', direction: 'right', radius: Infinity }] }), /Turn radius/)
})
