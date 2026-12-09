import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AudioContext as ThreeAudioContext, AudioListener, AudioLoader, PerspectiveCamera } from 'three/webgpu'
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
  async decodeAudioData(bytes, onLoad) {
    const clip = new Uint8Array(bytes)[0]
    const buffer = { clip, duration: [4, 8, 3, 1, 1][clip] }
    onLoad?.(buffer)
    return buffer
  }
  createBufferSource() {
    const parameter = { setTargetAtTime() {} }
    const source = { playbackRate: parameter, detune: parameter, loop: false, starts: [], stops: [], disconnected: false,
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
      cancelScheduledValues(when) { this.events.push(['cancel', when]) },
    }, connect(output) { this.output = output }, disconnect() { this.disconnected = true } }
    this.gains.push(node)
    return node
  }
}

async function setup(t, config = {}) {
  const originalProgressEvent = globalThis.ProgressEvent
  if (!originalProgressEvent) globalThis.ProgressEvent = class extends Event {}
  const urls = { count: 'data:application/octet-stream;base64,AA==',
    bgm: 'data:application/octet-stream;base64,AQ==', goal: 'data:application/octet-stream;base64,Ag==', hit: 'data:application/octet-stream;base64,Aw==',
    boost: 'data:application/octet-stream;base64,BA==' }
  const context = new FakeAudioContext()
  ThreeAudioContext.setContext(context)
  const listener = new AudioListener()
  const loader = new AudioLoader()
  const audio = new GameAudio(urls, listener, loader)
  t.after(async () => {
    await audio.dispose()
    ThreeAudioContext.setContext(undefined)
    if (!originalProgressEvent) delete globalThis.ProgressEvent
  })
  await audio.load()
  const session = new GameSession({ course: createCircleCourse(80), speed: 10, initialSpeed: 10, ...config }, Math.random, {
    onStart: () => audio.startCountdown(), onHit: () => audio.playHit(),
    onBoost: () => audio.playBoost(),
    onFinish: () => audio.playGoal(), onPause: () => audio.pause(),
    onResume: () => audio.resume(), onTitle: () => audio.reset(),
  })
  session.setReady()
  return { audio, context, session }
}

test('count clip starts on Start and full-volume loop is scheduled exactly three seconds later', async t => {
  const { audio, context, session } = await setup(t)
  assert.equal(context.sources.length, 0)
  session.begin()
  const [count, bgm] = context.sources
  assert.equal(context.resumes, 1)
  assert.equal(count.buffer.clip, 0)
  assert.deepEqual(count.starts, [[10, 0, undefined]])
  assert.equal(count.output, audio.sounds.get('count').gain)
  assert.equal(audio.sounds.get('count').gain.output, audio.listener.gain)
  assert.equal(audio.listener.gain.output, context.destination)
  assert.equal(bgm.buffer.clip, 1)
  assert.equal(bgm.loop, true)
  assert.deepEqual(bgm.starts, [[13, 0, undefined]])
  assert.equal(audio.sounds.get('bgm').gain.gain.value, 1)
  session.advance(3)
  assert.equal(context.sources.length, 2)
})

test('countdown and race pauses suspend the audio clock and resume without restarting sources', async t => {
  const { audio, context, session } = await setup(t)
  session.begin()
  session.advance(1.25)
  session.pause()
  assert.equal(context.state, 'suspended')
  assert.equal(context.suspends, 1)
  session.resume()
  assert.equal(context.state, 'running')
  assert.equal(context.sources.length, 2)
  session.advance(2)
  for (const [visible, portrait] of [[false, false], [true, true]]) {
    session.setEnvironment(visible, portrait)
      assert.equal(context.state, 'suspended')
    session.setEnvironment(true, false)
      assert.equal(context.state, 'suspended', 'returning to the game does not bypass Resume')
    session.resume()
      assert.equal(context.state, 'running')
  }
  assert.equal(context.sources.length, 2)
})

test('goal plays once, only BGM fades over two seconds, and title resets the next play', async t => {
  const { audio, context, session } = await setup(t)
  session.begin()
  const bgm = context.sources[1]
  context.currentTime = 21
  session.advance(12)
  assert.equal(session.phase, 'result')
  const goal = context.sources[2]
  assert.equal(goal.buffer.clip, 2)
  assert.deepEqual(goal.starts, [[21, 0, undefined]])
  assert.equal(goal.output, audio.sounds.get('goal').gain)
  assert.deepEqual(audio.sounds.get('bgm').gain.gain.events.slice(-2), [['set', 1, 21], ['ramp', 0, 23]])
  assert.deepEqual(bgm.stops, [23])
  assert.deepEqual(goal.stops, [])
  session.advance(100)
  assert.equal(session.speed, 0)
  assert.equal(context.state, 'running', 'audio tails continue after the car stops')
  session.setEnvironment(false, false)
  assert.equal(context.state, 'suspended')
  session.setEnvironment(true, false)
  assert.equal(context.state, 'running')
  assert.equal(context.sources.length, 3)
  session.returnToTitle()
  for (const source of context.sources) {
    assert.equal(source.stops.at(-1), context.currentTime)
    assert.equal(source.disconnected, true)
  }
  assert.equal(audio.sounds.get('bgm').gain.output, audio.listener.gain)
  assert.deepEqual(audio.sounds.get('bgm').gain.gain.events.slice(-2), [['cancel', 21], ['set', 1, 21]])
  context.currentTime = 30
  session.begin()
  assert.deepEqual(context.sources[3].starts, [[30, 0, undefined]])
  assert.deepEqual(context.sources[4].starts, [[33, 0, undefined]])
  const camera = new PerspectiveCamera()
  camera.add(audio.listener)
  const sounds = [...audio.sounds.values()]
  await audio.dispose()
  await audio.dispose()
  assert.equal(context.closes, 0, 'Three.js shared context must remain reusable')
  assert.equal(camera.children.length, 0)
  for (const sound of sounds) {
    assert.equal(sound.gain.disconnected, true)
  }
  assert.equal(audio.sounds.size, 0)
  assert.equal(audio.listener.gain.disconnected, true)
})

