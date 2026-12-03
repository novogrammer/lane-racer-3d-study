import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Run } from '../src/Run.ts'
import { createCircleCourse, createRectangleCourse } from './fixtures/Courses.mjs'

const course = createCircleCourse(480)
const courseLength = course.length
const near = (actual, expected, tolerance = 1e-8) => assert.ok(
  Math.abs(actual - expected) < tolerance,
  `${actual} != ${expected}`,
)

test('a full lap stops at the finish with the same time at different frame rates', () => {
  for (const delta of [1 / 30, 1 / 60, 1 / 144, 0.7, 31]) {
    const state = new Run({ speed: courseLength / 30, course })
    for (let i = 0; i < 5000 && state.status === 'running'; i++) {
      state.advance(delta)
    }
    assert.equal(state.status, 'finished')
    near(state.elapsed, 30)
    assert.equal(state.distance, courseLength)
    state.advance(10)
    state.pause()
    state.resume()
    assert.equal(state.status, 'finished')
    near(state.elapsed, 30)
    assert.equal(state.distance, courseLength)
  }
})

test('resume preserves progress without adding the paused interval', () => {
  const run = new Run({ speed: 10, course })
  run.advance(2)
  run.pause()
  run.advance(100)
  run.resume()
  run.advance(1)
  assert.equal(run.status, 'running')
  near(run.distance, 30)
  near(run.elapsed, 3)
})

test('paused runs do not accumulate elapsed time or distance', () => {
  const state = new Run({ speed: 10, course })
  state.advance(1)
  state.pause()
  state.advance(600)
  assert.equal(state.status, 'paused')
  near(state.elapsed, 1)
  near(state.distance, 10)
})

test('fractional active time is carried into later fixed steps and excludes paused time', () => {
  const run = new Run({ course, speed: 10 })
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
  const run = new Run({ speed: 10, course, laneMoveSeconds: 0.2 })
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
  const finish = new Run({ speed: 10, course: finishCourse, startDistance: 40, laneMoveSeconds: 0.2 })
  finish.advance((finishCourse.length - 1) / 10)
  const remainingSeconds = (finishCourse.length - finish.distance) / 10
  finish.moveLane(1)
  finish.advance(1)
  assert.equal(finish.status, 'finished')
  near(finish.laneAngle, remainingSeconds / 0.2 * Math.PI / 6)
  finish.moveLane(1)
  finish.advance(1)
  assert.equal(finish.targetLane, 4)
  near(finish.laneAngle, remainingSeconds / 0.2 * Math.PI / 6)
})

test('lane changes on a straight do not reduce forward speed or alter move time', () => {
  const straightCourse = createRectangleCourse()
  const run = new Run({ course: straightCourse, speed: 10, startDistance: 40, laneMoveSeconds: 0.2 })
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
      const run = new Run({ course: rectangle, speed, startDistance: 40 })
      if (side !== 0) for (let i = 0; i < 3; i++) run.moveLane(side)
      // All lane transitions finish on the initial straight, before any curve.
      run.advance(100)
      const surfaceLength = rectangle.length - bendSign * side * 2 * Math.PI * rectangle.config.pipeRadius
      assert.equal(run.status, 'finished')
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
    const run = new Run({ course: rectangle, speed, startDistance: 40 })
    for (let i = 0; i < 3; i++) run.moveLane(1)
    run.advance(100)
    near(run.elapsed, (rectangle.length - 2 * Math.PI * pipeRadius) / speed, Run.stepSeconds * 2)
  }
})

test('curve speed follows occupied lane and changes at the midpoint, not at input or arrival', () => {
  for (const direction of ['right', 'left']) {
    const rectangle = createRectangleCourse(direction)
    const run = new Run({ course: rectangle, speed: 10, startDistance: 90, laneMoveSeconds: 0.2 })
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
  const reference = new Run(config)
  for (let i = 0; i < 3; i++) reference.moveLane(1)
  reference.advance(100)
  for (const frameTime of [1 / 30, 1 / 60, 1 / 144, 0.73]) {
    const run = new Run(config)
    for (let i = 0; i < 3; i++) run.moveLane(1)
    for (let i = 0; i < 10000 && run.status === 'running'; i++) run.advance(frameTime)
    assert.equal(run.status, 'finished')
    near(run.elapsed, reference.elapsed)
    assert.equal(run.distance, rectangle.length)
    near(run.laneAngle, Math.PI / 2)
  }
})

test('reversing a lane change preserves its time and frame-independent progress', () => {
  const rectangle = createRectangleCourse()
  const config = { course: rectangle, speed: 10, startDistance: 90, laneMoveSeconds: 0.2 }
  const large = new Run(config)
  const small = new Run(config)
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
  const run = new Run({ course: circle, speed: 10, laneMoveSeconds: 0.2 })
  run.advance((circle.length - 1) / 10)
  const before = run.elapsed
  run.moveLane(1)
  run.advance(10)
  const movingTime = run.elapsed - before
  assert.equal(run.status, 'finished')
  assert.ok(movingTime > 0 && movingTime <= 0.1 + Run.stepSeconds)
  near(run.laneAngle, movingTime / 0.2 * Math.PI / 6)
  // The player occupies the middle lane until the halfway point of this hop.
  near(movingTime, 0.1)
  const finalAngle = run.laneAngle
  run.advance(100)
  assert.equal(run.laneAngle, finalAngle)
})
