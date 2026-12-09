import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Run } from '../src/Run.ts'
import { createCircleCourse, createRectangleCourse } from './fixtures/Courses.mjs'

// These tests isolate cruising, lane correction and penalties from the standing start.
function steadyRun(config) {
  return new Run({ ...config, initialSpeed: config.speed })
}

const course = createCircleCourse(480)
const courseLength = course.length
const near = (actual, expected, tolerance = 1e-8) => assert.ok(
  Math.abs(actual - expected) < tolerance,
  `${actual} != ${expected}`,
)

test('a standing start accelerates from zero and approaches normal speed', () => {
  const run = new Run({ course, speed: 16, driveAcceleration: 24 })
  assert.equal(run.speed, 0)
  run.advance(Run.stepSeconds)
  near(run.speed, 24 / 120)
  assert.equal(run.distance, 0)
  near(run.elapsed, Run.stepSeconds)
  run.advance(0.5 - Run.stepSeconds)
  assert.ok(run.speed > 0 && run.speed < 16)
  assert.ok(run.distance > 0 && run.distance < 8)
  run.advance(2)
  assert.ok(run.speed > 15.9 && run.speed < 16)
})

test('standing-start timing is frame independent and initial speeds must be valid', () => {
  const whole = new Run({ course, speed: 16 })
  const split = new Run({ course, speed: 16 })
  whole.advance(2)
  for (let i = 0; i < 288; i++) split.advance(1 / 144)
  near(whole.speed, split.speed)
  near(whole.distance, split.distance)
  for (const initialSpeed of [-1, NaN, Infinity]) {
    assert.throws(() => new Run({ course, speed: 16, initialSpeed }))
  }
})

test('obstacles detect swept travel without hitting other lanes', () => {
  for (const lane of [3, 4]) {
    const run = steadyRun({ course, speed: 240, obstacles: [{ id: 'thin', distance: 1, lane, length: 0.01 }] })
    run.advance(Run.stepSeconds)
    near(run.distance, 2)
    near(run.resistanceSecondsLeft, lane === 3 ? 0.25 : 0)
    run.advance(Run.stepSeconds)
    assert.equal(run.speed < 240, lane === 3)
  }
})

test('hit flash lasts 0.5 active seconds independently of slowdown and is paused with the run', () => {
  const run = steadyRun({ course, speed: 16, obstaclePenalty: { resistance: 50, durationSeconds: 1 },
    obstacles: [{ id: 'one', distance: 1, lane: 3, length: 0.01 }] })
  assert.equal(run.hitFlashSecondsLeft, 0)
  while (run.hitCount === 0) run.advance(Run.stepSeconds)
  near(run.hitFlashSecondsLeft, 0.5)
  run.advance(0.25)
  near(run.hitFlashSecondsLeft, 0.25)
  run.pause()
  run.advance(100)
  near(run.hitFlashSecondsLeft, 0.25)
  run.resume()
  run.advance(0.25)
  assert.equal(run.hitFlashSecondsLeft, 0)
  near(run.resistanceSecondsLeft, 0.5)
})

test('another obstacle resets flash to 0.5 seconds but staying inside one does not', () => {
  const run = steadyRun({ course, speed: 10, obstaclePenalty: { resistance: 0, durationSeconds: 0.1 },
    obstacles: [{ id: 'long', distance: 10, lane: 3, length: 20 },
      { id: 'next', distance: 3, lane: 3, length: 0.01 }] })
  run.advance(Run.stepSeconds)
  near(run.hitFlashSecondsLeft, 0.5)
  run.advance(0.2)
  near(run.hitFlashSecondsLeft, 0.3)
  while (run.hitCount < 2) run.advance(Run.stepSeconds)
  near(run.hitFlashSecondsLeft, 0.5)
  run.advance(0.5)
  assert.equal(run.hitFlashSecondsLeft, 0)
})

