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

function surfaceGrid(mesh) {
  const positions = mesh.geometry.getAttribute('position')
  const normals = mesh.geometry.getAttribute('normal')
  const uvs = mesh.geometry.getAttribute('uv')
  let stride = 1
  while (stride < uvs.count && uvs.getY(stride) === uvs.getY(0)) stride++
  const vertex = index => [positions.getX(index), positions.getY(index), positions.getZ(index)]
  const normal = index => [normals.getX(index), normals.getY(index), normals.getZ(index)]
  return { positions, normals, uvs, stride, vertex, normal }
}

for (const shape of ['half-pipe', 'tube']) {
  test(`${shape} triangles face the course interior`, t => {
    const view = new CourseView(course, shape)
    t.after(() => view.dispose())
    const mesh = view.object.children[0]
    const { normals, vertex } = surfaceGrid(mesh)
    const indices = mesh.geometry.getIndex()
    const subtract = (a, b) => a.map((value, i) => value - b[i])
    for (let i = 0; i < indices.count; i += 3) {
      const ia = indices.getX(i)
      const a = vertex(ia)
      const u = subtract(vertex(indices.getX(i + 1)), a)
      const v = subtract(vertex(indices.getX(i + 2)), a)
      const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      assert.ok(cross[0] * normals.getX(ia) + cross[1] * normals.getY(ia) + cross[2] * normals.getZ(ia) > 0)
    }
  })

  test(`${shape} UVs track the surface across straight and curved sections`, t => {
    const view = new CourseView(course, shape)
    t.after(() => view.dispose())
    const { positions, uvs, stride, vertex } = surfaceGrid(view.object.children[0])
    assert.equal(uvs.count, positions.count)
    assert.equal(uvs.getY(0), 0)
    assert.equal(uvs.getY(positions.count - 1), 1)
    const sweep = shape === 'tube' ? 2 * Math.PI : Math.PI
    for (let i = 0; i < positions.count; i += stride) {
      assert.equal(uvs.getX(i), 0)
      assert.equal(uvs.getX(i + stride - 1), 1)
      if (i > 0) assert.ok(uvs.getY(i) > uvs.getY(i - stride))
      for (let j = 0; j < stride; j++) {
        assert.equal(uvs.getY(i + j), uvs.getY(i))
        const point = course.pointAt(uvs.getY(i) * course.length, -Math.PI / 2 + uvs.getX(i + j) * sweep)
        const actual = vertex(i + j)
        assert.ok(Math.hypot(actual[0] - point.x, actual[1] - point.y, actual[2] - point.z) < 1e-4)
      }
    }
  })

  test(`${shape} joins the last course section to the first without a position or normal gap`, t => {
    const view = new CourseView(course, shape)
    t.after(() => view.dispose())
    const { positions, stride, vertex, normal } = surfaceGrid(view.object.children[0])
    for (let j = 0; j < stride; j++) {
      assert.deepEqual(vertex(j), vertex(positions.count - stride + j))
      assert.deepEqual(normal(j), normal(positions.count - stride + j))
    }
  })

  test(`${shape} uses one lit surface for panels and lane markings that casts and receives shadows`, t => {
    const view = new CourseView(course, shape)
    t.after(() => view.dispose())
    assert.equal(view.object.children.length, 1, 'lane markings add no separate line objects')
    const mesh = view.object.children[0]
    assert.equal(mesh.castShadow, true)
    assert.equal(mesh.receiveShadow, true)
    assert.ok(mesh.material.isMeshStandardNodeMaterial)
    assert.ok(mesh.material.colorNode)
    assert.ok(mesh.material.roughnessNode)
  })
}

test('tube closes its cross-section above the driving lanes without a position or normal gap', t => {
  const view = new CourseView(course, 'tube')
  t.after(() => view.dispose())
  const { positions, stride, vertex, normal } = surfaceGrid(view.object.children[0])
  for (let i = 0; i < positions.count; i += stride) {
    assert.deepEqual(vertex(i), vertex(i + stride - 1))
    assert.deepEqual(normal(i), normal(i + stride - 1))
  }
  assert.ok(Array.from(positions.array).some((value, i) => i % 3 === 1 && value > course.config.pipeRadius))
})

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
