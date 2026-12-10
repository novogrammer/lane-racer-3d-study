import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LaneMovement } from '../src/LaneMovement.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)
const laneAngle = Math.PI / 6

test('movement starts at the bottom and switches membership at the spatial midpoint', () => {
  for (const direction of [-1, 1]) {
    const movement = new LaneMovement(0.2)
    assert.equal(movement.lane, 3)
    assert.equal(movement.targetLane, 3)
    assert.equal(movement.angle, 0)
    movement.move(direction)
    movement.advance(0.099)
    assert.equal(movement.lane, 3)
    movement.advance(0.001)
    assert.equal(movement.lane, 3 + direction)
    near(movement.angle, direction * laneAngle / 2)
    movement.advance(0.1)
    near(movement.angle, direction * laneAngle)
  }
})

test('additional inputs change the target without making movement faster', () => {
  const movement = new LaneMovement(0.2)
  movement.move(1)
  movement.advance(0.05)
  near(movement.angle, laneAngle / 4)
  movement.move(1)
  assert.equal(movement.targetLane, 5)
  movement.advance(0.15)
  near(movement.angle, laneAngle)
  movement.advance(0.1)
  near(movement.angle, laneAngle * 1.5)
  movement.advance(0.1)
  near(movement.angle, laneAngle * 2)
})

test('right twice then left once changes the target to only one lane right', () => {
  const movement = new LaneMovement(0.2)
  movement.move(1)
  movement.move(1)
  movement.move(-1)
  assert.equal(movement.targetLane, 4)
  movement.advance(0.2)
  near(movement.angle, laneAngle)
  movement.advance(1)
  near(movement.angle, laneAngle)
})

test('reversal completes the current lane before moving toward the latest target', () => {
  const movement = new LaneMovement(0.2)
  movement.move(1)
  movement.advance(0.05)
  movement.move(-1)
  assert.equal(movement.targetLane, 3)
  movement.advance(0.05)
  near(movement.angle, laneAngle / 2)
  assert.equal(movement.lane, 4)
  movement.advance(0.1)
  near(movement.angle, laneAngle)
  movement.advance(0.1)
  near(movement.angle, laneAngle / 2)
  assert.equal(movement.lane, 3)
  movement.advance(0.1)
  near(movement.angle, 0)
})

test('targets clamp at both edges without accumulating out-of-bounds input', () => {
  for (const direction of [-1, 1]) {
    const movement = new LaneMovement(0.2)
    for (let i = 0; i < 20; i++) movement.move(direction)
    assert.equal(movement.targetLane, direction === 1 ? 6 : 0)
    movement.advance(10)
    near(movement.angle, direction * Math.PI / 2)
    movement.move(-direction)
    assert.equal(movement.targetLane, direction === 1 ? 5 : 1)
    movement.advance(0.2)
    near(movement.angle, direction * Math.PI / 3)
  }
})

test('large and subdivided time steps reach the same position', () => {
  const large = new LaneMovement(0.2)
  const small = new LaneMovement(0.2)
  for (const movement of [large, small]) for (let i = 0; i < 3; i++) movement.move(1)
  large.advance(0.53)
  for (let i = 0; i < 53; i++) small.advance(0.01)
  near(small.angle, large.angle)
  assert.equal(small.lane, large.lane)
})

test('a zero lane movement duration is rejected', () => {
  assert.throws(() => new LaneMovement(0))
})

test('floating point rounding at an arrival does not leave a zero-time pending hop', () => {
  const movement = new LaneMovement(0.2)
  movement.move(1)
  movement.advance(0.2 - Number.EPSILON / 8)
  movement.advance(Number.EPSILON / 10)
  near(movement.angle, Math.PI / 6)
  movement.move(-1)
  movement.advance(0.2)
  near(movement.angle, 0)
})

test('transition describes the active hop through extra input, arrival and reversal', () => {
  const movement = new LaneMovement(0.2)
  assert.equal(movement.transition, undefined)
  movement.move(1)
  movement.advance(0.05)
  assert.deepEqual(movement.transition, { direction: 1, progress: 0.25 })
  movement.move(-1)
  assert.deepEqual(movement.transition, { direction: 1, progress: 0.25 })
  movement.advance(0.15)
  assert.equal(movement.transition, undefined)
  movement.advance(0.1)
  assert.deepEqual(movement.transition, { direction: -1, progress: 0.5 })
  movement.advance(0.1)
  assert.equal(movement.transition, undefined)
})
