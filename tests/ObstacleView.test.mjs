import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Box3, Group, Matrix4, Vector3 } from 'three/webgpu'
import { ObstacleView } from '../src/ObstacleView.ts'
import { LANE_ANGLES } from '../src/Course.ts'
import { createRectangleCourse } from './fixtures/Courses.mjs'
import { loadObstacleView, obstacleModelUrl } from './fixtures/ObstacleModel.mjs'

function meshes(object) {
  const result = []
  object.traverse(child => { if (child.isMesh) result.push(child) })
  return result
}

function obstaclePose(view, index) {
  const part = meshes(view.model)[0]
  const matrix = new Matrix4()
  view.object.children[0].getMatrixAt(index, matrix)
  return matrix.multiply(part.matrixWorld.clone().invert())
}

test('actual mine GLB keeps proportions and follows the course with its bottom above the surface', async () => {
  const course = createRectangleCourse()
  const obstacles = [{ id: 'bottom', distance: 65, lane: 3, length: 2 },
    { id: 'wall', distance: 95, lane: 6, length: 3 }]
  const view = await loadObstacleView(course, obstacles)
  const bounds = new Box3().setFromObject(view.model)
  const dimensions = bounds.getSize(new Vector3())
  assert.ok(Math.abs(dimensions.x - 2) < 1e-6)
  assert.ok(bounds.getCenter(new Vector3()).length() < 1e-9)
  const scale = view.model.scale
  assert.equal(scale.x, scale.y)
  assert.equal(scale.y, scale.z)
  assert.ok(view.object.children.length > 0)
  for (const batch of view.object.children) assert.equal(batch.count, 2)
  for (const [i, obstacle] of obstacles.entries()) {
    const angle = LANE_ANGLES[obstacle.lane]
    const point = course.pointAt(obstacle.distance, angle, dimensions.y / 2 + 0.03)
    const frame = course.sample(obstacle.distance)
    const pose = obstaclePose(view, i)
    assert.ok(new Vector3().setFromMatrixPosition(pose).distanceTo(new Vector3(point.x, point.y, point.z)) < 1e-5)
    const forward = new Vector3(0, 0, 1).transformDirection(pose)
    const up = new Vector3(0, 1, 0).transformDirection(pose)
    assert.ok(forward.distanceTo(new Vector3(frame.tangentX, 0, frame.tangentZ)) < 1e-5)
    assert.ok(up.distanceTo(new Vector3(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)) < 1e-5)
  }
  view.dispose()
})

test('mine preserves metallic armor and only emissive materials receive TSL blinking', async () => {
  const view = await loadObstacleView(createRectangleCourse(), [{ id: 'mine', distance: 65, lane: 3, length: 2 }])
  const materials = new Set(meshes(view.object).map(mesh => mesh.material))
  assert.equal(materials.size, 7)
  assert.equal(view.object.children.length, 7)
  const armor = [...materials].find(material => material.name.includes('armor'))
  assert.ok(Math.abs(armor.metalness - 0.73) < 1e-6)
  assert.ok(Math.abs(armor.roughness - 0.31) < 1e-6)
  assert.ok(Math.abs(armor.color.r - 0.06) < 1e-6)
  const lights = [...materials].filter(material => material.emissive.getHex() !== 0)
  assert.equal(lights.length, 2)
  for (const material of materials) {
    if (lights.includes(material)) {
      assert.equal(material.isMeshStandardNodeMaterial, true)
      assert.ok(material.emissiveNode)
      assert.ok(material.emissiveIntensity > 1)
      assert.ok(material.emissive.r > material.emissive.g)
    } else {
      assert.equal(material.emissiveNode, undefined)
    }
  }
  view.updateAnimation(0.375)
  assert.equal(view.animationTime.value, 0.375)
  view.dispose()
})

test('obstacle instances share resources and dispose each loaded resource exactly once', async () => {
  const view = await loadObstacleView(createRectangleCourse(), [
    { id: 'a', distance: 65, lane: 3, length: 2 }, { id: 'b', distance: 155, lane: 4, length: 2 },
  ])
  const parent = new Group()
  parent.add(view.object)
  // Each part is drawn once for both placements instead of duplicating its draw call.
  assert.equal(view.object.children.length, meshes(view.model).length)
  for (const batch of view.object.children) assert.equal(batch.count, 2)
  let batchDisposals = 0
  for (const batch of view.object.children) batch.addEventListener('dispose', () => batchDisposals++)
  const batchCount = view.object.children.length
  const counts = new Map([...view.resources].map(resource => [resource, 0]))
  for (const resource of counts.keys()) {
    resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1))
  }
  view.dispose()
  view.dispose()
  for (const count of counts.values()) assert.equal(count, 1)
  assert.equal(batchDisposals, batchCount)
  assert.equal(parent.children.length, 0)
  assert.equal(view.object.children.length, 0)
})