test('swept collision respects membership on both sides of a midpoint inside a step', () => {
  for (const [distance, lane, hits] of [[1.01, 4, false], [1.04, 3, false], [1.04, 4, true], [1.01, 3, true]]) {
    const run = steadyRun({ course: createRectangleCourse(), speed: 10, laneMoveSeconds: 0.205,
      obstacles: [{ id: 'midpoint', distance, lane, length: 0.001 }] })
    run.moveLane(1)
    run.advance(13 * Run.stepSeconds)
    assert.equal(run.resistanceSecondsLeft > 0, hits, `distance=${distance}, lane=${lane}`)
  }
})

test('entering a lane sideways inside an obstacle interval causes one penalty only', () => {
  const run = steadyRun({ course, speed: 10,
    obstacles: [{ id: 'long', distance: 20, lane: 4, length: 40 }] })
  run.moveLane(1)
  run.advance(0.1)
  assert.equal(run.lane, 4)
  near(run.resistanceSecondsLeft, 0.25)
  run.advance(0.1)
  near(run.resistanceSecondsLeft, 0.15)
  run.advance(0.2)
  assert.equal(run.resistanceSecondsLeft, 0)
  assert.ok(run.distance < 40)
  run.advance(3)
  assert.ok(run.speed > 9.99 && run.speed < 10)
})

test('the exact midpoint at a step end belongs only to the destination lane', () => {
  for (const lane of [3, 4]) {
    const run = steadyRun({ course, speed: 120, laneMoveSeconds: 1 / 60,
      obstacles: [{ id: 'boundary', distance: 1.5, lane, length: 1 }] })
    run.moveLane(1)
    run.advance(Run.stepSeconds)
    assert.equal(run.lane, 4)
    near(run.distance, 1)
    assert.equal(run.resistanceSecondsLeft > 0, lane === 4)
  }
})

test('another obstacle refreshes duration without adding resistance or duration', () => {
  const make = distances => steadyRun({ course, speed: 10, driveAcceleration: 12,
    obstaclePenalty: { resistance: 6, durationSeconds: 1 },
    obstacles: distances.map((distance, i) => ({ id: String(i), distance, lane: 3, length: 0.01 })) })
  const single = make([0.1])
  const multiple = make([0.1, 0.4])
  single.advance(0.05)
  multiple.advance(0.05)
  near(single.speed, multiple.speed)
  assert.ok(multiple.resistanceSecondsLeft > single.resistanceSecondsLeft)
  assert.ok(multiple.resistanceSecondsLeft <= 1)
  const speed = multiple.speed
  multiple.advance(Run.stepSeconds)
  near(multiple.speed, speed + (12 * (1 - (speed / 10) ** 2) - 6) * Run.stepSeconds)
})

test('timed penalties freeze during pause and finish, and finish time includes slowdown', () => {
  const run = steadyRun({ course, speed: 10,
    obstacles: [{ id: 'start', distance: 1, lane: 3, length: 1 }] })
  run.advance(0.1)
  const remaining = run.resistanceSecondsLeft
  const speed = run.speed
  run.pause()
  run.advance(100)
  near(run.resistanceSecondsLeft, remaining)
  near(run.speed, speed)
  run.resume()
  run.advance(100)
  assert.equal(run.phase, 'finishing')
  assert.ok(run.elapsed > 48)
  const finalSpeed = run.speed
  run.advance(10)
  near(run.speed, finalSpeed)
})

test('obstacle distance wraps across the course seam and start/finish interval', () => {
  for (const startDistance of [course.length - 1, 1, -1]) {
    const run = steadyRun({ course, startDistance, speed: 10,
      obstacles: [{ id: 'seam', distance: 0, lane: 3, length: 4 }] })
    run.advance(Run.stepSeconds)
    near(run.resistanceSecondsLeft, 0.25)
    run.advance(100)
    assert.equal(run.phase, 'finishing')
    assert.equal(run.resistanceSecondsLeft, 0)
    assert.equal(run.speed, 0)
  }
})

