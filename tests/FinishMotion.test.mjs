import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Player } from '../src/Player.ts'
import { FinishMotion } from '../src/FinishMotion.ts'
import { createCircleCourse } from './fixtures/Courses.mjs'

const course = createCircleCourse(300)
const near = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)
const createMotion = (config = {}) => {
  const { speed = 10, lane = 3, ...rest } = config
  const player = new Player({ speed, initialSpeed: speed })
  for (let i = 0; i < Math.abs(lane - 3); i++) player.moveLane(lane > 3 ? 1 : -1)
  player.advanceDriving(Math.abs(lane - 3) * 0.2)
  return new FinishMotion({ course, startDistance: 0, distance: 300, player, deceleration: 5, ...rest })
}

test('constant braking stops full speed in two seconds and half speed in one second', () => {
  for (const speed of [10, 5]) {
    const motion = createMotion({ speed })
    motion.advance(0.5)
    near(motion.speed, speed - 2.5)
    motion.advance(speed / 5 - 0.5)
    assert.equal(motion.speed, 0)
    // Fixed-step distance integration allows up to one step of error.
    near(motion.distance - 300, speed * speed / 10, speed / 120 + 1e-8)
    const stoppedDistance = motion.distance
    motion.advance(100)
    assert.equal(motion.distance, stoppedDistance)
    assert.equal(motion.speed, 0)
  }
})

test('finish motion keeps fixed-step results across frame rates and clips the final stop step', () => {
  for (const delta of [1 / 30, 1 / 144, 0.7]) {
    const motion = createMotion({ speed: 6.1 })
    const whole = createMotion({ speed: 6.1 })
    whole.advance(3)
    for (let i = 0; i < 1000 && motion.speed > 0; i++) motion.advance(delta)
    assert.equal(motion.speed, 0)
    near(motion.distance, whole.distance)
  }
})

test('curve correction changes distance but not braking acceleration', () => {
  const inner = createMotion({ lane: 4 })
  const outer = createMotion({ lane: 2 })
  inner.advance(0.5)
  outer.advance(0.5)
  near(inner.speed, 7.5)
  near(outer.speed, 7.5)
  assert.ok(inner.distance > outer.distance)
})

test('player keeps receiving fixed updates after stopping and after the flash expires', () => {
  const player = new Player({ speed: 10, initialSpeed: 0 })
  const motion = createMotion({ player })
  let updates = 0
  const advance = player.advanceAfterFinish.bind(player)
  player.advanceAfterFinish = (...args) => { updates++; advance(...args) }
  player.hit()
  motion.advance(0.5)
  assert.equal(player.isHitFlashing, false)
  assert.equal(updates, 60)
  const distance = motion.distance
  motion.advance(0.25)
  assert.equal(updates, 90)
  assert.equal(motion.distance, distance)
  assert.equal(player.speed, 0)
  motion.advance(1 / 240)
  assert.equal(updates, 90)
  motion.advance(1 / 240)
  assert.equal(updates, 91)
})
