import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Box3, Vector3 } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

for (const [name, count, dimensions, emissiveNames] of [
  ['player', 12, [1.23296082, 0.60117245, 1.533], ['10 Red | tail LED', '11 Cyan | thrust core']],
  ['obstacle-mine', 7, [1.35237384, 1.512, 1.28618395], ['06 Deep red • seam lights', '05 Hot red • collar lights']],
]) {
  test(`${name} GLB is already merged by material with its original dimensions and emissive parts`, async () => {
    const bytes = readFileSync(new URL(`../src/assets/models/${name}.glb`, import.meta.url))
    const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
    const meshes = []
    const materials = new Set()
    const geometries = new Set()
    scene.traverse(mesh => {
      if (!mesh.isMesh) return
      meshes.push(mesh)
      assert.equal(Array.isArray(mesh.material), false, 'one material per mesh')
      assert.equal(materials.has(mesh.material), false, 'a material must not be split across meshes')
      materials.add(mesh.material)
      geometries.add(mesh.geometry)
      assert.equal(mesh.isSkinnedMesh, undefined)
      assert.equal(Object.keys(mesh.geometry.morphAttributes).length, 0)
    })
    assert.equal(meshes.length, count)
    assert.equal(materials.size, count)
    assert.equal(animations.length, 0)
    const actualSize = new Box3().setFromObject(scene).getSize(new Vector3()).toArray()
    dimensions.forEach((value, i) => assert.ok(Math.abs(actualSize[i] - value) < 1e-6))
    const emitters = [...materials].filter(material => material.emissive.getHex() !== 0)
    assert.deepEqual(emitters.map(material => material.name), emissiveNames)
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
  })
}