test('obstacle results are independent of frame intervals, including repeated contacts', () => {
  const config = { course, speed: 16,
    obstacles: [0.1, 0.4, 10].map((distance, i) => ({ id: String(i), distance, lane: 3, length: 0.01 })) }
  const whole = steadyRun(config)
  const split = steadyRun(config)
  whole.advance(3)
  for (let i = 0; i < 432; i++) split.advance(1 / 144)
  near(whole.speed, split.speed)
  near(whole.distance, split.distance)
  near(whole.resistanceSecondsLeft, split.resistanceSecondsLeft)
})

test('curve obstacle intervals use centerline distance without lane correction', () => {
  for (const direction of ['left', 'right']) {
    for (const lane of [2, 4]) {
      const run = steadyRun({ course: createRectangleCourse(direction), startDistance: 90, speed: 10,
        obstacles: [{ id: 'curve', distance: 93, lane, length: 0.5 }] })
      run.moveLane(lane === 2 ? -1 : 1)
      while (run.resistanceSecondsLeft === 0 && run.distance < 4) run.advance(Run.stepSeconds)
      assert.ok(run.resistanceSecondsLeft > 0)
      assert.ok(run.distance >= 2.75 && run.distance < 2.75 + 0.12)
    }
  }
})

test('speed keeps approaching normal speed after crossing 99 percent without snapping', () => {
  const run = steadyRun({ course, speed: 10 })
  run.setObstacleResistance(6)
  run.advance(Run.stepSeconds)
  assert.ok(run.speed >= 9.9 && run.speed < 10)
  const beforeRecovery = run.speed
  run.setObstacleResistance(0)
  run.advance(Run.stepSeconds)
  assert.ok(run.speed > beforeRecovery && run.speed < 10)
  run.setObstacleResistance(24)
  run.advance(0.2)
  run.setObstacleResistance(0)
  run.advance(Run.stepSeconds)
  assert.ok(run.speed < 9.9)
  run.advance(3)
  assert.ok(run.speed > 9.99 && run.speed < 10)
})

test('above-normal speed decays consistently across frame intervals and freezes during pause', () => {
  const config = { course, speed: 10, initialSpeed: 15 }
  const whole = new Run(config)
  const split = new Run(config)
  whole.advance(0.5)
  for (let i = 0; i < 72; i++) split.advance(1 / 144)
  assert.ok(whole.speed > 10 && whole.speed < 15)
  assert.ok(whole.distance > 5)
  near(whole.speed, split.speed)
  near(whole.distance, split.distance)
  whole.pause()
  const speed = whole.speed
  const distance = whole.distance
  whole.advance(100)
  assert.equal(whole.speed, speed)
  assert.equal(whole.distance, distance)
})

test('invalid obstacle definitions and penalties are rejected', () => {
  const valid = { id: 'one', distance: 10, lane: 3, length: 2 }
  for (const invalid of [{ lane: 7 }, { lane: 0.5 }, { length: 0 }, { length: course.length }, { distance: NaN }, { id: '' }]) {
    assert.throws(() => steadyRun({ course, speed: 10, obstacles: [{ ...valid, ...invalid }] }))
  }
  assert.throws(() => steadyRun({ course, speed: 10, obstacles: [valid, valid] }))
  for (const obstaclePenalty of [{ resistance: -1, durationSeconds: 1 }, { resistance: 1, durationSeconds: 0 },
    { resistance: Infinity, durationSeconds: 1 }, { resistance: 1, durationSeconds: NaN }]) {
    assert.throws(() => steadyRun({ course, speed: 10, obstaclePenalty }))
  }
})

test('resistance changes current speed and removal recovers toward normal speed', () => {
  const run = steadyRun({ course, speed: 10, driveAcceleration: 12 })
  run.setObstacleResistance(24)
  run.advance(Run.stepSeconds)
  near(run.speed, 9.8)
  near(run.distance, 10 * Run.stepSeconds)
  run.setObstacleResistance(0)
  run.advance(Run.stepSeconds)
  near(run.speed, 9.8 + 12 * (1 - (9.8 / 10) ** 2) * Run.stepSeconds)
  run.advance(5)
  assert.ok(run.speed > 9.99 && run.speed <= 10)
})

