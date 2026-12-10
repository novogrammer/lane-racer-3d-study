import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NoToneMapping, PerspectiveCamera, Scene, SRGBColorSpace } from 'three/webgpu'
import { GamePostProcessing } from '../src/GamePostProcessing.ts'

test('bloom forwards supplied settings while preserving the scene and renderer output transform', () => {
  const renderer = { toneMapping: NoToneMapping, outputColorSpace: SRGBColorSpace }
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const settings = { strength: 0.3, radius: 0.2, threshold: 0.8, resolutionScale: 0.25 }
  const post = new GamePostProcessing(renderer, scene, camera, settings)
  assert.equal(post.scenePass.scene, scene)
  assert.equal(post.scenePass.camera, camera)
  assert.equal(post.bloomPass.strength.value, settings.strength)
  assert.equal(post.bloomPass.radius.value, settings.radius)
  assert.equal(post.bloomPass.threshold.value, settings.threshold)
  assert.equal(post.bloomPass.getResolutionScale(), settings.resolutionScale)
  assert.equal(post.pipeline.renderer, renderer)
  assert.equal(post.pipeline.outputColorTransform, true)
  assert.equal(renderer.toneMapping, NoToneMapping)
  assert.equal(renderer.outputColorSpace, SRGBColorSpace)
  post.dispose()
})

test('bloom defaults to enabled and can bypass all bloom nodes while preserving scene and output transform', () => {
  const post = new GamePostProcessing({ toneMapping: NoToneMapping, outputColorSpace: SRGBColorSpace },
    new Scene(), new PerspectiveCamera(), { strength: 0.3, radius: 0.2, threshold: 0.8, resolutionScale: 0.5 })
  const bloomOutput = post.pipeline.outputNode
  const sceneColor = post.scenePass.getTextureNode('output')
  assert.equal(post.bloomEnabled, true)
  assert.notEqual(bloomOutput, sceneColor)
  for (let i = 0; i < 2; i++) {
    post.pipeline.needsUpdate = false
    post.bloomEnabled = false
    assert.equal(post.pipeline.needsUpdate, true)
    assert.equal(post.pipeline.outputNode, sceneColor)
    assert.equal(post.pipeline.outputColorTransform, true)
    post.pipeline.needsUpdate = false
    post.bloomEnabled = false
    assert.equal(post.pipeline.needsUpdate, false)
    post.bloomEnabled = true
    assert.equal(post.pipeline.outputNode, bloomOutput)
    assert.equal(post.pipeline.needsUpdate, true)
  }
  post.dispose()
  post.bloomEnabled = false
  assert.equal(post.bloomEnabled, true)
})

test('post-processing renders through the pipeline and releases all render targets once', t => {
  const post = new GamePostProcessing({ toneMapping: NoToneMapping, outputColorSpace: SRGBColorSpace },
    new Scene(), new PerspectiveCamera(), { strength: 0.3, radius: 0.2, threshold: 0.8, resolutionScale: 0.25 })
  const render = t.mock.method(post.pipeline, 'render', () => {})
  const resources = [post.scenePass, post.scenePass.renderTarget, post.bloomPass,
    post.bloomPass._renderTargetBright, ...post.bloomPass._renderTargetsHorizontal,
    ...post.bloomPass._renderTargetsVertical, post.pipeline._quadMesh.material]
  const counts = new Map(resources.map(resource => [resource, 0]))
  for (const resource of resources) {
    resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1))
  }
  post.render()
  assert.equal(render.mock.callCount(), 1)
  post.dispose()
  post.dispose()
  post.render()
  assert.equal(render.mock.callCount(), 1)
  for (const count of counts.values()) assert.equal(count, 1)
})
