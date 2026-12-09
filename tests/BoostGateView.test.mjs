import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Vector3 } from 'three/webgpu'
import { BoostGateView } from '../src/BoostGateView.ts'
import { LANE_ANGLES } from '../src/Course.ts'
import { createRectangleCourse } from './fixtures/Courses.mjs'

test('green gate cubes follow the course position, surface normal and tangent', () => {
  const course = createRectangleCourse()
  const gates = [{ id: 'bottom', distance: 60, lane: 3, length: 2 },
    { id: 'bend', distance: 95, lane: 4, length: 2 },
    { id: 'seam', distance: course.length + 5, lane: 2, length: 2 }]
  const view = new BoostGateView(course, gates, 2)
  assert.equal(view.object.children.length, 3)
  for (const [i, mesh] of view.object.children.entries()) {
    const gate = gates[i]
    const angle = LANE_ANGLES[gate.lane]
    const point = course.pointAt(gate.distance, angle, 1.03)
    const frame = course.sample(gate.distance)
    assert.equal(mesh.name, gate.id)
    assert.equal(mesh.material.color.getHex(), 0x66ff66)
    assert.deepEqual(mesh.position.toArray(), [point.x, point.y, point.z])
    assert.deepEqual(mesh.scale.toArray(), [2, 2, 2])
    const forward = new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
    const up = new Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
    assert.ok(forward.distanceTo(new Vector3(frame.tangentX, 0, frame.tangentZ)) < 1e-9)
    assert.ok(up.distanceTo(new Vector3(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)) < 1e-9)
  }
  view.dispose()
})

test('gate cubes share resources and dispose each resource only once', () => {
  const view = new BoostGateView(createRectangleCourse(), [
    { id: 'a', distance: 60, lane: 3, length: 2 }, { id: 'b', distance: 95, lane: 2, length: 2 },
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
})
