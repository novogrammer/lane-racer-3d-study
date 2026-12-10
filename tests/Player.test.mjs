import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Player } from '../src/Player.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test('player owns startup acceleration and lane movement without a race or renderer', () => {
  const player = new Player({ speed: 10, laneMoveSeconds: 0.2 })
  assert.equal(player.speed, 0)
  assert.equal(player.isHitFlashing, false)
  player.moveLane(1)
  player.moveLane(1)
  player.advanceDriving(0.1)
  assert.equal(player.targetLane, 5)
  assert.equal(player.lane, 4)
  near(player.laneAngle, Math.PI / 12)
  near(player.speed, 2.4)
  assert.equal(player.isHitFlashing, false)
})

test('player contact resets resistance and flash while their durations remain independent', () => {
  const player = new Player({ speed: 10, initialSpeed: 10,
    obstaclePenalty: { resistance: 10, durationSeconds: 1 } })
  player.hit()
  for (let i = 0; i < 30; i++) player.advanceDriving(1 / 120)
  near(player.resistanceSecondsLeft, 0.75)
  near(player.hitFlashSecondsLeft, 0.25)
  player.hit()
  near(player.resistanceSecondsLeft, 1)
  near(player.hitFlashSecondsLeft, 0.5)
  for (let i = 0; i < 60; i++) player.advanceDriving(1 / 120)
  assert.equal(player.isHitFlashing, false)
  near(player.resistanceSecondsLeft, 0.5)
})

test('the same player brakes after finishing, keeps lane movement frozen and expires its flash after stopping', () => {
  const player = new Player({ speed: 10, initialSpeed: 10 })
  player.moveLane(1)
  player.advanceDriving(0.05)
  const angle = player.laneAngle
  player.hit()
  player.advanceAfterFinish(0.1, 100)
  assert.equal(player.speed, 0)
  assert.equal(player.laneAngle, angle)
  near(player.hitFlashSecondsLeft, 0.4)
  player.advanceAfterFinish(0.4, 100)
  assert.equal(player.speed, 0)
  assert.equal(player.isHitFlashing, false)
  assert.equal(player.laneAngle, angle)
})


test('constant finish deceleration stops full speed in two seconds and half speed in one', () => {
  for (const speed of [10, 5]) {
    const player = new Player({ speed: 10, initialSpeed: speed })
    for (let i = 0; i < speed / 5 * 120; i++) player.advanceAfterFinish(1 / 120, 5)
    assert.equal(player.speed, 0)
  }
})

test('the same driving equation approaches normal speed from either side without a cap or snap', () => {
  for (const initialSpeed of [9.95, 10, 10.05, 15]) {
    const player = new Player({ speed: 10, initialSpeed, driveAcceleration: 24 })
    for (let step = 0; step < 120; step++) {
      const previousSpeed = player.speed
      player.advanceDriving(1 / 120)
      if (initialSpeed < 10) {
        assert.ok(player.speed > previousSpeed && player.speed < 10)
      } else if (initialSpeed > 10) {
        assert.ok(player.speed < previousSpeed && player.speed > 10)
      } else {
        assert.equal(player.speed, 10)
      }
    }
    assert.ok(Math.abs(player.speed - 10) < Math.abs(initialSpeed - 10) || initialSpeed === 10)
  }
})

test('boost changes driving force for one second, then returns to normal driving', () => {
  const player = new Player({ speed: 20, initialSpeed: 20, driveAcceleration: 24 })
  player.boost()
  assert.equal(player.speed, 20)
  assert.equal(player.boostSecondsLeft, 1)
  for (let i = 0; i < 120; i++) player.advanceDriving(1 / 120)
  assert.equal(player.boostSecondsLeft, 0)
  assert.ok(player.speed > 39 && player.speed < 40)
  const peak = player.speed
  player.advanceDriving(1 / 120)
  assert.ok(player.speed < peak && player.speed > 20)
})

test('boost equilibrium is twice normal speed and resistance stays additive', () => {
  const equilibrium = new Player({ speed: 10, initialSpeed: 20 })
  equilibrium.boost()
  equilibrium.advanceDriving(0.1)
  near(equilibrium.speed, 20)
  const player = new Player({ speed: 10, initialSpeed: 10,
    obstaclePenalty: { resistance: 6, durationSeconds: 0.5 } })
  player.hit()
  player.boost()
  assert.equal(player.speed, 10)
  player.advanceDriving(1 / 120)
  near(player.speed, 10 + (24 * 3 - 6) / 120)
  near(player.hitFlashSecondsLeft, 0.5 - 1 / 120)
  near(player.resistanceSecondsLeft, 0.5 - 1 / 120)
})

test('boost adds acceleration only for its remaining duration when an update crosses expiry', () => {
  const normalSpeed = 10
  const acceleration = 24
  const boostMultiplier = 2
  const remainingBoostSeconds = 0.01
  const player = new Player({ speed: normalSpeed, initialSpeed: normalSpeed,
    driveAcceleration: acceleration, boostSpeedMultiplier: boostMultiplier,
    boostDurationSeconds: remainingBoostSeconds })
  player.boost()
  player.advanceDriving(0.02)
  // At normal speed, normal driving and resistance balance; only the extra boost acts.
  const extraAcceleration = acceleration * (boostMultiplier ** 2 - 1)
  near(player.speed, normalSpeed + extraAcceleration * remainingBoostSeconds)
  assert.equal(player.boostSecondsLeft, 0)
})

test('another boost refreshes its duration without stacking acceleration or adding time', () => {
  const once = new Player({ speed: 10, initialSpeed: 10 })
  const twice = new Player({ speed: 10, initialSpeed: 10 })
  once.boost()
  twice.boost()
  twice.boost()
  for (const player of [once, twice]) for (let step = 0; step < 30; step++) player.advanceDriving(1 / 120)
  near(once.speed, twice.speed)
  twice.boost()
  assert.equal(twice.boostSecondsLeft, 1)
})

test('an active boost expires after finishing while speed follows only the finish deceleration', () => {
  const initialSpeed = 20
  const deceleration = 5
  const elapsed = 1
  const player = new Player({ speed: 10, initialSpeed })
  player.boost()
  player.advanceAfterFinish(elapsed, deceleration)
  near(player.speed, initialSpeed - deceleration * elapsed)
  assert.equal(player.boostSecondsLeft, 0)
})

test('boost equilibrium speed and duration are configurable and must be valid', () => {
  const tuned = new Player({ speed: 10, initialSpeed: 10, boostSpeedMultiplier: 2.5, boostDurationSeconds: 0.5 })
  tuned.boost()
  tuned.advanceDriving(1 / 120)
  near(tuned.speed, 10 + 24 * 5.25 / 120)
  near(tuned.boostSecondsLeft, 0.5 - 1 / 120)
  for (const boostSpeedMultiplier of [0, 1, -1, NaN, Infinity]) {
    assert.throws(() => new Player({ speed: 10, boostSpeedMultiplier }))
  }
  for (const boostDurationSeconds of [0, -1, NaN, Infinity]) {
    assert.throws(() => new Player({ speed: 10, boostDurationSeconds }))
  }
})
