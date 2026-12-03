import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { Course } from './Course.ts'
import type { CourseConfig } from './Course.ts'
import { CourseView } from './CourseView.ts'
import { PlayerView } from './PlayerView.ts'
import { Run } from './Run.ts'

export interface GameSettings {
  course: CourseConfig
  startDistance: number
  lapSeconds: number
  playerSize: number
  camera: {
    verticalFov: number
    followDistance: number
    height: number
    lookAhead: number
    targetDepth: number
  }
}

export class GameApp {
  private readonly container: HTMLDivElement
  private readonly settings: GameSettings
  private readonly course: Course
  private readonly courseView: CourseView
  private readonly playerView: PlayerView
  private readonly run: Run
  private readonly scene = new Scene()
  private readonly light = new DirectionalLight(0xffffff, 2)
  private readonly ambientLight = new HemisphereLight(0xffffff, 0x4b6570, 2)
  private readonly camera: PerspectiveCamera
  private readonly renderer = new WebGPURenderer({ antialias: true })
  private readonly resizeObserver: ResizeObserver
  private readonly touchScreen = window.matchMedia('(hover: none) and (pointer: coarse)')
  private previousTime: number | undefined
  private started = false
  private disposed = false
  private rendererReady = false
  private startPromise: Promise<void> | undefined
  private disposePromise: Promise<void> | undefined

  constructor(container: HTMLDivElement, settings: GameSettings) {
    this.container = container
    this.settings = settings
    this.course = new Course(settings.course)
    this.run = new Run({ speed: this.course.length / settings.lapSeconds, courseLength: this.course.length })
    this.courseView = new CourseView(this.course)
    this.playerView = new PlayerView(settings.playerSize)
    this.camera = new PerspectiveCamera(settings.camera.verticalFov, 1, 0.1, 350)
    this.scene.background = new Color(0x17252c)
    this.light.position.set(20, 40, -15)
    this.scene.add(this.ambientLight, this.light, this.courseView.object, this.playerView.object)
    this.renderer.domElement.setAttribute('aria-label', '3Dレーンレースの習作')
    this.resizeObserver = new ResizeObserver(() => {
      this.resize()
      this.pauseForInterruption()
    })
  }

  start(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Cannot start a disposed GameApp.'))
    this.startPromise ??= this.initialize()
    return this.startPromise
  }

  dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise
    this.disposed = true
    this.resizeObserver.disconnect()
    document.removeEventListener('visibilitychange', this.pauseForInterruption)
    this.disposePromise = this.releaseResources()
    return this.disposePromise
  }

  private async initialize(): Promise<void> {
    await this.renderer.init()
    this.rendererReady = true
    if (this.disposed) return
    this.container.append(this.renderer.domElement)
    this.resize()
    this.updateView()
    this.resizeObserver.observe(this.container)
    document.addEventListener('visibilitychange', this.pauseForInterruption)
    await this.renderer.setAnimationLoop(this.animate)
  }

  private async releaseResources(): Promise<void> {
    // Finish any in-flight initialization before disposing the GPU backend.
    // Startup errors are reported by the caller; geometry still needs releasing.
    await this.startPromise?.catch(() => undefined)
    if (this.rendererReady) await this.renderer.setAnimationLoop(null)
    this.courseView.dispose()
    this.playerView.dispose()
    this.light.dispose()
    this.ambientLight.dispose()
    this.scene.clear()
    this.renderer.domElement.remove()
    if (this.rendererReady) await this.renderer.dispose()
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private updateView(): void {
    const { startDistance, playerSize, camera: cameraSettings } = this.settings
    const distance = startDistance + this.run.distance
    const position = this.course.pointAt(distance, 0, playerSize / 2 + 0.03)
    const frame = this.course.sample(distance)
    this.playerView.update(position, frame)
    this.camera.position.set(
      frame.x - frame.tangentX * cameraSettings.followDistance,
      frame.y + cameraSettings.height,
      frame.z - frame.tangentZ * cameraSettings.followDistance,
    )
    this.camera.lookAt(
      frame.x + frame.tangentX * cameraSettings.lookAhead,
      frame.y - cameraSettings.targetDepth,
      frame.z + frame.tangentZ * cameraSettings.lookAhead,
    )
  }

  private isPortraitPhone(): boolean {
    return this.touchScreen.matches && this.container.clientHeight > this.container.clientWidth
  }

  private readonly pauseForInterruption = (): void => {
    if (this.started && this.run.status === 'running' && (document.hidden || this.isPortraitPhone())) {
      this.run.pause()
    }
    this.previousTime = undefined
  }

  private readonly animate = (time: number): void => {
    if (this.disposed) return
    // UI and a resume control come next; interruptions remain paused until reload.
    if (!document.hidden && !this.isPortraitPhone() && this.run.status === 'running') {
      this.started = true
      if (this.previousTime !== undefined) {
        this.run.advance((time - this.previousTime) / 1000)
        if (this.run.distance >= this.course.length) console.info(`1周完了: ${this.run.elapsed.toFixed(2)}秒`)
      }
      this.previousTime = time
    } else {
      this.previousTime = undefined
    }
    this.updateView()
    this.renderer.render(this.scene, this.camera)
  }
}
