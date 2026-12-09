import { createLightingSettings } from './fixtures/Lighting.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { CourseLighting } from '../src/CourseLighting.ts'
import { ObstacleView } from '../src/ObstacleView.ts'
import { loadPlayerView } from './fixtures/PlayerModel.mjs'
import { GameApp } from '../src/GameApp.ts'
import { GameSession } from '../src/GameSession.ts'
import { createCircleCourse, createRectangleCourse } from './fixtures/Courses.mjs'

function startRunning(session) {
  const started = session.begin()
  if (started) session.advance(3)
  return started
}

// Exercise the actual view update with a CPU camera, without creating a GPU renderer or browser.
function createView(config = {}) {
  const course = config.course ?? createCircleCourse(480)
  const session = new GameSession({ course, speed: 10, initialSpeed: 10, ...config })
  const app = Object.create(GameApp.prototype)
  Object.assign(app, {
    course, session,
    settings: { boostSpeedMultiplier: config.boostSpeedMultiplier ?? 2, startDistance: config.startDistance ?? 0, playerSize: 1.2, lapSeconds: course.length / 10,
      camera: { minVerticalFov: 60, normalVerticalFov: 70, maxVerticalFov: 80, followDistance: 10, positionOffsetY: 2, lookAhead: 6, targetOffsetY: -5.5 } },
    camera: new PerspectiveCamera(70, 16 / 9, 0.1, 350),
    lighting: new CourseLighting(course, createLightingSettings()),
    playerView: { update() {} },
    obstacleView: new ObstacleView(course, session.obstacles, 2),
  })
  return { app, session }
}

test('damage plane follows the hit timer and freezes during pause without changing GLB materials', async () => {
  const { app, session } = createView({ obstaclePenalty: { resistance: 30, durationSeconds: 1 },
    obstacles: [{ id: 'start', distance: 1, lane: 3, length: 0.1 }] })
  app.playerView = await loadPlayerView()
  const flash = app.playerView.object.getObjectByName('damage-flash')
  const colors = []
  let cyan
  app.playerView.object.getObjectByName('player-model').traverse(mesh => {
    if (mesh.isMesh) colors.push([mesh.material, mesh.material.color.getHex()])
    if (mesh.isMesh && mesh.material.name === '11 Cyan | thrust core') cyan = mesh.material
  })
  app.updateView()
  const boostedIntensity = cyan.emissiveIntensity
  assert.equal(flash.visible, false)
  session.setReady()
  startRunning(session)
  session.advance(0.125)
  app.updateView()
  assert.equal(flash.visible, true)
  assert.equal(cyan.emissiveIntensity, boostedIntensity / 5)
  assert.ok(flash.material.opacity > 0 && flash.material.opacity <= 1)
  const opacity = flash.material.opacity
  const scale = flash.scale.x
  session.pause()
  session.advance(1)
  app.updateView()
  assert.equal(flash.material.opacity, opacity)
  assert.equal(flash.scale.x, scale)
  assert.equal(cyan.emissiveIntensity, boostedIntensity / 5)
  session.resume()
  session.advance(0.5)
  assert.ok(session.player.resistanceSecondsLeft > 0)
  app.updateView()
  assert.equal(flash.visible, false)
  assert.equal(flash.material.opacity, 0)
  assert.equal(cyan.emissiveIntensity, boostedIntensity)
  for (const [material, color] of colors) assert.equal(material.color.getHex(), color)
  app.playerView.dispose()
  app.obstacleView.dispose()
  app.lighting.dispose()
})

test('camera position and target Y offsets both use positive upward and negative downward', () => {
  const { app } = createView()
  const frame = app.course.sample(0)
  for (const [positionOffsetY, targetOffsetY] of [[2, -5.5], [-1, 3], [0, 0]]) {
    Object.assign(app.settings.camera, { positionOffsetY, targetOffsetY })
    app.updateView()
    assert.equal(app.camera.position.y, frame.y + positionOffsetY)
    const target = new Vector3(frame.x + frame.tangentX * 6, frame.y + targetOffsetY, frame.z + frame.tangentZ * 6)
    const direction = target.sub(app.camera.position).normalize()
    assert.ok(app.camera.getWorldDirection(new Vector3()).distanceTo(direction) < 1e-9)
  }
  app.obstacleView.dispose()
  app.lighting.dispose()
})

test('speed changes update the actual camera projection within the FOV limits', () => {
  const { app, session } = createView()
  for (const [speed, expected] of [[0, 60], [5, 65], [9.9, 69.9], [10, 70], [12.5, 72.5], [15, 75], [-10, 60], [20, 80], [25, 80]]) {
    Object.defineProperty(session, 'speed', { configurable: true, value: speed })
    app.updateView()
    assert.equal(app.camera.fov, expected)
    const reference = new PerspectiveCamera(expected, 16 / 9, 0.1, 350)
    assert.deepEqual(app.camera.projectionMatrix.elements, reference.projectionMatrix.elements)
  }
})