test('curve and occupied lane only change progress, not current speed', () => {
  const rectangle = createRectangleCourse()
  const straight = steadyRun({ course: rectangle, speed: 10, startDistance: 20 })
  const bend = steadyRun({ course: rectangle, speed: 10, startDistance: 90 })
  for (const run of [straight, bend]) {
    run.moveLane(1)
    run.setObstacleResistance(20)
    run.advance(0.4)
  }
  near(straight.speed, bend.speed)
  assert.ok(bend.distance > straight.distance)
})

test('speed updates are independent of frame intervals and freeze during pause', () => {
  const run = steadyRun({ course, speed: 10 })
  const split = steadyRun({ course, speed: 10 })
  for (const state of [run, split]) state.setObstacleResistance(20)
  run.advance(0.5)
  for (let i = 0; i < 30; i++) split.advance(1 / 60)
  near(run.speed, split.speed)
  near(run.distance, split.distance)
  run.pause()
  const pausedSpeed = run.speed
  run.advance(100)
  near(run.speed, pausedSpeed)
  run.resume()
  for (const state of [run, split]) state.setObstacleResistance(0)
  run.advance(1)
  for (let i = 0; i < 144; i++) split.advance(1 / 144)
  near(run.speed, split.speed)
  near(run.distance, split.distance)
})

test('large resistance cannot reverse movement and speed can recover from zero', () => {
  const run = steadyRun({ course, speed: 10 })
  run.setObstacleResistance(10000)
  run.advance(0.1)
  assert.equal(run.speed, 0)
  assert.ok(Number.isFinite(run.distance))
  const stoppedDistance = run.distance
  run.advance(0.1)
  near(run.distance, stoppedDistance)
  run.setObstacleResistance(0)
  run.advance(0.1)
  assert.ok(run.speed > 0)
  assert.ok(run.distance > stoppedDistance)
})

test('acceleration is configurable and invalid coefficients are rejected', () => {
  for (const value of [0, -1, NaN, Infinity]) {
    assert.throws(() => steadyRun({ course, speed: 10, driveAcceleration: value }))
  }
  const run = steadyRun({ course, speed: 10 })
  for (const value of [-1, NaN, Infinity]) assert.throws(() => run.setObstacleResistance(value))
  const fast = steadyRun({ course, speed: 10, driveAcceleration: 48 })
  for (const state of [run, fast]) {
    state.setObstacleResistance(10000)
    state.advance(Run.stepSeconds)
    state.setObstacleResistance(0)
    state.advance(Run.stepSeconds)
  }
  near(fast.speed, run.speed * 2)
})

test('a full lap fixes its result at the same time across frame rates and keeps updating after the goal', () => {
  for (const delta of [1 / 30, 1 / 60, 1 / 144, 0.7, 31]) {
    const state = steadyRun({ speed: courseLength / 30, course })
    for (let i = 0; i < 5000 && state.phase === 'racing' && !state.isPaused; i++) {
      state.advance(delta)
    }
    assert.equal(state.phase, 'finishing')
    assert.equal(state.isPaused, false)
    near(state.elapsed, 30)
    assert.equal(state.distance, courseLength)
    state.advance(10)
    state.pause()
    state.resume()
    assert.equal(state.phase, 'finishing')
    near(state.elapsed, 30)
    assert.equal(state.distance, courseLength)
  }
})

test('resume preserves progress without adding the paused interval', () => {
  const run = steadyRun({ speed: 10, course })
  run.advance(2)
  run.pause()
  run.advance(100)
  run.resume()
  run.advance(1)
  assert.equal(run.phase, 'racing')
  assert.equal(run.isPaused, false)
  near(run.distance, 30)
  near(run.elapsed, 3)
})

