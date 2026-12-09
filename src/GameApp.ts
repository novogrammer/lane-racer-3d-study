import {
  Color,
  PointLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import { Course } from './Course.ts'
import type { CourseConfig } from './Course.ts'
import { CourseLighting } from './CourseLighting.ts'
import type { CourseLightingSettings } from './CourseLighting.ts'
import { CourseView } from './CourseView.ts'
import { StartFinishView } from './StartFinishView.ts'
import type { CourseShape } from './CourseView.ts'
import { PlayerView } from './PlayerView.ts'
import { GameSession } from './GameSession.ts'
import { GameAudio } from './GameAudio.ts'
import { GamePostProcessing } from './GamePostProcessing.ts'
import type { BloomSettings } from './GamePostProcessing.ts'
import { GameUI } from './GameUI.ts'
import { ObstacleView } from './ObstacleView.ts'
import type { ObstacleConfig, ObstaclePenalty } from './Obstacle.ts'
import { BoostGateView } from './BoostGateView.ts'
import type { BoostGateViewSettings } from './BoostGateView.ts'
import type { BoostGateConfig } from './BoostGate.ts'

export interface GameSettings {
  course: CourseConfig
  courseShape: CourseShape
  lighting: CourseLightingSettings
  bloom: BloomSettings
  startDistance: number
  lapSeconds: number
  driveAcceleration: number
  finishStopSeconds: number
  laneMoveSeconds: number
  playerSize: number
  obstacles: readonly ObstacleConfig[]
  obstacleSize: number
  obstaclePenalty: ObstaclePenalty
  boostGates: readonly BoostGateConfig[]
  boostGateAppearance: BoostGateViewSettings
  boostSpeedMultiplier: number
  boostDurationSeconds: number
  camera: {
    minVerticalFov: number
    normalVerticalFov: number
    maxVerticalFov: number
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
  private readonly startFinishView: StartFinishView
  private readonly playerView: PlayerView
  private readonly obstacleView: ObstacleView
  private readonly boostGateView: BoostGateView
  private readonly session: GameSession
  private readonly audio = new GameAudio({
    count: new URL('./assets/audio/count.mp3', import.meta.url).href,
    bgm: new URL('./assets/audio/bgm-loop.mp3', import.meta.url).href,
    goal: new URL('./assets/audio/goal.mp3', import.meta.url).href,
    hit: new URL('./assets/audio/hit.mp3', import.meta.url).href,
    boost: new URL('./assets/audio/boost.mp3', import.meta.url).href,
  })
  private readonly ui: GameUI
  private readonly scene = new Scene()
  private readonly lighting: CourseLighting
  private readonly followLight = new PointLight(0xffffff, 10, 40, 2)
  private readonly ambientLight = new HemisphereLight(0xffffff, 0x4b6570, 3)
  private readonly camera: PerspectiveCamera
  private readonly postProcessing: GamePostProcessing
  private readonly renderer = new WebGPURenderer({ antialias: true })
  private readonly resizeObserver: ResizeObserver
  private readonly touchScreen = window.matchMedia('(hover: none) and (pointer: coarse)')
  private previousTime: number | undefined
  private windowActive = document.hasFocus()
  private disposed = false
  private rendererReady = false
  private startPromise: Promise<void> | undefined
  private disposePromise: Promise<void> | undefined

  constructor(container: HTMLDivElement, settings: GameSettings) {
    this.container = container
    this.settings = settings
    this.course = new Course(settings.course)
    this.session = new GameSession({
      speed: this.course.length / settings.lapSeconds,
      driveAcceleration: settings.driveAcceleration,
      finishStopSeconds: settings.finishStopSeconds,
      course: this.course,
      startDistance: settings.startDistance,
      laneMoveSeconds: settings.laneMoveSeconds,
      obstacles: settings.obstacles,
      randomizeObstacleLanes: true,
      obstaclePenalty: settings.obstaclePenalty,
      boostGates: settings.boostGates,
      boostSpeedMultiplier: settings.boostSpeedMultiplier,
      boostDurationSeconds: settings.boostDurationSeconds,
    }, Math.random, {
      onStart: () => this.audio.startCountdown(),
      onHit: () => this.audio.playHit(),
      onBoost: () => this.audio.playBoost(),
      onFinish: () => this.audio.playGoal(),
      onPause: () => this.audio.pause(),
      onResume: () => this.audio.resume(),
      onTitle: () => this.audio.reset(),
    })
    this.lighting = new CourseLighting(this.course, settings.lighting)
    this.courseView = new CourseView(this.course, settings.courseShape)
    this.startFinishView = new StartFinishView(this.course, settings.startDistance)
    this.playerView = new PlayerView(settings.playerSize)
    this.obstacleView = new ObstacleView(this.course, this.session.obstacles, settings.obstacleSize)
    this.boostGateView = new BoostGateView(this.course, settings.boostGates, settings.boostGateAppearance)
    this.camera = new PerspectiveCamera(settings.camera.minVerticalFov, 1, 0.1, 350)
    this.camera.add(this.audio.listener)
    this.scene.background = new Color(0x17252c)
    this.scene.add(this.ambientLight, this.followLight, this.lighting.object, this.courseView.object, this.startFinishView.object, this.playerView.object, this.obstacleView.object, this.boostGateView.object)
    this.postProcessing = new GamePostProcessing(this.renderer, this.scene, this.camera, settings.bloom)
    this.updateView()
    this.renderer.domElement.setAttribute('aria-label', '3Dレーンレースの習作')
    this.ui = new GameUI(container, {
      start: () => {
        if (this.session.begin()) {
          this.obstacleView.update(this.session.obstacles)
          this.previousTime = performance.now()
        }
        this.refresh()
      },
      pause: () => {
        this.advanceTo(performance.now())
        this.session.pause()
        this.previousTime = undefined
        this.refresh()
      },
      resume: () => {
        if (this.session.resume()) this.previousTime = performance.now()
        this.refresh()
      },
      title: () => {
        this.session.returnToTitle()
        this.previousTime = undefined
        this.refresh()
      },
      move: direction => {
        this.advanceTo(performance.now())
        this.session.moveLane(direction)
        this.refresh()
      },
    })
    this.session.setEnvironment(!document.hidden && this.windowActive, this.isPortraitPhone())
    this.ui.render(this.session)
    this.resizeObserver = new ResizeObserver(() => {
      this.resize()
      this.handleEnvironmentChange()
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
    document.removeEventListener('visibilitychange', this.handleEnvironmentChange)
    window.removeEventListener('blur', this.handleWindowBlur)
    window.removeEventListener('focus', this.handleWindowFocus)
    this.touchScreen.removeEventListener('change', this.handleEnvironmentChange)
    this.ui.dispose()
    this.disposePromise = this.releaseResources()
    return this.disposePromise
  }

  private async initialize(): Promise<void> {
    await this.renderer.init()
    this.rendererReady = true
    await this.audio.load()
    await this.playerView.load(new URL('./assets/models/player.glb', import.meta.url).href)
    await this.playerView.loadHitFlash(new URL('./assets/textures/impact-flash.png', import.meta.url).href, this.renderer)
    await this.obstacleView.load(new URL('./assets/models/obstacle-mine.glb', import.meta.url).href)
    if (this.disposed) return
    this.container.append(this.renderer.domElement)
    this.resize()
    this.session.setReady()
    this.windowActive = document.hasFocus()
    this.handleEnvironmentChange()
    this.resizeObserver.observe(this.container)
    document.addEventListener('visibilitychange', this.handleEnvironmentChange)
    window.addEventListener('blur', this.handleWindowBlur)
    window.addEventListener('focus', this.handleWindowFocus)
    this.touchScreen.addEventListener('change', this.handleEnvironmentChange)
    await this.renderer.setAnimationLoop(this.animate)
  }

  private async releaseResources(): Promise<void> {
    // Finish any in-flight initialization before disposing the GPU backend.
    // Startup errors are reported by the caller; geometry still needs releasing.
    await this.startPromise?.catch(() => undefined)
    if (this.rendererReady) await this.renderer.setAnimationLoop(null)
    await this.audio.dispose()
    this.postProcessing.dispose()
    this.courseView.dispose()
    this.startFinishView.dispose()
    this.playerView.dispose()
    this.obstacleView.dispose()
    this.boostGateView.dispose()
    this.lighting.dispose()
    this.followLight.dispose()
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
    const ratio = Math.max(0, Math.min(this.settings.boostSpeedMultiplier,
      this.session.speed / (this.course.length / this.settings.lapSeconds)))
    const fov = ratio <= 1
      ? cameraSettings.minVerticalFov + (cameraSettings.normalVerticalFov - cameraSettings.minVerticalFov) * ratio
      : cameraSettings.normalVerticalFov + (cameraSettings.maxVerticalFov - cameraSettings.normalVerticalFov)
        * (ratio - 1) / (this.settings.boostSpeedMultiplier - 1)
    if (this.camera.fov !== fov) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    const distance = startDistance + this.session.viewDistance
    const position = this.course.pointAt(distance, this.session.laneAngle, playerSize / 2 + 0.03)
    const frame = this.course.sample(distance)
    this.followLight.position.set(frame.x, frame.y, frame.z)
    this.lighting.update(distance)
    this.obstacleView.updateAnimation(this.session.elapsed)
    this.playerView.update(position, frame, this.session.laneAngle, this.session.player.hitFlashSecondsLeft,
      this.session.player.laneTransition, this.session.player.boostSecondsLeft)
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

  private refresh(): void {
    this.updateView()
    this.ui.render(this.session)
  }

  private advanceTo(time: number): void {
    // A user event can run after the RAF timestamp but before its callback.
    time = Math.max(time, this.previousTime ?? time)
    if (this.previousTime !== undefined) {
      this.session.advance(Math.max(0, (time - this.previousTime) / 1000))
    }
    this.previousTime = this.session.isAdvancing ? time : undefined
  }

  private readonly handleEnvironmentChange = (): void => {
    if (this.disposed) return
    this.advanceTo(performance.now())
    this.session.setEnvironment(!document.hidden && this.windowActive, this.isPortraitPhone())
    if (!this.session.isAdvancing) this.previousTime = undefined
    this.refresh()
  }

  private readonly handleWindowBlur = (): void => {
    this.windowActive = false
    this.handleEnvironmentChange()
  }

  private readonly handleWindowFocus = (): void => {
    this.windowActive = true
    this.handleEnvironmentChange()
  }

  private readonly animate = (time: number): void => {
    if (this.disposed) return
    this.session.setEnvironment(!document.hidden && this.windowActive, this.isPortraitPhone())
    this.advanceTo(time)
    this.refresh()
    this.postProcessing.render()
  }
}