test('rerolling lanes reuses meshes and instance buffers while updating transforms and bounds', async () => {
  const course = createRectangleCourse()
  const obstacle = { id: 'one', distance: 65, lane: 3, length: 2 }
  const view = await loadObstacleView(course, [obstacle])
  const oldMeshes = meshes(view.object)
  const buffers = oldMeshes.map(mesh => mesh.instanceMatrix)
  const versions = buffers.map(buffer => buffer.version)
  const oldCenter = oldMeshes[0].boundingSphere.center.clone()
  let disposals = 0
  for (const mesh of oldMeshes) mesh.addEventListener('dispose', () => disposals++)
  view.update([{ ...obstacle, lane: 6 }])
  assert.ok(view.object.children.every(batch => batch.count === 1))
  meshes(view.object).forEach((mesh, i) => {
    assert.equal(mesh, oldMeshes[i])
    assert.equal(mesh.castShadow, true)
    assert.equal(mesh.receiveShadow, true)
    assert.equal(mesh.parent, view.object)
    assert.equal(mesh.instanceMatrix, buffers[i])
    assert.equal(mesh.instanceMatrix.version, versions[i] + 1)
    assert.equal(mesh.geometry, oldMeshes[i].geometry)
    assert.equal(mesh.material, oldMeshes[i].material)
  })
  assert.equal(disposals, 0)
  assert.ok(oldCenter.distanceTo(oldMeshes[0].boundingSphere.center) > 1)
  const position = course.pointAt(65, LANE_ANGLES[6], view.surfaceOffset)
  assert.ok(new Vector3().setFromMatrixPosition(obstaclePose(view, 0)).distanceTo(new Vector3(position.x, position.y, position.z)) < 1e-5)
  view.dispose()
  assert.equal(disposals, oldMeshes.length)
})

test('instance capacity is reused for fewer obstacles and rebuilt only when it must grow', async () => {
  const obstacle = { id: 'one', distance: 65, lane: 3, length: 2 }
  const view = await loadObstacleView(createRectangleCourse(), [obstacle])
  const original = [...view.object.children]
  let disposals = 0
  for (const batch of original) batch.addEventListener('dispose', () => disposals++)
  view.update([])
  assert.deepEqual(view.object.children, original)
  assert.ok(original.every(batch => batch.count === 0 && batch.boundingSphere.isEmpty()))
  view.update([obstacle])
  assert.deepEqual(view.object.children, original)
  assert.equal(disposals, 0)
  view.update([obstacle, { ...obstacle, id: 'two', distance: 155, lane: 6 }])
  assert.equal(disposals, original.length)
  const grown = [...view.object.children]
  grown.forEach((batch, i) => {
    assert.notEqual(batch, original[i])
    assert.equal(batch.count, 2)
    assert.equal(batch.geometry, original[i].geometry)
    assert.equal(batch.material, original[i].material)
  })
  view.update([obstacle])
  assert.deepEqual(view.object.children, grown)
  assert.ok(grown.every(batch => batch.count === 1 && batch.instanceMatrix.count === 2))
  view.dispose()
})

test('loading uses the latest obstacle lanes and safely releases a late load after disposal', async () => {
  if (!globalThis.ProgressEvent) globalThis.ProgressEvent = class extends Event {}
  const course = createRectangleCourse()
  const obstacle = { id: 'one', distance: 65, lane: 3, length: 2 }
  const view = new ObstacleView(course, [obstacle], 2)
  const loading = view.load(obstacleModelUrl)
  view.update([{ ...obstacle, lane: 6 }])
  await loading
  const point = course.pointAt(65, LANE_ANGLES[6], view.surfaceOffset)
  assert.ok(new Vector3().setFromMatrixPosition(obstaclePose(view, 0)).distanceTo(new Vector3(point.x, point.y, point.z)) < 1e-5)
  view.dispose()
  const late = new ObstacleView(course, [obstacle], 2)
  const lateLoad = late.load(obstacleModelUrl)
  late.dispose()
  await lateLoad
  assert.equal(late.object.children.length, 0)
  assert.equal(late.resources.size, 0)
})
