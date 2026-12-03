import './style.scss'
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Line,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  WebGPURenderer,
} from 'three/webgpu'
import type { Material } from 'three/webgpu'
import { createCourse, pointOnCourse, sampleCourse } from './course.ts'
import { createCourseView } from './course-view.ts'
import { advanceRun, createRun } from './run.ts'

// Prototype values; these are tuning parameters, not final game specifications.
const settings = {
  course: { straightLengths: [80, 55] as const, turnRadius: 32, pipeRadius: 7 },
  lapSeconds: 30,
  playerSize: 1.2,
  camera: { verticalFov: 60, followDistance: 19, height: 2, lookAhead: 6, targetDepth: 5.5 },
}

const container = document.querySelector<HTMLDivElement>('#app')!
const course = createCourse(settings.course)
const run = createRun()
const speed = course.length / settings.lapSeconds
const startDistance = settings.course.straightLengths[0] / 2
const scene = new Scene()
scene.background = new Color(0x17252c)
scene.add(new HemisphereLight(0xffffff, 0x4b6570, 2))
const light = new DirectionalLight(0xffffff, 2)
light.position.set(20, 40, -15)
scene.add(light)

const courseView = createCourseView(course)
scene.add(courseView)
const player = new Mesh(
  new BoxGeometry(settings.playerSize, settings.playerSize, settings.playerSize),
  new MeshLambertMaterial({ color: 0xffb74b }),
)
scene.add(player)
const camera = new PerspectiveCamera(settings.camera.verticalFov, 1, 0.1, 350)
const renderer = new WebGPURenderer({ antialias: true })
renderer.domElement.setAttribute('aria-label', '3Dレーンレースの習作')

function resize(): void {
  const width = Math.max(1, container.clientWidth)
  const height = Math.max(1, container.clientHeight)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(width, height)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function updateView(): void {
  const distance = startDistance + run.distance
  const position = pointOnCourse(course, distance, 0, settings.playerSize / 2 + 0.03)
  const frame = sampleCourse(course, distance)
  player.position.set(position.x, position.y, position.z)
  // A Cube needs only yaw while it stays in the bottom (central) lane.
  player.rotation.y = Math.atan2(frame.tangentX, frame.tangentZ)

  camera.position.set(
    frame.x - frame.tangentX * settings.camera.followDistance,
    frame.y + settings.camera.height,
    frame.z - frame.tangentZ * settings.camera.followDistance,
  )
  camera.lookAt(
    frame.x + frame.tangentX * settings.camera.lookAhead,
    frame.y - settings.camera.targetDepth,
    frame.z + frame.tangentZ * settings.camera.lookAhead,
  )
}

let previousTime: number | undefined
let started = false
let disposed = false
let rendererReady = false
const touchScreen = window.matchMedia('(hover: none) and (pointer: coarse)')

function isPortraitPhone(): boolean {
  return touchScreen.matches && container.clientHeight > container.clientWidth
}

function pauseForInterruption(): void {
  if (started && run.status === 'running' && (document.hidden || isPortraitPhone())) {
    run.status = 'paused'
  }
  previousTime = undefined
}

const resizeObserver = new ResizeObserver(() => {
  resize()
  pauseForInterruption()
})
resizeObserver.observe(container)
document.addEventListener('visibilitychange', pauseForInterruption)

function dispose(): void {
  if (disposed) return
  disposed = true
  if (rendererReady) {
    void renderer.setAnimationLoop(null)
    void renderer.dispose()
  }
  resizeObserver.disconnect()
  document.removeEventListener('visibilitychange', pauseForInterruption)
  const materials = new Set<Material>()
  // The course shares a line material, so dispose each material only once.
  for (const object of courseView.children) {
    if (object instanceof Mesh || object instanceof Line) {
      object.geometry.dispose()
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of objectMaterials) materials.add(material)
    }
  }
  materials.add(player.material)
  for (const material of materials) material.dispose()
  player.geometry.dispose()
  renderer.domElement.remove()
}

import.meta.hot?.dispose(dispose)

async function start(): Promise<void> {
  await renderer.init()
  rendererReady = true
  if (disposed) {
    void renderer.dispose()
    return
  }
  container.append(renderer.domElement)
  resize()
  updateView()
  await renderer.setAnimationLoop((time: number) => {
    // UI and a resume control come next; interruptions remain paused until reload.
    if (!document.hidden && !isPortraitPhone() && run.status === 'running') {
      started = true
      if (previousTime !== undefined) {
        advanceRun(run, (time - previousTime) / 1000, speed, course.length)
        if (run.distance >= course.length) console.info(`1周完了: ${run.elapsed.toFixed(2)}秒`)
      }
      previousTime = time
    } else {
      previousTime = undefined
    }
    updateView()
    renderer.render(scene, camera)
  })
}

void start().catch(error => {
  console.error('3Dレーンレースの初期化に失敗しました。', error)
  dispose()
})