test('paused runs do not accumulate elapsed time or distance', () => {
  const state = steadyRun({ speed: 10, course })
  assert.equal(state.isPaused, false)
  state.advance(1)
  state.pause()
  state.advance(600)
  assert.equal(state.phase, 'racing')
  assert.equal(state.isPaused, true)
  near(state.elapsed, 1)
  near(state.distance, 10)
  state.resume()
  assert.equal(state.phase, 'racing')
  assert.equal(state.isPaused, false)
})

test('fractional active time is carried into later fixed steps and excludes paused time', () => {
  const run = steadyRun({ course, speed: 10 })
  run.advance(0.003)
  assert.equal(run.elapsed, 0)
  assert.equal(run.distance, 0)
  run.pause()
  run.advance(100)
  run.resume()
  run.advance(0.005)
  assert.equal(run.elapsed, 0)
  run.advance(0.001)
  near(run.elapsed, 1 / 120)
  near(run.distance, 10 / 120)
})

test('lane movement shares pause and finish timing with forward progress', () => {
  const run = steadyRun({ speed: 10, course, laneMoveSeconds: 0.2 })
  run.moveLane(1)
  run.advance(0.05)
  const angle = run.laneAngle
  run.pause()
  run.moveLane(-1)
  run.advance(100)
  assert.equal(run.laneAngle, angle)
  assert.equal(run.targetLane, 4)
  run.resume()
  run.advance(0.15)
  near(run.laneAngle, Math.PI / 6)

  const finishCourse = createRectangleCourse()
  const finish = steadyRun({ speed: 10, course: finishCourse, startDistance: 40, laneMoveSeconds: 0.2 })
  finish.advance((finishCourse.length - 1) / 10)
  const remainingSeconds = (finishCourse.length - finish.distance) / 10
  finish.moveLane(1)
  finish.advance(1)
  assert.equal(finish.phase, 'finishing')
  near(finish.laneAngle, remainingSeconds / 0.2 * Math.PI / 6)
  finish.moveLane(1)
  finish.advance(1)
  assert.equal(finish.targetLane, 4)
  near(finish.laneAngle, remainingSeconds / 0.2 * Math.PI / 6)
})

test('lane changes on a straight do not reduce forward speed or alter move time', () => {
  const straightCourse = createRectangleCourse()
  const run = steadyRun({ course: straightCourse, speed: 10, startDistance: 40, laneMoveSeconds: 0.2 })
  run.moveLane(1)
  run.advance(0.1)
  near(run.distance, 1)
  near(run.laneAngle, Math.PI / 12)
  run.moveLane(1)
  run.advance(0.3)
  near(run.distance, 4)
  near(run.elapsed, 0.4)
  near(run.laneAngle, Math.PI / 3)
})

test('inner and outer laps approximate surface distances within two simulation steps', () => {
  for (const direction of ['right', 'left']) {
    const rectangle = createRectangleCourse(direction)
    const speed = rectangle.length / 30
    const bendSign = direction === 'right' ? 1 : -1
    for (const side of [-1, 0, 1]) {
      const run = steadyRun({ course: rectangle, speed, startDistance: 40 })
      if (side !== 0) for (let i = 0; i < 3; i++) run.moveLane(side)
      // All lane transitions finish on the initial straight, before any curve.
      run.advance(100)
      const surfaceLength = rectangle.length - bendSign * side * 2 * Math.PI * rectangle.config.pipeRadius
      assert.equal(run.phase, 'finishing')
      near(run.elapsed, surfaceLength / speed, Run.stepSeconds * 2)
      assert.equal(run.distance, rectangle.length)
      near(run.laneAngle, side * Math.PI / 2)
    }
  }
})