test('a boost gate widens FOV and strengthens cyan emission until expiry, freezing both during pause', async () => {
  const { app, session } = createView({ boostGates: [{ id: 'boost', distance: 1, lane: 3, length: 0.1 }] })
  app.playerView = await loadPlayerView()
  let cyan
  app.playerView.object.getObjectByName('player-model').traverse(mesh => {
    if (mesh.isMesh && mesh.material.name === '11 Cyan | thrust core') cyan = mesh.material
  })
  const normalIntensity = cyan.emissiveIntensity
  session.setReady()
  startRunning(session)
  session.advance(0.125)
  assert.ok(session.speed > 10)
  assert.equal(session.isHitFlashing, false)
  assert.equal(session.hitCount, 0)
  app.updateView()
  assert.equal(cyan.emissiveIntensity, normalIntensity * 4)
  assert.ok(app.camera.fov > 70 && app.camera.fov < 80)
  assert.ok(Math.abs(app.camera.fov - (60 + session.speed)) < 1e-9)
  const fov = app.camera.fov
  session.pause()
  session.advance(10)
  app.updateView()
  assert.equal(app.camera.fov, fov)
  assert.equal(cyan.emissiveIntensity, normalIntensity * 4)
  session.resume()
  session.advance(0.9)
  app.updateView()
  const peak = app.camera.fov
  assert.equal(cyan.emissiveIntensity, normalIntensity * 4)
  assert.ok(peak > fov && peak <= 80)
  session.advance(0.5)
  app.updateView()
  assert.ok(app.camera.fov < peak && app.camera.fov > 70)
  assert.equal(cyan.emissiveIntensity, normalIntensity)
  app.playerView.dispose()
  app.obstacleView.dispose()
  app.lighting.dispose()
})

test('model steering follows the active hop, freezes at pause and resets on title return', async () => {
  const { app, session } = createView()
  app.playerView = await loadPlayerView()
  const steering = app.playerView.object.getObjectByName('player-steering')
  session.setReady()
  startRunning(session)
  session.moveLane(1)
  session.advance(0.1)
  app.updateView()
  assert.ok(steering.rotation.y < 0)
  const yaw = steering.rotation.y
  session.moveLane(-1)
  app.updateView()
  assert.equal(steering.rotation.y, yaw)
  session.pause()
  session.advance(1)
  app.updateView()
  assert.equal(steering.rotation.y, yaw)
  session.resume()
  session.advance(0.2)
  app.updateView()
  assert.ok(steering.rotation.y > 0)
  session.advance(100)
  assert.equal(session.phase, 'result')
  session.returnToTitle()
  app.updateView()
  assert.equal(steering.rotation.y, 0)
  app.playerView.dispose()
  app.obstacleView.dispose()
  app.lighting.dispose()
})

test('course lighting selects fixtures by view distance through lane changes, pauses, finish and title return', () => {
  const { app, session } = createView({ course: createRectangleCourse(), startDistance: 90 })
  const assertSelected = () => {
    app.updateView()
    const distance = (90 + session.viewDistance) % app.course.length
    const rear = Math.floor(distance / app.lighting.spacing)
    assert.equal(app.lighting.lights.length, 4)
    app.lighting.lights.forEach((light, index) => {
      const fixture = (rear + index) % app.lighting.fixtures.count
      const frame = app.course.sample(fixture * app.lighting.spacing)
      assert.deepEqual(light.position.toArray(), [frame.x, frame.y + 7 - 1, frame.z])
    })
  }
  const positions = () => app.lighting.lights.map(light => light.position.toArray())
  assertSelected()
  const startPositions = positions()
  session.setReady()
  startRunning(session)
  for (let i = 0; i < 3; i++) session.moveLane(1)
  session.advance(0.6)
  assert.equal(session.lane, 6)
  assertSelected()
  const pausedPositions = positions()
  session.pause()
  session.advance(100)
  assertSelected()
  assert.deepEqual(positions(), pausedPositions)
  session.resume()
  while (session.phase === 'running') session.advance(1 / 120)
  assertSelected()
  session.advance(0.5)
  assertSelected()
  session.returnToTitle()
  assertSelected()
  assert.deepEqual(positions(), startPositions)
  app.lighting.dispose()
})

test('obstacle animation uses racing time and freezes during countdown, pause and results', () => {
  const { app, session } = createView()
  const assertTime = expected => {
    app.updateView()
    assert.ok(Math.abs(app.obstacleView.animationTime.value - expected) < 1e-8)
  }
  assertTime(0)
  session.setReady()
  session.begin()
  session.advance(2)
  assertTime(0)
  session.advance(1.125)
  assertTime(0.125)
  session.pause()
  session.advance(100)
  assertTime(0.125)
  session.resume()
  session.advance(0.25)
  assertTime(0.375)
  session.setEnvironment(false, false)
  session.advance(100)
  assertTime(0.375)
  session.setEnvironment(true, false)
  session.resume()
  session.advance(100)
  assert.equal(session.phase, 'result')
  const finishTime = session.elapsed
  assertTime(finishTime)
  session.advance(1)
  assertTime(finishTime)
  session.returnToTitle()
  assertTime(0)
  app.obstacleView.dispose()
  app.lighting.dispose()
})

