import { RenderPipeline } from 'three/webgpu'
import type { Camera, Node, Scene, WebGPURenderer } from 'three/webgpu'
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
  private readonly bloomOutput: Node
  private bloomEnabledValue = true
  private disposed = false

  constructor(renderer: WebGPURenderer, scene: Scene, camera: Camera, settings: BloomSettings) {
    this.scenePass = pass(scene, camera)
    const sceneColor = this.scenePass.getTextureNode('output')
    this.bloomPass = bloom(sceneColor, settings.strength, settings.radius, settings.threshold)
    this.bloomPass.setResolutionScale(settings.resolutionScale)
    this.pipeline = new RenderPipeline(renderer)
    this.bloomOutput = sceneColor.add(this.bloomPass)
    this.pipeline.outputNode = this.bloomOutput
  }

  get bloomEnabled(): boolean {
    return this.bloomEnabledValue
  }

  set bloomEnabled(enabled: boolean) {
    if (this.disposed || enabled === this.bloomEnabledValue) return
    this.bloomEnabledValue = enabled
    this.pipeline.outputNode = enabled ? this.bloomOutput : this.scenePass.getTextureNode('output')
    this.pipeline.needsUpdate = true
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
