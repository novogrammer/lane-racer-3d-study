import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Course, LANE_ANGLES } from '../src/course.ts'
import { Group } from 'three/webgpu'
import { CourseView } from '../src/course-view.ts'
import { PlayerView } from '../src/player-view.ts'
import { Run } from '../src/run.ts'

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

test('course mesh faces inward and has a matching closed seam', () => {
  const view = new CourseView(course)
  const mesh = view.object.children[0]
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
  view.dispose()
})

test('views release owned geometry and shared materials once, and detach from the scene', () => {
  const parent = new Group()
  const courseView = new CourseView(course)
  const playerView = new PlayerView(1.2)
  parent.add(courseView.object, playerView.object)
  const objects = [...courseView.object.children, playerView.object]
  const resources = new Set(objects.flatMap(object => [object.geometry, object.material]))
  const disposeCounts = new Map()
  for (const resource of resources) {
    disposeCounts.set(resource, 0)
    resource.addEventListener('dispose', () => disposeCounts.set(resource, disposeCounts.get(resource) + 1))
  }
  courseView.dispose()
  playerView.dispose()
  courseView.dispose()
  playerView.dispose()
  assert.equal(parent.children.length, 0)
  assert.equal(courseView.object.children.length, 0)
  for (const count of disposeCounts.values()) assert.equal(count, 1)
})

test('a full lap stops at the finish with the same time at different frame rates', () => {
  for (const delta of [1 / 30, 1 / 60, 1 / 144, 0.7, 31]) {
    const state = new Run({ speed: course.length / 30, courseLength: course.length })
    for (let i = 0; i < 5000 && state.status === 'running'; i++) {
      state.advance(delta)
    }
    assert.equal(state.status, 'finished')
    near(state.elapsed, 30)
    assert.equal(state.distance, course.length)
    state.advance(10)
    state.pause()
    assert.equal(state.status, 'finished')
    near(state.elapsed, 30)
    assert.equal(state.distance, course.length)
  }
})

test('paused runs do not accumulate elapsed time or distance', () => {
  const state = new Run({ speed: 10, courseLength: course.length })
  state.advance(1)
  state.pause()
  state.advance(600)
  assert.equal(state.status, 'paused')
  assert.equal(state.elapsed, 1)
  assert.equal(state.distance, 10)
})
