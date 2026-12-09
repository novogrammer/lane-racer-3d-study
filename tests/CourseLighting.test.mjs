import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Matrix4, Vector3 } from 'three/webgpu'
import { CourseLighting } from '../src/CourseLighting.ts'
import { createRectangleCourse } from './fixtures/Courses.mjs'

const positions = lighting => lighting.lights.map(light => light.position.toArray())

test('emissive ceiling fixtures are spherical and span the loop evenly with centers on the ceiling', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course)
  assert.equal(lighting.fixtures.count, Math.round(course.length / 40))
  assert.equal(lighting.spacing * lighting.fixtures.count, course.length)
  assert.equal(lighting.fixtures.material.emissive.getHex(), 0xffffff)
  assert.equal(lighting.fixtures.material.emissiveIntensity, 1)
  assert.equal(lighting.fixtures.geometry.type, 'SphereGeometry')
  assert.equal(lighting.fixtures.geometry.parameters.radius, 0.5)
  const matrix = new Matrix4()
  for (let i = 0; i < lighting.fixtures.count; i++) {
    lighting.fixtures.getMatrixAt(i, matrix)
    const frame = course.sample(i * lighting.spacing)
    const position = new Vector3().setFromMatrixPosition(matrix)
    assert.ok(position.distanceTo(new Vector3(frame.x, frame.y + 7, frame.z)) < 1e-5)
    assert.ok(matrix.determinant() > 0)
  }
  lighting.dispose()
})

test('four fixed lights reassign at a fixture, with one behind and three ahead', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course)
  const pool = [...lighting.lights]
  lighting.update(lighting.spacing * 2 + 0.1)
  const before = positions(lighting)
  lighting.update(lighting.spacing * 3 - 1e-6)
  assert.deepEqual(positions(lighting), before)
  lighting.update(lighting.spacing * 3)
  const after = positions(lighting)
  assert.deepEqual(after.slice(0, 3), before.slice(1))
  assert.notDeepEqual(after[3], before[3])
  lighting.update(lighting.spacing * 3 + 0.1)
  assert.deepEqual(positions(lighting), after)
  assert.deepEqual(lighting.lights, pool)
  lighting.lights.forEach(light => {
    assert.equal(light.distance, 40)
    assert.equal(light.castShadow, true)
    assert.equal(light.shadow.camera.far, light.distance)
  })
  lighting.dispose()
})

test('rear and far-front strengths follow distance while the middle two stay at the configured intensity', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course, { spacing: 40, intensity: 240, distance: 40, decay: 2 })
  for (const progress of [0, 0.25, 0.5, 0.75]) {
    lighting.update(lighting.spacing * progress)
    const expected = [240 * (1 - progress), 240, 240, 240 * progress]
    lighting.lights.forEach((light, index) => assert.ok(Math.abs(light.intensity - expected[index]) < 1e-9))
    const before = lighting.lights.map(light => light.intensity)
    lighting.update(lighting.spacing * progress)
    assert.deepEqual(lighting.lights.map(light => light.intensity), before)
    assert.equal(lighting.fixtures.material.emissiveIntensity, 1)
  }
  lighting.dispose()
})

test('fixture contributions are continuous across a switch and the loop seam', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course)
  const snapshot = distance => {
    lighting.update(distance)
    return new Map(lighting.lights.map(light => [light.position.toArray().join(','), light.intensity]))
  }
  for (const boundary of [lighting.spacing * 3, course.length]) {
    const before = snapshot(boundary - 1e-6)
    const after = snapshot(boundary)
    const beyond = snapshot(boundary + 1e-6)
    for (const key of new Set([...before.keys(), ...after.keys(), ...beyond.keys()])) {
      assert.ok(Math.abs((before.get(key) ?? 0) - (after.get(key) ?? 0)) < 1e-5)
      assert.ok(Math.abs((beyond.get(key) ?? 0) - (after.get(key) ?? 0)) < 1e-5)
    }
  }
  assert.equal(lighting.lights.length, 4)
  lighting.dispose()
})

test('lighting wraps across the seam and supports progress beyond a lap', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course)
  lighting.update(course.length - 0.01)
  const last = positions(lighting)
  lighting.update(0)
  const start = positions(lighting)
  assert.deepEqual(last.slice(1), start.slice(0, 3))
  lighting.update(course.length * 2)
  assert.deepEqual(positions(lighting), start)
  lighting.update(-0.01)
  assert.deepEqual(positions(lighting), last)
  lighting.dispose()
})

test('lighting releases shared and instanced resources and all lights once', () => {
  const lighting = new CourseLighting(createRectangleCourse())
  const resources = [lighting.fixtures, lighting.fixtures.geometry, lighting.fixtures.material, ...lighting.lights]
  const counts = resources.map(() => 0)
  resources.forEach((resource, i) => resource.addEventListener('dispose', () => counts[i]++))
  lighting.dispose()
  lighting.dispose()
  assert.deepEqual(counts, resources.map(() => 1))
  assert.equal(lighting.object.children.length, 0)
})
