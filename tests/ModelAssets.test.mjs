import assert from 'node:assert/strict'
import { test } from 'node:test'
import { disposeModelAsset, loadModelAsset, modelMaterials, modelMeshes } from './fixtures/ModelAsset.mjs'

for (const name of ['player', 'obstacle-mine']) {
  test(`${name} is exported as static geometry with one mesh per material`, async t => {
    const { scene, animations } = await loadModelAsset(name)
    t.after(() => disposeModelAsset(scene))
    const meshes = modelMeshes(scene)
    assert.ok(meshes.length > 0)
    const materials = new Set()
    for (const mesh of meshes) {
      assert.equal(Array.isArray(mesh.material), false, 'each mesh uses one material')
      assert.equal(materials.has(mesh.material), false, 'parts using the same material are already joined')
      materials.add(mesh.material)
      assert.ok(!mesh.isSkinnedMesh, 'the runtime does not animate a skeleton')
      assert.equal(Object.keys(mesh.geometry.morphAttributes).length, 0)
    }
    assert.equal(animations.length, 0)
  })
}

test('player exposes an independently addressable cyan thrust material for game-driven emission', async t => {
  const { scene } = await loadModelAsset('player')
  t.after(() => disposeModelAsset(scene))
  const cyan = modelMaterials(scene).get('11 Cyan | thrust core')
  assert.ok(cyan, 'PlayerView identifies the thrust material by this name')
  assert.ok(cyan.emissive.getHex() !== 0)
  assert.ok(cyan.emissiveIntensity > 0)
})

test('mine keeps emitting lights separate from its non-emitting body so only lights can blink', async t => {
  const { scene } = await loadModelAsset('obstacle-mine')
  t.after(() => disposeModelAsset(scene))
  const materials = [...modelMaterials(scene).values()]
  assert.ok(materials.some(material => material.emissive.getHex() !== 0))
  assert.ok(materials.some(material => material.emissive.getHex() === 0))
})
