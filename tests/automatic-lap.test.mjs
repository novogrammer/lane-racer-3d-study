import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCourse, LANE_ANGLES, pointOnCourse, sampleCourse } from '../src/course.ts'
import { createCourseView } from '../src/course-view.ts'
import { advanceRun, createRun } from '../src/run.ts'

const course = createCourse({ straightLengths: [80, 55], turnRadius: 32, pipeRadius: 7 })
const near = (actual, expected, tolerance = 1e-8) => assert.ok(
  Math.abs(actual - expected) < tolerance,
  `${actual} != ${expected}`,
)

test('four straights and quarter circles close with continuous position and tangent', () => {
  assert.equal(course.sections.length, 8)
  near(course.length, 270 + 64 * Math.PI)
  for (const section of course.sections) {
    const boundary = section.startDistance + section.length
    const before = sampleCourse(course, boundary - 1e-7)
    const after = sampleCourse(course, boundary + 1e-7)
    near(before.x, after.x, 1e-6)
    near(before.z, after.z, 1e-6)
    near(before.tangentX, after.tangentX, 1e-6)
    near(before.tangentZ, after.tangentZ, 1e-6)
  }
  assert.deepEqual(sampleCourse(course, 0), sampleCourse(course, course.length))
  const negative = sampleCourse(course, -10)
  const wrapped = sampleCourse(course, course.length - 10)
  near(negative.x, wrapped.x)
  near(negative.z, wrapped.z)
})

test('seven lane positions lie on a semicircle, with the middle at the bottom', () => {
  const frame = sampleCourse(course, 40)
  assert.equal(LANE_ANGLES.length, 7)
  const bottom = pointOnCourse(course, 40, LANE_ANGLES[3])
  near(bottom.y, 0)
  for (const angle of LANE_ANGLES) {
    const point = pointOnCourse(course, 40, angle)
    near(Math.hypot(point.x - frame.x, point.y - frame.y, point.z - frame.z), 7)
  }
  near(pointOnCourse(course, 40, LANE_ANGLES[0]).y, 7)
  near(pointOnCourse(course, 40, LANE_ANGLES[6]).y, 7)
  near(pointOnCourse(course, 40, 0, 0.63).y, 0.63)
  assert.throws(() => createCourse({ straightLengths: [80, 55], turnRadius: 7, pipeRadius: 7 }))
})

test('course mesh faces inward and has a matching closed seam', () => {
  const view = createCourseView(course)
  const mesh = view.children[0]
  const positions = mesh.geometry.getAttribute('position')
  const normals = mesh.geometry.getAttribute('normal')
  const indices = mesh.geometry.getIndex()
  const vertex = index => [positions.getX(index), positions.getY(index), positions.getZ(index)]
  const subtract = (a, b) => a.map((value, i) => value - b[i])
  for (let i = 0; i < indices.count; i += 3) {
    const ia = indices.getX(i)
    const a = vertex(ia)
    const u = subtract(vertex(indices.getX(i + 1)), a)
    const v = subtract(vertex(indices.getX(i + 2)), a)
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const dot = cross[0] * normals.getX(ia) + cross[1] * normals.getY(ia) + cross[2] * normals.getZ(ia)
    assert.ok(dot > 0, 'triangle must face the inner surface')
  }
  for (let j = 0; j < 37; j++) assert.deepEqual(vertex(j), vertex(positions.count - 37 + j))
  for (const child of view.children) child.geometry.dispose()
  const materials = new Set(view.children.map(child => child.material))
  for (const material of materials) material.dispose()
})

test('a full lap stops at the finish with the same time at different frame rates', () => {
  for (const delta of [1 / 30, 1 / 60, 1 / 144, 0.7, 31]) {
    const state = createRun()
    for (let i = 0; i < 5000 && state.status === 'running'; i++) {
      advanceRun(state, delta, course.length / 30, course.length)
    }
    assert.equal(state.status, 'finished')
    near(state.elapsed, 30)
    assert.equal(state.distance, course.length)
    const finished = { ...state }
    advanceRun(state, 10, course.length / 30, course.length)
    assert.deepEqual(state, finished)
  }
})

test('paused runs do not accumulate elapsed time or distance', () => {
  const state = createRun()
  advanceRun(state, 1, 10, course.length)
  state.status = 'paused'
  const paused = { ...state }
  advanceRun(state, 600, 10, course.length)
  assert.deepEqual(state, paused)
})
