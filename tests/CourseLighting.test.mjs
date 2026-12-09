import { createLightingSettings } from './fixtures/Lighting.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Matrix4, Vector3 } from 'three/webgpu'
import { CourseLighting } from '../src/CourseLighting.ts'
import { createRectangleCourse } from './fixtures/Courses.mjs'

const positions = lighting => lighting.lights.map(light => light.position.toArray())

test('custom lighting settings reach every pooled light and survive reassignment', () => {
  const course = createRectangleCourse()
  const settings = {
    spacing: 28, color: 0xffbb88, intensity: 75, distance: 56, decay: 1.8, angle: Math.PI / 2.5, penumbra: 0.4,
    hemisphere: { skyColor: 0x99bbff, groundColor: 0x334455, intensity: 0.7 },
    shadow: { mapSize: 512, near: 0.25, normalBias: 0.04 },
    fixture: { color: 0xbbccdd, emissive: 0xffccaa, emissiveIntensity: 2.3, lightOffset: 1.75 },
  }
  const lighting = new CourseLighting(course, settings)
  assert.equal(lighting.fixtures.count, Math.round(course.length / settings.spacing))
  assert.equal(lighting.hemisphereLight.parent, lighting.object)
  assert.equal(lighting.hemisphereLight.color.getHex(), settings.hemisphere.skyColor)
  assert.equal(lighting.hemisphereLight.groundColor.getHex(), settings.hemisphere.groundColor)
  assert.equal(lighting.hemisphereLight.intensity, settings.hemisphere.intensity)
  assert.equal(lighting.fixtures.material.color.getHex(), settings.fixture.color)
  assert.equal(lighting.fixtures.material.emissive.getHex(), settings.fixture.emissive)
  assert.equal(lighting.fixtures.material.emissiveIntensity, settings.fixture.emissiveIntensity)
  for (const rear of [0, 3, lighting.fixtures.count - 1]) {
    lighting.update((rear + 0.25) * lighting.spacing)
    lighting.lights.forEach((light, index) => {
      assert.equal(light.isSpotLight, true)
      assert.equal(light.angle, settings.angle)
      assert.equal(light.penumbra, settings.penumbra)
      assert.equal(light.target.parent, lighting.object)
      assert.equal(light.color.getHex(), settings.color)
      assert.equal(light.distance, settings.distance)
      assert.equal(light.decay, settings.decay)
      assert.equal(light.shadow.mapSize.x, settings.shadow.mapSize)
      assert.equal(light.shadow.mapSize.y, settings.shadow.mapSize)
      assert.equal(light.shadow.camera.near, settings.shadow.near)
      assert.equal(light.shadow.camera.far, settings.distance)
      assert.equal(light.shadow.normalBias, settings.shadow.normalBias)
      const frame = course.sample(((rear + index) % lighting.fixtures.count) * lighting.spacing)
      assert.deepEqual(light.position.toArray(), [frame.x, frame.y + 7 - settings.fixture.lightOffset, frame.z])
      assert.deepEqual(light.target.position.toArray(), [frame.x, frame.y - 7, frame.z])
      const weight = [0.75, 1, 1, 0.25][index]
      assert.ok(Math.abs(light.intensity - settings.intensity * weight) < 1e-9)
    })
  }
  lighting.dispose()
})

test('emissive ceiling fixtures are spherical and span the loop evenly with centers on the ceiling', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course, createLightingSettings())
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
  const lighting = new CourseLighting(course, createLightingSettings())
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
    assert.equal(light.isSpotLight, true)
    assert.equal(light.angle, Math.PI / 3)
    assert.equal(light.penumbra, 0.3)
    assert.equal(light.target.position.x, light.position.x)
    assert.equal(light.target.position.z, light.position.z)
    assert.ok(light.target.position.y < light.position.y)
    assert.equal(light.distance, 40)
    assert.equal(light.castShadow, true)
    assert.equal(light.shadow.camera.far, light.distance)
  })
  lighting.dispose()
})

test('rear and far-front strengths follow distance while the middle two stay at the configured intensity', () => {
  const course = createRectangleCourse()
  const lighting = new CourseLighting(course, { ...createLightingSettings(), intensity: 240 })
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
  const lighting = new CourseLighting(course, createLightingSettings())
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
  const lighting = new CourseLighting(course, createLightingSettings())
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
  const lighting = new CourseLighting(createRectangleCourse(), createLightingSettings())
  const resources = [lighting.fixtures, lighting.fixtures.geometry, lighting.fixtures.material, ...lighting.lights, lighting.hemisphereLight]
  const counts = resources.map(() => 0)
  resources.forEach((resource, i) => resource.addEventListener('dispose', () => counts[i]++))
  lighting.dispose()
  lighting.dispose()
  assert.deepEqual(counts, resources.map(() => 1))
  assert.equal(lighting.object.children.length, 0)
})