test('new obstacle contacts play hit at full volume, without replaying overlaps, and reset on the next race', async t => {
  const { audio, context, session } = await setup(t, {
    obstaclePenalty: { resistance: 0, durationSeconds: 0.35 },
    obstacles: [
      { id: 'first', distance: 2, lane: 3, length: 2 },
      { id: 'second', distance: 5, lane: 3, length: 2 },
      { id: 'avoided', distance: 8, lane: 4, length: 2 },
    ],
  })
  const hits = () => context.sources.filter(source => source.buffer.clip === 3)
  session.begin()
  assert.equal(hits().length, 0)
  session.advance(3.125)
  assert.equal(session.hitCount, 1)
  assert.equal(hits().length, 1)
  assert.equal(audio.sounds.get('hit').getVolume(), 1)
  assert.deepEqual(hits()[0].starts, [[10, 0, undefined]])
  session.advance(0.1)
  assert.equal(hits().length, 1, 'same obstacle does not replay while overlapping')
  session.pause()
  assert.equal(context.state, 'suspended')
  assert.deepEqual(hits()[0].stops, [], 'pausing freezes the hit clip rather than restarting it')
  session.resume()
  assert.equal(hits().length, 1)
  session.advance(0.3)
  assert.equal(session.hitCount, 2)
  assert.equal(hits().length, 2)
  assert.equal(hits()[0].disconnected, true)
  assert.equal(hits()[0].stops.length, 1)
  session.advance(0.5)
  assert.equal(hits().length, 2, 'an obstacle in another lane is silent')
  session.advance(100)
  session.advance(100)
  assert.equal(hits().length, 2, 'no new hit sounds after the goal')
  session.returnToTitle()
  assert.equal(session.hitCount, 0)
  assert.equal(hits()[1].disconnected, true)
  session.begin()
  session.advance(3.125)
  assert.equal(hits().length, 3, 'the same obstacle can sound on a new race')
})

test('contacts crossed together in one update produce one hit sound even after recovery', async t => {
  const { audio, context, session } = await setup(t, {
    obstaclePenalty: { resistance: 0, durationSeconds: 0.35 },
    obstacles: [
      { id: 'one', distance: 2, lane: 3, length: 0.1 },
      { id: 'two', distance: 3, lane: 3, length: 0.1 },
    ],
  })
  session.begin()
  session.advance(4)
  assert.equal(session.hitCount, 2)
  assert.equal(session.player.resistanceSecondsLeft, 0)
  assert.equal(context.sources.filter(source => source.buffer.clip === 3).length, 1)
})

test('a boost gate plays boost at full volume without playing the contact sound', async t => {
  const { audio, context, session } = await setup(t, {
    boostGates: [{ id: 'boost', distance: 1, lane: 3, length: 0.1 }],
  })
  session.begin()
  session.advance(3.2)
  assert.ok(session.speed > 10)
  assert.equal(session.hitCount, 0)
  assert.equal(context.sources.filter(source => source.buffer.clip === 3).length, 0)
  const boosts = context.sources.filter(source => source.buffer.clip === 4)
  assert.equal(boosts.length, 1)
  assert.equal(audio.sounds.get('boost').getVolume(), 1)
  assert.deepEqual(boosts[0].starts, [[10, 0, undefined]])
  assert.equal(boosts[0].output, audio.sounds.get('boost').gain)
  session.advance(0.2)
  assert.equal(context.sources.filter(source => source.buffer.clip === 4).length, 1)
})

test('boost SE pauses in place, restarts for another gate and resets on returning to title', async t => {
  const { context, session } = await setup(t, {
    boostGates: [
      { id: 'first', distance: 2, lane: 3, length: 2 },
      { id: 'second', distance: 12, lane: 3, length: 2 },
      { id: 'avoided', distance: 5, lane: 4, length: 2 },
    ],
  })
  const boosts = () => context.sources.filter(source => source.buffer.clip === 4)
  session.begin()
  session.advance(2.5)
  assert.equal(boosts().length, 0)
  session.advance(0.625)
  assert.equal(boosts().length, 1)
  session.pause()
  session.advance(100)
  assert.equal(context.state, 'suspended')
  assert.deepEqual(boosts()[0].stops, [])
  session.resume()
  assert.equal(context.state, 'running')
  assert.equal(boosts().length, 1)
  for (let frame = 0; frame < 240 && boosts().length < 2; frame++) session.advance(1 / 120)
  assert.equal(boosts().length, 2)
  assert.equal(boosts()[0].stops.length, 1)
  assert.equal(boosts()[0].disconnected, true)
  session.advance(0.2)
  assert.equal(boosts().length, 2)
  session.advance(100)
  assert.equal(session.phase, 'result')
  session.advance(100)
  assert.equal(boosts().length, 2)
  assert.deepEqual(boosts()[1].stops, [], 'goal does not cut off a boost clip tail')
  session.returnToTitle()
  assert.equal(boosts()[1].stops.at(-1), context.currentTime)
  assert.equal(boosts()[1].disconnected, true)
  session.begin()
  session.advance(3.125)
  assert.equal(boosts().length, 3)
})