test('surface offset uses pipe radius, independently of player geometry or clearance', () => {
  for (const pipeRadius of [2, 7, 12]) {
    const rectangle = createRectangleCourse('right', pipeRadius)
    const speed = rectangle.length / 30
    const run = steadyRun({ course: rectangle, speed, startDistance: 40 })
    for (let i = 0; i < 3; i++) run.moveLane(1)
    run.advance(100)
    near(run.elapsed, (rectangle.length - 2 * Math.PI * pipeRadius) / speed, Run.stepSeconds * 2)
  }
})

test('curve speed follows occupied lane and changes at the midpoint, not at input or arrival', () => {
  for (const direction of ['right', 'left']) {
    const rectangle = createRectangleCourse(direction)
    const run = steadyRun({ course: rectangle, speed: 10, startDistance: 90, laneMoveSeconds: 0.2 })
    for (let i = 0; i < 3; i++) run.moveLane(1)
    assert.equal(run.targetLane, 6)
    run.advance(0.05)
    assert.equal(run.lane, 3)
    near(run.distance, 0.5)
    near(run.laneAngle, Math.PI / 24)
    run.advance(0.05)
    assert.equal(run.lane, 4)
    near(run.distance, 1)
    near(run.laneAngle, Math.PI / 12)
    const bend = (direction === 'right' ? 1 : -1) * 7 / 32
    const laneSpeed = 10 / (1 - bend * Math.sin(Math.PI / 6))
    run.advance(Run.stepSeconds)
    near(run.distance, 1 + laneSpeed * Run.stepSeconds)
    run.advance(0.1 - Run.stepSeconds)
    near(run.distance, 1 + laneSpeed * 0.1)
    near(run.laneAngle, Math.PI / 6)
  }
})

test('curve boundaries, lane arrivals, seam and finish give the same result at different frame rates', () => {
  const rectangle = createRectangleCourse()
  const config = { course: rectangle, speed: rectangle.length / 30, startDistance: 79.5, laneMoveSeconds: 0.2 }
  const reference = steadyRun(config)
  for (let i = 0; i < 3; i++) reference.moveLane(1)
  reference.advance(100)
  for (const frameTime of [1 / 30, 1 / 60, 1 / 144, 0.73]) {
    const run = steadyRun(config)
    for (let i = 0; i < 3; i++) run.moveLane(1)
    for (let i = 0; i < 10000 && run.phase === 'racing' && !run.isPaused; i++) run.advance(frameTime)
    assert.equal(run.phase, 'finishing')
    near(run.elapsed, reference.elapsed)
    assert.equal(run.distance, rectangle.length)
    near(run.laneAngle, Math.PI / 2)
  }
})

test('reversing a lane change preserves its time and frame-independent progress', () => {
  const rectangle = createRectangleCourse()
  const config = { course: rectangle, speed: 10, startDistance: 90, laneMoveSeconds: 0.2 }
  const large = steadyRun(config)
  const small = steadyRun(config)
  for (const run of [large, small]) {
    run.moveLane(1)
    run.advance(0.07)
    run.moveLane(-1)
  }
  large.advance(0.33)
  for (let i = 0; i < 33; i++) small.advance(0.01)
  near(large.laneAngle, 0)
  near(small.laneAngle, 0)
  near(small.distance, large.distance)
  near(large.elapsed, 0.4)
})

test('finish inside a curve clips both time and an unfinished lane change', () => {
  const circle = createCircleCourse(300)
  const run = steadyRun({ course: circle, speed: 10, laneMoveSeconds: 0.2 })
  run.advance((circle.length - 1) / 10)
  const before = run.elapsed
  run.moveLane(1)
  run.advance(10)
  const movingTime = run.elapsed - before
  assert.equal(run.phase, 'finishing')
  assert.ok(movingTime > 0 && movingTime <= 0.1 + Run.stepSeconds)
  near(run.laneAngle, movingTime / 0.2 * Math.PI / 6)
  // The player occupies the middle lane until the halfway point of this hop.
  near(movingTime, 0.1)
  const finalAngle = run.laneAngle
  run.advance(100)
  assert.equal(run.laneAngle, finalAngle)
})

