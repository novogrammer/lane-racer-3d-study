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

for (const shape of ['half-pipe', 'tube']) {
  test(`${shape} mesh faces inward and has a matching closed seam`, () => {
    const view = new CourseView(course, shape)
    const mesh = view.object.children[0]
    assert.equal(mesh.castShadow, true)
    assert.equal(mesh.receiveShadow, true)
    const positions = mesh.geometry.getAttribute('position')
    const normals = mesh.geometry.getAttribute('normal')
    const uvs = mesh.geometry.getAttribute('uv')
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
    const stride = shape === 'tube' ? 73 : 37
    assert.equal(uvs.count, positions.count)
    assert.equal(uvs.getY(0), 0)
    assert.equal(uvs.getY(positions.count - 1), 1)
    // The panel coordinate advances along the complete loop, across all curves and joins.
    for (let i = 0; i < positions.count; i += stride) {
      assert.equal(uvs.getX(i), 0)
      assert.equal(uvs.getX(i + stride - 1), 1)
      if (i > 0) assert.ok(uvs.getY(i) > uvs.getY(i - stride))
      for (let j = 1; j < stride; j++) assert.equal(uvs.getY(i + j), uvs.getY(i))
      const point = course.pointAt(uvs.getY(i) * course.length, -Math.PI / 2)
      assert.ok(Math.hypot(positions.getX(i) - point.x, positions.getY(i) - point.y, positions.getZ(i) - point.z) < 1e-4)
    }
    assert.ok(mesh.material.isMeshStandardNodeMaterial)
    assert.ok(mesh.material.colorNode)
    assert.ok(mesh.material.roughnessNode)
    for (let j = 0; j < stride; j++) assert.deepEqual(vertex(j), vertex(positions.count - stride + j))
    if (shape === 'tube') {
      for (let i = 0; i < positions.count; i += stride) {
        assert.deepEqual(vertex(i), vertex(i + stride - 1))
        assert.deepEqual([normals.getX(i), normals.getY(i), normals.getZ(i)],
          [normals.getX(i + stride - 1), normals.getY(i + stride - 1), normals.getZ(i + stride - 1)])
      }
      assert.ok(Array.from(positions.array).filter((_, i) => i % 3 === 1).some(y => Math.abs(y - 14) < 1e-6))
    }
    assert.equal(view.object.children.length, 1, 'lane markings share the course surface instead of separate lines')
    view.dispose()
  })
}

for (const shape of ['half-pipe', 'tube']) {
  test(`${shape} view releases its resources once, and detaches from the scene`, () => {
    const parent = new Group()
    const view = new CourseView(course, shape)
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
}
