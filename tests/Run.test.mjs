import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Run } from '../src/Run.ts'

const courseLength = 480
const near = (actual, expected, tolerance = 1e-8) => assert.ok(
  Math.abs(actual - expected) < tolerance,
  `${actual} != ${expected}`,
)

test('a full lap stops at the finish with the same time at different frame rates', () => {
  for (const delta of [1 / 30, 1 / 60, 1 / 144, 0.7, 31]) {
    const state = new Run({ speed: courseLength / 30, courseLength: courseLength })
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
  const run = new Run({ speed: 10, courseLength })
  run.advance(2)
  run.pause()
  run.advance(100)
  run.resume()
  run.advance(1)
  assert.equal(run.status, 'running')
  assert.equal(run.distance, 30)
  assert.equal(run.elapsed, 3)
})

test('paused runs do not accumulate elapsed time or distance', () => {
  const state = new Run({ speed: 10, courseLength: courseLength })
  state.advance(1)
  state.pause()
  state.advance(600)
  assert.equal(state.status, 'paused')
  assert.equal(state.elapsed, 1)
  assert.equal(state.distance, 10)
})
