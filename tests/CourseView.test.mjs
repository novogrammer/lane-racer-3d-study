import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group } from 'three/webgpu'
import { Course } from '../src/Course.ts'
import { CourseView } from '../src/CourseView.ts'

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

test('course view releases its geometry and shared materials once, and detaches from the scene', () => {
  const parent = new Group()
  const view = new CourseView(course)
  parent.add(view.object)
  const resources = new Set(view.object.children.flatMap(object => [object.geometry, object.material]))
  const disposeCounts = new Map()
  for (const resource of resources) {
    disposeCounts.set(resource, 0)
    resource.addEventListener('dispose', () => disposeCounts.set(resource, disposeCounts.get(resource) + 1))
  }
  view.dispose()
  view.dispose()
  assert.equal(parent.children.length, 0)
  assert.equal(view.object.children.length, 0)
  for (const count of disposeCounts.values()) assert.equal(count, 1)
})
