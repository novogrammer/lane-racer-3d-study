import { RenderPipeline } from 'three/webgpu'
import type { Camera, Scene, WebGPURenderer } from 'three/webgpu'
import { pass } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'

export interface BloomSettings {
  strength: number
  radius: number
  threshold: number
  resolutionScale: number
}

export class GamePostProcessing {
  private readonly scenePass: ReturnType<typeof pass>
  private readonly bloomPass: ReturnType<typeof bloom>
  private readonly pipeline: RenderPipeline
  private disposed = false

  constructor(renderer: WebGPURenderer, scene: Scene, camera: Camera, settings: BloomSettings) {
    this.scenePass = pass(scene, camera)
    const sceneColor = this.scenePass.getTextureNode('output')
    this.bloomPass = bloom(sceneColor, settings.strength, settings.radius, settings.threshold)
    this.bloomPass.setResolutionScale(settings.resolutionScale)
    this.pipeline = new RenderPipeline(renderer)
    this.pipeline.outputNode = sceneColor.add(this.bloomPass)
  }

  render(): void {
    if (!this.disposed) this.pipeline.render()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.pipeline.dispose()
    this.bloomPass.dispose()
    this.scenePass.dispose()
  }
}
