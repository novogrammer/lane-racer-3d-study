import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Box3, Group, SRGBColorSpace, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import { PlayerView } from '../src/PlayerView.ts'
import { loadPlayerView } from './fixtures/PlayerModel.mjs'

test('player view releases shared GLB resources once and detaches from the scene', async () => {
  const parent = new Group()
  const view = await loadPlayerView()
  parent.add(view.object)
  const resources = new Set(view.resources)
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
  let meshCount = 0
  model.traverse(mesh => {
    if (!mesh.isMesh) return
    meshCount++
    assert.equal(mesh.castShadow, true)
    assert.equal(mesh.receiveShadow, true)
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  assert.equal(view.object.getObjectByName('damage-flash').castShadow, false)
  assert.equal(view.object.getObjectByName('damage-flash').receiveShadow, false)
  assert.equal(materials.size, 12)
  assert.equal(meshCount, 12)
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

test('only cyan propulsion changes emission for boost and prioritizes damage over boost', async () => {
  const view = await loadPlayerView()
  const materials = new Set()
  view.object.getObjectByName('player-model').traverse(mesh => {
    if (mesh.isMesh) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  const cyan = [...materials].find(material => material.name === '11 Cyan | thrust core')
  assert.ok(cyan)
  assert.ok(Math.abs(cyan.emissiveIntensity - 5 * 1.9175070428277365) < 1e-6)
  const originalColor = cyan.emissive.clone()
  const otherIntensities = [...materials].filter(material => material !== cyan)
    .map(material => [material, material.emissiveIntensity])
  const frame = { tangentX: 1, tangentZ: 0, rightX: 0, rightZ: 1 }
  for (const [damageRemaining, boostRemaining, multiplier] of [
    [0, 0, 5], [0, 1, 20], [0.5, 0.9, 1], [0.001, 0.4, 1], [0, 0.3, 20], [0, 0, 5], [0.5, 0, 1], [0, 0, 5],
  ]) {
    view.update({ x: 0, y: 0, z: 0 }, frame, 0, damageRemaining, undefined, boostRemaining)
    assert.ok(Math.abs(cyan.emissiveIntensity - 1.9175070428277365 * multiplier) < 1e-6)
    assert.ok(cyan.emissive.equals(originalColor))
    for (const [material, intensity] of otherIntensities) assert.equal(material.emissiveIntensity, intensity)
  }
  view.dispose()
})

test('impact flash expands and fades from the player timer, then restarts on another hit', () => {
  const view = new PlayerView(1.2)
  const frame = { tangentX: 0, tangentZ: 1, rightX: 1, rightZ: 0 }
  const flash = view.object.getObjectByName('damage-flash')
  assert.equal(flash.geometry.parameters.width, flash.geometry.parameters.height)
  for (const [remaining, opacity, scale] of [[0.5, 1, 0.75], [0.375, 1, 1.3125], [0.25, 1, 1.875], [0.125, 0.5, 2.4375], [0, 0, 3], [0.5, 1, 0.75]]) {
    view.update({ x: 0, y: 0, z: 0 }, frame, 0, remaining)
    assert.equal(flash.visible, remaining > 0)
    assert.ok(Math.abs(flash.material.opacity - opacity) < 1e-9)
    assert.ok(Math.abs(flash.scale.x - scale) < 1e-9)
    assert.equal(flash.scale.x, flash.scale.y)
  }
  view.dispose()
})

test('impact texture is uploaded in sRGB while hidden and released exactly once', async t => {
  const texture = new Texture()
  let disposals = 0
  texture.addEventListener('dispose', () => disposals++)
  const loader = t.mock.method(TextureLoader.prototype, 'loadAsync', async url => {
    assert.equal(url, 'impact-flash.png')
    return texture
  })
  const view = new PlayerView(1.2)
  let uploads = 0
  await view.loadHitFlash('impact-flash.png', { initTexture(loaded) {
    assert.equal(loaded, texture)
    assert.equal(loaded.colorSpace, SRGBColorSpace)
    assert.equal(view.object.getObjectByName('damage-flash').visible, false)
    uploads++
  } })
  assert.equal(uploads, 1)
  assert.equal(loader.mock.callCount(), 1)
  assert.equal(view.object.getObjectByName('damage-flash').material.map, texture)
  assert.equal(texture.colorSpace, SRGBColorSpace)
  view.dispose()
  view.dispose()
  assert.equal(disposals, 1)
})

test('a texture that finishes loading after disposal is released without attaching', async t => {
  const texture = new Texture()
  let finish
  let disposals = 0
  texture.addEventListener('dispose', () => disposals++)
  t.mock.method(TextureLoader.prototype, 'loadAsync', () => new Promise(resolve => { finish = resolve }))
  const view = new PlayerView(1.2)
  const loading = view.loadHitFlash('impact-flash.png', { initTexture() {
    assert.fail('A disposed texture must not be uploaded.')
  } })
  view.dispose()
  finish(texture)
  await loading
  assert.equal(disposals, 1)
  assert.equal(view.object.children.length, 0)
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
