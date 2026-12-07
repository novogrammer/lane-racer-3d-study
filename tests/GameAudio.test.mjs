import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GameAudio } from '../src/GameAudio.ts'
import { GameSession } from '../src/GameSession.ts'
import { createCircleCourse } from './fixtures/Courses.mjs'

class FakeAudioContext {
  currentTime = 10
  destination = {}
  state = 'suspended'
  sources = []
  gains = []
  resumes = 0
  suspends = 0
  closes = 0
  async resume() { this.state = 'running'; this.resumes++ }
  async suspend() { this.state = 'suspended'; this.suspends++ }
  async close() { this.state = 'closed'; this.closes++ }
  async decodeAudioData(bytes) {
    const clip = new Uint8Array(bytes)[0]
    return { clip, duration: [4, 8, 3][clip] }
  }
  createBufferSource() {
    const source = { loop: false, starts: [], stops: [], disconnected: false,
      connect(output) { this.output = output },
      disconnect() { this.disconnected = true },
      start(...args) { this.starts.push(args) },
      stop(when) { this.stops.push(when) },
    }
    this.sources.push(source)
    return source
  }
  createGain() {
    const node = { gain: { value: 1, events: [],
      setValueAtTime(value, when) { this.events.push(['set', value, when]) },
      linearRampToValueAtTime(value, when) { this.events.push(['ramp', value, when]) },
    }, connect(output) { this.output = output }, disconnect() { this.disconnected = true } }
    this.gains.push(node)
    return node
  }
}

async function setup(t) {
  const originalFetch = globalThis.fetch
  const urls = { count: 'count.mp3', bgm: 'bgm-loop.mp3', goal: 'goal.mp3' }
  globalThis.fetch = async url => ({ ok: true,
    arrayBuffer: async () => Uint8Array.of(Object.values(urls).indexOf(url)).buffer })
  t.after(() => { globalThis.fetch = originalFetch })
  const context = new FakeAudioContext()
  const audio = new GameAudio(urls, context)
  await audio.load()
  t.after(() => audio.dispose())
  const session = new GameSession({ course: createCircleCourse(80), speed: 10, initialSpeed: 10 })
  session.setReady()
  return { audio, context, session }
}

test('count clip starts on Start and full-volume loop is scheduled exactly three seconds later', async t => {
  const { audio, context, session } = await setup(t)
  audio.sync(session)
  assert.equal(context.sources.length, 0)
  session.begin()
  audio.sync(session)
  const [count, bgm] = context.sources
  assert.equal(context.resumes, 1)
  assert.equal(count.buffer.clip, 0)
  assert.deepEqual(count.starts, [[10, 0]])
  assert.equal(count.output, context.destination)
  assert.equal(bgm.buffer.clip, 1)
  assert.equal(bgm.loop, true)
  assert.deepEqual(bgm.starts, [[13, 0]])
  assert.equal(context.gains[0].gain.value, 1)
  session.advance(3)
  audio.sync(session)
  audio.sync(session)
  assert.equal(context.sources.length, 2)
})

test('countdown and race pauses suspend the audio clock and resume without restarting sources', async t => {
  const { audio, context, session } = await setup(t)
  session.begin()
  audio.sync(session)
  session.advance(1.25)
  session.pause()
  audio.sync(session)
  audio.sync(session)
  assert.equal(context.state, 'suspended')
  assert.equal(context.suspends, 1)
  session.resume()
  audio.sync(session)
  assert.equal(context.state, 'running')
  assert.equal(context.sources.length, 2)
  session.advance(2)
  for (const [visible, portrait] of [[false, false], [true, true]]) {
    session.setEnvironment(visible, portrait)
    audio.sync(session)
    assert.equal(context.state, 'suspended')
    session.setEnvironment(true, false)
    audio.sync(session)
    assert.equal(context.state, 'suspended', 'returning to the game does not bypass Resume')
    session.resume()
    audio.sync(session)
    assert.equal(context.state, 'running')
  }
  assert.equal(context.sources.length, 2)
})

test('goal plays once, only BGM fades over two seconds, and title resets the next play', async t => {
  const { audio, context, session } = await setup(t)
  session.begin()
  audio.sync(session)
  const bgm = context.sources[1]
  session.advance(12)
  assert.equal(session.phase, 'result')
  context.currentTime = 21
  audio.sync(session)
  audio.sync(session)
  const goal = context.sources[2]
  assert.equal(goal.buffer.clip, 2)
  assert.deepEqual(goal.starts, [[21, 0]])
  assert.equal(goal.output, context.destination)
  assert.deepEqual(context.gains[0].gain.events, [['set', 1, 21], ['ramp', 0, 23]])
  assert.deepEqual(bgm.stops, [23])
  assert.deepEqual(goal.stops, [])
  session.advance(100)
  audio.sync(session)
  assert.equal(session.speed, 0)
  assert.equal(context.state, 'running', 'audio tails continue after the car stops')
  session.setEnvironment(false, false)
  audio.sync(session)
  assert.equal(context.state, 'suspended')
  session.setEnvironment(true, false)
  audio.sync(session)
  assert.equal(context.state, 'running')
  assert.equal(context.sources.length, 3)
  session.returnToTitle()
  audio.sync(session)
  for (const source of context.sources) {
    assert.equal(source.stops.at(-1), undefined)
    assert.equal(source.disconnected, true)
  }
  assert.equal(context.gains[0].disconnected, true)
  session.begin()
  context.currentTime = 30
  audio.sync(session)
  assert.deepEqual(context.sources[3].starts, [[30, 0]])
  assert.deepEqual(context.sources[4].starts, [[33, 0]])
  await audio.dispose()
  await audio.dispose()
  assert.equal(context.closes, 1)
})

test('late synchronization seeks into count and keeps GO scheduling aligned with remaining countdown', async t => {
  const { audio, context, session } = await setup(t)
  session.begin()
  session.advance(1.25)
  audio.sync(session)
  assert.deepEqual(context.sources[0].starts, [[10, 1.25]])
  assert.deepEqual(context.sources[1].starts, [[11.75, 0]])
})
