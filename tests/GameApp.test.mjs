import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, PointLight } from 'three/webgpu'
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
    settings: { startDistance: config.startDistance ?? 0, playerSize: 1.2, lapSeconds: course.length / 10,
      camera: { minVerticalFov: 60, maxVerticalFov: 70, followDistance: 19, height: 2, lookAhead: 6, targetDepth: 5.5 } },
    camera: new PerspectiveCamera(70, 16 / 9, 0.1, 350),
    lights: [new PointLight(0xffffff, 200, 80, 2), new PointLight(0xffffff, 200, 80, 2)],
    playerView: { update() {} },
  })
  return { app, session }
}

test('speed changes update the actual camera projection within the FOV limits', () => {
  const { app, session } = createView()
  for (const [speed, expected] of [[0, 60], [5, 65], [10, 70], [-10, 60], [20, 70]]) {
    Object.defineProperty(session, 'speed', { configurable: true, value: speed })
    app.updateView()
    assert.equal(app.camera.fov, expected)
    const reference = new PerspectiveCamera(expected, 16 / 9, 0.1, 350)
    assert.deepEqual(app.camera.projectionMatrix.elements, reference.projectionMatrix.elements)
  }
})

test('two point lights follow the horizontal diameter trisections through lane changes, pauses, finish and title return', () => {
  const { app, session } = createView({ course: createRectangleCourse(), startDistance: 90 })
  const assertCentered = () => {
    app.updateView()
    const frame = app.course.sample(90 + session.viewDistance)
    assert.equal(app.lights.length, 2)
    app.lights.forEach((light, index) => {
      const offset = (index * 2 - 1) * app.course.config.pipeRadius / 3
      assert.deepEqual(light.position.toArray(), [frame.x + frame.rightX * offset, frame.y, frame.z + frame.rightZ * offset])
    })
    assert.ok(Math.abs(app.lights[0].position.distanceTo(app.lights[1].position) - 14 / 3) < 1e-8)
  }
  assertCentered()
  const startPosition = app.lights[0].position.clone()
  session.setReady()
  startRunning(session)
  for (let i = 0; i < 3; i++) session.moveLane(1)
  session.advance(0.6)
  assert.equal(session.lane, 6)
  assertCentered()
  assert.ok(app.lights[0].position.distanceTo(startPosition) > 1)
  assert.equal(app.lights[0].position.y, 7)
  const pausedPositions = app.lights.map(light => light.position.toArray())
  session.pause()
  session.advance(100)
  assertCentered()
  assert.deepEqual(app.lights.map(light => light.position.toArray()), pausedPositions)
  session.resume()
  while (session.phase === 'running') session.advance(1 / 120)
  assertCentered()
  const finishPosition = app.lights[0].position.clone()
  session.advance(0.5)
  assertCentered()
  assert.ok(app.lights[0].position.distanceTo(finishPosition) > 0.1)
  session.returnToTitle()
  assertCentered()
  assert.deepEqual(app.lights[0].position.toArray(), startPosition.toArray())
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
  assert.equal(app.camera.fov, 70)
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
  assert.equal(app.previousTime, undefined)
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
  assert.equal(app.camera.fov, 70)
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