test('a standing start keeps countdown FOV at 60, widens with acceleration and resets to 60 on title return', () => {
  const { app, session } = createView({ initialSpeed: 0 })
  app.updateView()
  assert.equal(app.camera.fov, 60)
  session.setReady()
  session.begin()
  session.advance(2)
  app.updateView()
  assert.equal(app.camera.fov, 60)
  session.advance(1)
  app.updateView()
  assert.equal(app.camera.fov, 60)
  session.advance(0.5)
  app.updateView()
  assert.ok(app.camera.fov > 60 && app.camera.fov < 70)
  session.advance(2)
  app.updateView()
  assert.ok(app.camera.fov > 69.9 && app.camera.fov < 70)
  session.advance(100)
  session.returnToTitle()
  app.updateView()
  assert.equal(app.camera.fov, 60)
})

test('animation timestamps advance countdown without counting preparation time as racing time', () => {
  const { app, session } = createView()
  session.setReady()
  session.begin()
  app.previousTime = 1000
  for (const [time, digit] of [[2000, 2], [3000, 1]]) {
    app.advanceTo(time)
    assert.equal(session.countdownNumber, digit)
    assert.equal(session.elapsed, 0)
    assert.equal(app.previousTime, time)
  }
  app.advanceTo(4000)
  assert.equal(session.phase, 'running')
  assert.equal(session.elapsed, 0)
  app.advanceTo(4500)
  assert.ok(Math.abs(session.elapsed - 0.5) < 1e-8)
})

test('result frames move the camera and lower FOV until stopping without changing the result time', () => {
  const { app, session } = createView()
  session.setReady()
  session.begin()
  app.previousTime = 0
  app.advanceTo(51500)
  app.updateView()
  assert.equal(session.phase, 'result')
  assert.ok(Math.abs(session.elapsed - 48) < 1e-8)
  assert.ok(Math.abs(app.camera.fov - 67.5) < 1e-8)
  const goalPosition = app.camera.position.clone()
  app.advanceTo(52500)
  app.updateView()
  assert.ok(Math.abs(session.speed - 2.5) < 1e-8)
  assert.ok(Math.abs(app.camera.fov - 62.5) < 1e-8)
  assert.ok(app.camera.position.distanceTo(goalPosition) > 1)
  assert.ok(Math.abs(session.elapsed - 48) < 1e-8)
  app.advanceTo(53500)
  app.updateView()
  assert.equal(session.speed, 0)
  assert.equal(app.camera.fov, 60)
  assert.equal(app.previousTime, 53500)
  const stoppedPosition = app.camera.position.clone()
  app.advanceTo(100000)
  app.updateView()
  assert.deepEqual(app.camera.position.toArray(), stoppedPosition.toArray())
})

test('FOV follows slowdown and recovery, freezes at pause, reaches its minimum after finish and resets on title return', () => {
  const { app, session } = createView({ obstacles: [
    { id: 'start', distance: 1, lane: 3, length: 1 },
    { id: 'finish', distance: 479.5, lane: 3, length: 0.1 },
  ] })
  session.setReady()
  startRunning(session)
  session.advance(0.2)
  app.updateView()
  const slowedFov = app.camera.fov
  assert.ok(slowedFov < 70 && slowedFov >= 60)
  session.pause()
  session.advance(100)
  app.updateView()
  assert.equal(app.camera.fov, slowedFov)
  session.resume()
  session.advance(3)
  app.updateView()
  assert.ok(app.camera.fov > slowedFov && app.camera.fov < 70)
  session.advance(100)
  assert.equal(session.phase, 'result')
  app.updateView()
  const goalFov = app.camera.fov
  assert.ok(goalFov < 70)
  session.advance(100)
  app.updateView()
  assert.equal(app.camera.fov, goalFov)
  session.returnToTitle()
  app.updateView()
  assert.equal(app.camera.fov, 70)
  startRunning(session)
  app.updateView()
  assert.equal(app.camera.fov, 70)
})

test('lane and curve correction and aspect resizing do not change speed-based vertical FOV', t => {
  const { app, session } = createView({ course: createRectangleCourse(), startDistance: 90 })
  session.setReady()
  startRunning(session)
  session.moveLane(1)
  session.moveLane(1)
  session.moveLane(1)
  session.advance(0.6)
  app.updateView()
  assert.equal(session.lane, 6)
  assert.equal(app.camera.fov, 70)
  assert.ok(session.distance > 6)

  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { devicePixelRatio: 1 } })
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else delete globalThis.window
  })
  app.container = { clientWidth: 800, clientHeight: 600 }
  app.renderer = { setPixelRatio() {}, setSize() {} }
  const previousProjection = app.camera.projectionMatrix.clone()
  app.resize()
  assert.equal(app.camera.aspect, 4 / 3)
  assert.equal(app.camera.fov, 70)
  assert.notDeepEqual(app.camera.projectionMatrix.elements, previousProjection.elements)
})