// Enter the finishing phase through real race updates, without copying Player state.
function finishedRun(lane = 3) {
  const run = steadyRun({ course: createCircleCourse(80), speed: 10 })
  for (let i = 0; i < Math.abs(lane - 3); i++) run.moveLane(lane > 3 ? 1 : -1)
  while (run.phase === 'racing') run.advance(Run.stepSeconds)
  return run
}

test('post-goal braking stops at constant deceleration and leaves race records unchanged', () => {
  const run = finishedRun()
  const player = run.player
  const time = run.elapsed
  const distance = run.viewDistance
  const speed = run.speed
  const hits = run.hitCount
  const angle = run.laneAngle
  run.moveLane(1)
  run.advance(0.5)
  near(run.speed, speed - 2.5)
  assert.equal(run.player, player)
  near(run.elapsed, time)
  assert.equal(run.distance, 80)
  assert.equal(run.hitCount, hits)
  assert.equal(run.laneAngle, angle)
  run.advance(1.5)
  assert.equal(run.speed, 0)
  near(run.viewDistance - distance, speed * speed / 10, speed / 120 + 1e-8)
  const stopped = run.viewDistance
  run.advance(1)
  assert.equal(run.viewDistance, stopped)
})

test('a step crossing the goal has the same post-goal result across frame intervals', () => {
  const config = { course: createCircleCourse(80.03), speed: 10 }
  const whole = steadyRun(config)
  const split = steadyRun(config)
  whole.advance(9)
  for (let i = 0; i < 1296; i++) split.advance(1 / 144)
  assert.equal(whole.phase, 'finishing')
  near(whole.elapsed, 8.003)
  near(whole.speed, split.speed)
  near(whole.viewDistance, split.viewDistance)
  near(whole.elapsed, split.elapsed)
  assert.ok(whole.viewDistance > whole.distance)
})

test('curve correction affects post-goal distance, while braking acts only on speed', () => {
  const inner = finishedRun(4)
  const outer = finishedRun(2)
  const innerBefore = inner.viewDistance
  const outerBefore = outer.viewDistance
  const innerSpeed = inner.speed
  const outerSpeed = outer.speed
  inner.advance(0.5)
  outer.advance(0.5)
  near(inner.speed, innerSpeed - 2.5)
  near(outer.speed, outerSpeed - 2.5)
  assert.ok(inner.viewDistance - innerBefore > outer.viewDistance - outerBefore)
})

test('run keeps updating Player after stopping and after the flash expires', () => {
  const run = finishedRun()
  run.advance(2)
  const player = run.player
  let updates = 0
  const advance = player.advanceAfterFinish.bind(player)
  player.advanceAfterFinish = (...args) => { updates++; advance(...args) }
  player.hit()
  run.advance(0.5)
  assert.equal(player.isHitFlashing, false)
  assert.equal(updates, 60)
  const distance = run.viewDistance
  run.advance(0.25)
  assert.equal(updates, 90)
  assert.equal(run.viewDistance, distance)
  run.advance(1 / 240)
  assert.equal(updates, 90)
  run.advance(1 / 240)
  assert.equal(updates, 91)
})

test('boost gates detect high-speed sweeps in their lane and start acceleration once per run', () => {
  for (const lane of [3, 4]) {
    const run = steadyRun({ course, speed: 240, boostGates: [{ id: 'thin', distance: 1, lane, length: 0.01 }] })
    run.advance(Run.stepSeconds)
    assert.equal(run.boostCount, lane === 3 ? 1 : 0)
    near(run.speed, 240)
    assert.equal(run.player.boostSecondsLeft, lane === 3 ? 1 : 0)
    assert.equal(run.hitCount, 0)
    assert.equal(run.hitFlashSecondsLeft, 0)
  }
  const run = steadyRun({ course, speed: 10, boostGates: [{ id: 'long', distance: 10, lane: 3, length: 20 }] })
  run.advance(Run.stepSeconds)
  assert.equal(run.speed, 10)
  assert.equal(run.player.boostSecondsLeft, 1)
  run.advance(0.2)
  assert.equal(run.boostCount, 1)
  assert.ok(run.speed > 10 && run.speed < 20)
})

