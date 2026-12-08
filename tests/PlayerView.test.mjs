import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Box3, Group, Vector3 } from 'three/webgpu'
import { PlayerView } from '../src/PlayerView.ts'
import { loadPlayerView } from './fixtures/PlayerModel.mjs'

test('player view releases shared GLB resources once and detaches from the scene', async () => {
  const parent = new Group()
  const view = await loadPlayerView()
  parent.add(view.object)
  const resources = new Set()
  view.object.traverse(mesh => {
    if (!mesh.isMesh) return
    resources.add(mesh.geometry)
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) resources.add(material)
  })
  const disposeCounts = new Map()
  for (const resource of resources) {
    disposeCounts.set(resource, 0)
    resource.addEventListener('dispose', () => disposeCounts.set(resource, disposeCounts.get(resource) + 1))
  }
  view.dispose()
  view.dispose()
  assert.equal(parent.children.length, 0)
  for (const count of disposeCounts.values()) assert.equal(count, 1)
})

test('actual player GLB keeps its materials and normalizes its width and center', async () => {
  const width = 0.75 * 2 * 7 * Math.sin(Math.PI / 12)
  const view = await loadPlayerView(width)
  const model = view.object.getObjectByName('player-model')
  const bounds = new Box3().setFromObject(model)
  assert.ok(Math.abs(bounds.getSize(new Vector3()).x - width) < 1e-6)
  assert.ok(bounds.getCenter(new Vector3()).length() < 1e-6)
  const materials = new Set()
  model.traverse(mesh => {
    if (mesh.isMesh) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  assert.equal(materials.size, 12)
  assert.ok([...materials].some(material => material.name.includes('Racing green') && material.isMeshPhysicalMaterial))
  assert.ok([...materials].some(material => material.name.includes('tail LED') && material.emissiveIntensity > 1))
  view.dispose()
})

test('player forward follows the tangent and its top follows the inward surface normal', () => {
  const view = new PlayerView(1.2)
  const t = 1 / Math.sqrt(2)
  const frame = { x: 0, y: 7, z: 0, tangentX: t, tangentZ: t, rightX: -t, rightZ: t }
  for (const angle of [-Math.PI / 2, -Math.PI / 6, 0, Math.PI / 4, Math.PI / 2]) {
    view.update({ x: 1, y: 2, z: 3 }, frame, angle)
    const forward = new Vector3(0, 0, 1).applyQuaternion(view.object.quaternion)
    const up = new Vector3(0, 1, 0).applyQuaternion(view.object.quaternion)
    assert.ok(forward.distanceTo(new Vector3(t, 0, t)) < 1e-9)
    assert.ok(up.distanceTo(new Vector3(Math.sin(angle) * t, Math.cos(angle), -Math.sin(angle) * t)) < 1e-9)
    assert.deepEqual(view.object.position.toArray(), [1, 2, 3])
  }
  view.dispose()
})

test('damage alpha blinks from the player timer and disappears when it expires', () => {
  const view = new PlayerView(1.2)
  const frame = { tangentX: 0, tangentZ: 1, rightX: 1, rightZ: 0 }
  const flash = view.object.getObjectByName('damage-flash')
  for (const [remaining, opacity] of [[0.5, 0.8], [0.475, 0.4], [0.45, 0], [0.4, 0.8], [0, 0]]) {
    view.update({ x: 0, y: 0, z: 0 }, frame, 0, remaining)
    assert.equal(flash.visible, remaining > 0)
    assert.ok(Math.abs(flash.material.opacity - opacity) < 1e-9)
  }
  view.dispose()
})

test('lane yaw turns only the model toward travel, including on the tube walls', async () => {
  const view = await loadPlayerView()
  const model = view.object.getObjectByName('player-model')
  const flash = view.object.getObjectByName('damage-flash')
  const frame = { tangentX: 1, tangentZ: 0, rightX: 0, rightZ: 1 }
  for (const angle of [-Math.PI / 2, 0, Math.PI / 2]) {
    for (const direction of [-1, 1]) {
      for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
        view.update({ x: 0, y: 0, z: 0 }, frame, angle, 0, { direction, progress })
        view.object.updateMatrixWorld(true)
        const nose = model.getWorldDirection(new Vector3())
        const tangent = new Vector3(1, 0, 0)
        const lateral = new Vector3(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(direction)
        const yaw = 20 * Math.PI / 180 * Math.sin(Math.PI * progress) ** 2
        const expected = tangent.multiplyScalar(Math.cos(yaw)).addScaledVector(lateral, Math.sin(yaw))
        assert.ok(nose.distanceTo(expected) < 1e-9)
        assert.equal(flash.rotation.y, 0)
      }
    }
  }
  view.update({ x: 0, y: 0, z: 0 }, frame, 0)
  view.object.updateMatrixWorld(true)
  assert.ok(model.getWorldDirection(new Vector3()).distanceTo(new Vector3(1, 0, 0)) < 1e-9)
  view.dispose()
})
