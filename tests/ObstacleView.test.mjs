import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Vector3 } from 'three/webgpu'
import { ObstacleView } from '../src/ObstacleView.ts'
import { LANE_ANGLES } from '../src/Course.ts'
import { createRectangleCourse } from './fixtures/Courses.mjs'

test('obstacle cubes follow their course position, lane surface and tangent', () => {
  const course = createRectangleCourse()
  const obstacles = [{ id: 'bottom', distance: 65, lane: 3, length: 2 },
    { id: 'wall', distance: 95, lane: 6, length: 3 }]
  const view = new ObstacleView(course, obstacles, 2)
  assert.equal(view.object.children.length, 2)
  for (const [i, mesh] of view.object.children.entries()) {
    const obstacle = obstacles[i]
    const angle = LANE_ANGLES[obstacle.lane]
    const point = course.pointAt(obstacle.distance, angle, 1.03)
    const frame = course.sample(obstacle.distance)
    assert.equal(mesh.name, obstacle.id)
    assert.deepEqual(mesh.position.toArray(), [point.x, point.y, point.z])
    assert.deepEqual(mesh.scale.toArray(), [2, 2, obstacle.length])
    const forward = new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
    const up = new Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
    assert.ok(forward.distanceTo(new Vector3(frame.tangentX, 0, frame.tangentZ)) < 1e-9)
    assert.ok(up.distanceTo(new Vector3(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)) < 1e-9)
  }
  view.dispose()
})

test('obstacle view disposes shared geometry and material once and detaches its group', () => {
  const view = new ObstacleView(createRectangleCourse(), [
    { id: 'a', distance: 65, lane: 3, length: 2 }, { id: 'b', distance: 155, lane: 4, length: 2 },
  ], 2)
  const parent = new Group()
  parent.add(view.object)
  const [first, second] = view.object.children
  assert.equal(first.geometry, second.geometry)
  assert.equal(first.material, second.material)
  let disposed = 0
  first.geometry.addEventListener('dispose', () => disposed++)
  first.material.addEventListener('dispose', () => disposed++)
  view.dispose()
  view.dispose()
  assert.equal(disposed, 2)
  assert.equal(parent.children.length, 0)
  assert.equal(view.object.children.length, 0)
})
