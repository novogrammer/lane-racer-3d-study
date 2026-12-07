import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Player } from '../src/Player.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)

test('player owns startup acceleration and lane movement without a race or renderer', () => {
  const player = new Player({ speed: 10, laneMoveSeconds: 0.2 })
  assert.equal(player.speed, 0)
  assert.equal(player.isSlowed, false)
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
  assert.equal(player.isSlowed, true)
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
