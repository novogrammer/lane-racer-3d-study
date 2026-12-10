import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export async function loadModelAsset(name) {
  const bytes = readFileSync(new URL(`../../src/assets/models/${name}.glb`, import.meta.url))
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
}

export function modelMeshes(root) {
  const meshes = []
  root.traverse(mesh => { if (mesh.isMesh) meshes.push(mesh) })
  return meshes
}

export function modelMaterials(root) {
  return new Map(modelMeshes(root).flatMap(mesh =>
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(material => [material.name, material])))
}

export function materialAppearance(material) {
  return {
    color: material.color.toArray(), emissive: material.emissive.toArray(),
    emissiveIntensity: material.emissiveIntensity,
    roughness: material.roughness, metalness: material.metalness,
    clearcoat: material.clearcoat, clearcoatRoughness: material.clearcoatRoughness,
    opacity: material.opacity, transparent: material.transparent, side: material.side,
  }
}

export function disposeModelAsset(root) {
  const resources = new Set(modelMeshes(root).map(mesh => mesh.geometry))
  for (const material of modelMaterials(root).values()) resources.add(material)
  for (const resource of resources) resource.dispose()
}