test('boost gates use swept membership and allow sideways entry at the lane midpoint', () => {
  for (const [distance, lane, boosts] of [[1.01, 4, 0], [1.04, 3, 0], [1.04, 4, 1], [1.01, 3, 1]]) {
    const run = steadyRun({ course: createRectangleCourse(), speed: 10, laneMoveSeconds: 0.205,
      boostGates: [{ id: 'midpoint', distance, lane, length: 0.001 }] })
    run.moveLane(1)
    run.advance(13 * Run.stepSeconds)
    assert.equal(run.boostCount, boosts, `distance=${distance}, lane=${lane}`)
  }
  const run = steadyRun({ course, speed: 120, laneMoveSeconds: 1 / 60,
    boostGates: [{ id: 'side', distance: 1.5, lane: 4, length: 1 }] })
  run.moveLane(1)
  run.advance(Run.stepSeconds)
  assert.equal(run.lane, 4)
  assert.equal(run.boostCount, 1)
})

test('boost ranges wrap with the course and use centerline lengths in either curve direction', () => {
  for (const startDistance of [course.length - 1, 1, -1]) {
    const run = steadyRun({ course, startDistance, speed: 10,
      boostGates: [{ id: 'seam', distance: 0, lane: 3, length: 4 }] })
    run.advance(0.5)
    assert.equal(run.boostCount, 1)
  }
  for (const direction of ['left', 'right']) {
    for (const lane of [2, 4]) {
      const run = steadyRun({ course: createRectangleCourse(direction), startDistance: 90, speed: 10,
        boostGates: [{ id: 'curve', distance: 93, lane, length: 0.5 }] })
      run.moveLane(lane === 2 ? -1 : 1)
      while (run.boostCount === 0 && run.distance < 4) run.advance(Run.stepSeconds)
      assert.equal(run.boostCount, 1)
      assert.ok(run.distance >= 2.75 && run.distance < 2.75 + 0.12)
    }
  }
})

test('boosts are frame independent, pause with the run and cannot activate after finishing', () => {
  const config = { course, speed: 16,
    boostGates: [0.1, 0.4, 10].map((distance, i) => ({ id: String(i), distance, lane: 3, length: 0.01 })) }
  const whole = steadyRun(config)
  const split = steadyRun(config)
  whole.advance(3)
  for (let i = 0; i < 432; i++) split.advance(1 / 144)
  assert.equal(whole.boostCount, 3)
  near(whole.speed, split.speed)
  near(whole.distance, split.distance)
  whole.pause()
  const speed = whole.speed
  const distance = whole.distance
  whole.advance(100)
  assert.equal(whole.speed, speed)
  assert.equal(whole.distance, distance)
  const missed = steadyRun({ course: createCircleCourse(80), speed: 10,
    boostGates: [{ id: 'missed', distance: 2, lane: 3, length: 0.1 }] })
  missed.moveLane(1)
  missed.advance(0.5)
  missed.moveLane(-1)
  missed.advance(8)
  assert.equal(missed.phase, 'finishing')
  assert.equal(missed.boostCount, 0)
  missed.advance(10)
  assert.equal(missed.boostCount, 0)
})

test('boost gate definitions require valid unique IDs, finite distances, lanes and lengths', () => {
  const valid = { id: 'one', distance: 10, lane: 3, length: 2 }
  for (const invalid of [{ id: '' }, { distance: NaN }, { lane: 7 }, { lane: -1 }, { lane: 0.5 }, { length: 0 }, { length: course.length }]) {
    assert.throws(() => steadyRun({ course, speed: 10, boostGates: [{ ...valid, ...invalid }] }))
  }
  assert.throws(() => steadyRun({ course, speed: 10, boostGates: [valid, valid] }))
})
