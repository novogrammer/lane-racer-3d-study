import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DoubleSide, Group, Vector3 } from 'three/webgpu'
import { StartFinishView } from '../src/StartFinishView.ts'
import { createRectangleCourse } from './fixtures/Courses.mjs'

for (const distance of [40, 95, 80, 0]) {
  test(`start/finish band follows the lower course surface at distance ${distance}`, () => {
    const course = createRectangleCourse()
    const view = new StartFinishView(course, distance)
    const { geometry } = view.object
    const positions = geometry.getAttribute('position')
    const normals = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < positions.count; i++) {
      const u = uv.getX(i)
      const v = uv.getY(i)
      const angle = -Math.PI / 2 + Math.PI * u
      const expected = course.pointAt(distance + (v - 0.5) * 2, angle, 0.05)
      const actual = new Vector3().fromBufferAttribute(positions, i)
      assert.ok(actual.distanceTo(new Vector3(expected.x, expected.y, expected.z)) < 1e-5)
      assert.ok(actual.y <= course.config.pipeRadius + 1e-6)
      const normal = new Vector3().fromBufferAttribute(normals, i)
      assert.ok(Math.abs(normal.length() - 1) < 1e-6)
    }
    const indices = geometry.getIndex()
    for (let i = 0; i < indices.count; i += 3) {
      const a = new Vector3().fromBufferAttribute(positions, indices.getX(i))
      const b = new Vector3().fromBufferAttribute(positions, indices.getX(i + 1))
      const c = new Vector3().fromBufferAttribute(positions, indices.getX(i + 2))
      const normal = new Vector3().fromBufferAttribute(normals, indices.getX(i))
      assert.ok(b.sub(a).cross(c.sub(a)).dot(normal) > 0)
    }
    view.dispose()
  })
}

test('checker band is a lit two-sided marking that receives shadows without casting them', t => {
  const view = new StartFinishView(createRectangleCourse(), 40)
  t.after(() => view.dispose())
  assert.equal(view.object.castShadow, false)
  assert.equal(view.object.receiveShadow, true)
  assert.equal(view.object.material.isMeshStandardNodeMaterial, true)
  assert.ok(view.object.material.colorNode)
  assert.equal(view.object.material.side, DoubleSide)
})

test('start/finish band releases geometry and material only once and detaches', () => {
  const view = new StartFinishView(createRectangleCourse(), 40)
  const parent = new Group()
  parent.add(view.object)
  let disposed = 0
  view.object.geometry.addEventListener('dispose', () => disposed++)
  view.object.material.addEventListener('dispose', () => disposed++)
  view.dispose()
  view.dispose()
  assert.equal(disposed, 2)
  assert.equal(parent.children.length, 0)
})
