import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GameSession } from '../src/GameSession.ts'
import { createCircleCourse } from './fixtures/Courses.mjs'

function startRunning(session) {
  const started = session.begin()
  if (started) session.advance(3)
  return started
}

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8)

const createSession = () => new GameSession({ initialSpeed: 10, speed: 10, course: createCircleCourse(300) })

test('session emits start, manual pause and resume only when their transitions succeed', () => {
  const events = []
  const session = new GameSession({ speed: 10, course: createCircleCourse(80) }, Math.random, {
    onStart: () => events.push('start'), onPause: () => events.push('pause'),
    onResume: () => events.push('resume'),
  })
  assert.equal(session.begin(), false)
  session.pause()
  assert.equal(session.resume(), false)
  assert.deepEqual(events, [])
  session.setReady()
  assert.equal(session.begin(), true)
  assert.equal(session.begin(), false)
  session.setEnvironment(false, false)
  session.setEnvironment(false, false)
  session.setEnvironment(true, false)
  assert.deepEqual(events, ['start', 'pause'])
  assert.equal(session.resume(), true)
  assert.equal(session.resume(), false)
  session.pause()
  session.pause()
  session.resume()
  assert.deepEqual(events, ['start', 'pause', 'resume', 'pause', 'resume'])
})

test('new contacts are notified before finish, once per advance, and results notify environment transitions', () => {
  const events = []
  const session = new GameSession({ speed: 10, initialSpeed: 10, course: createCircleCourse(80),
    obstaclePenalty: { resistance: 0, durationSeconds: 0.1 },
    obstacles: [{ id: 'one', distance: 1, lane: 3, length: 0.1 },
      { id: 'two', distance: 2, lane: 3, length: 0.1 }],
  }, Math.random, {
    onStart: () => events.push('start'), onHit: () => events.push('hit'),
    onFinish: () => events.push('finish'), onPause: () => events.push('pause'),
    onResume: () => events.push('resume'), onTitle: () => events.push('title'),
  })
  session.setReady()
  session.begin()
  session.advance(12)
  assert.deepEqual(events, ['start', 'hit', 'finish'])
  session.advance(100)
  session.setEnvironment(false, false)
  session.setEnvironment(false, false)
  session.setEnvironment(true, true)
  assert.deepEqual(events, ['start', 'hit', 'finish', 'pause'])
  session.setEnvironment(true, false)
  session.setEnvironment(true, false)
  assert.deepEqual(events, ['start', 'hit', 'finish', 'pause', 'resume'])
  session.returnToTitle()
  session.returnToTitle()
  assert.deepEqual(events, ['start', 'hit', 'finish', 'pause', 'resume', 'title'])
})

test('the default start stays at zero through countdown and counts acceleration time from GO', () => {
  const session = new GameSession({ course: createCircleCourse(300), speed: 10 })
  assert.equal(session.speed, 0)
  session.setReady()
  session.begin()
  session.advance(2.9)
  assert.equal(session.speed, 0)
  assert.equal(session.distance, 0)
  assert.equal(session.elapsed, 0)
  session.advance(0.1)
  assert.equal(session.phase, 'running')
  assert.equal(session.speed, 0)
  session.advance(0.5)
  near(session.elapsed, 0.5)
  assert.ok(session.distance > 0 && session.distance < 5)
  assert.ok(session.speed > 0 && session.speed < 10)
  const speed = session.speed
  session.pause()
  session.advance(100)
  near(session.speed, speed)
  session.resume()
  session.advance(100)
  assert.equal(session.phase, 'result')
  assert.ok(session.elapsed > 30)
  session.returnToTitle()
  assert.equal(session.speed, 0)
  session.begin()
  session.advance(3)
  assert.equal(session.speed, 0)
  assert.equal(session.elapsed, 0)
})

test('finish motion advances only the view and speed while race time and lane remain fixed', () => {
  const session = createSession()
  session.setReady()
  startRunning(session)
  session.advance(30)
  assert.equal(session.phase, 'result')
  near(session.speed, 10)
  near(session.viewDistance, 300)
  session.moveLane(1)
  session.advance(0.5)
  near(session.speed, 7.5)
  assert.ok(session.viewDistance > 300)
  assert.equal(session.distance, 300)
  near(session.elapsed, 30)
  assert.equal(session.targetLane, 3)
  session.advance(1.5)
  assert.equal(session.speed, 0)
  const stoppedDistance = session.viewDistance
  session.advance(100)
  assert.equal(session.viewDistance, stoppedDistance)
  near(session.elapsed, 30)
  session.returnToTitle()
  assert.equal(session.viewDistance, 0)
  assert.equal(session.speed, 10)
})

test('one large frame and split frames carry the same remaining time past the finish', () => {
  const whole = createSession()
  const split = createSession()
  for (const session of [whole, split]) { session.setReady(); session.begin() }
  whole.advance(33.5)
  for (let i = 0; i < 1005; i++) split.advance(1 / 30)
  assert.equal(whole.phase, 'result')
  assert.equal(split.phase, 'result')
  near(whole.elapsed, 30)
  near(whole.speed, 7.5)
  near(split.speed, whole.speed)
  near(split.viewDistance, whole.viewDistance)
})

test('finish motion freezes while hidden or portrait and automatically continues on return', () => {
  for (const [visible, portrait] of [[false, false], [true, true]]) {
    const session = createSession()
    session.setReady()
    startRunning(session)
    session.advance(30.5)
    const distance = session.viewDistance
    session.setEnvironment(visible, portrait)
    assert.equal(session.phase, 'result')
    assert.equal(session.isAdvancing, false)
    session.advance(100)
    near(session.speed, 7.5)
    near(session.viewDistance, distance)
    session.setEnvironment(true, false)
    assert.equal(session.isAdvancing, true)
    session.advance(0.5)
    near(session.speed, 5)
    near(session.elapsed, 30)
  }
})

test('passing an unhit obstacle after finishing cannot change braking or the race result', () => {
  const session = new GameSession({ initialSpeed: 10, speed: 10, course: createCircleCourse(300),
    obstacles: [{ id: 'after-line', distance: 2, lane: 3, length: 0.1 }],
    obstaclePenalty: { resistance: 1000, durationSeconds: 2 } })
  session.setReady()
  startRunning(session)
  session.moveLane(1)
  session.advance(1)
  session.moveLane(-1)
  session.advance(0.2)
  while (session.phase === 'running') session.advance(1 / 120)
  const time = session.elapsed
  const speed = session.speed
  const angle = session.laneAngle
  session.moveLane(1)
  session.advance(0.5)
  near(session.speed, speed - 2.5)
  assert.equal(session.laneAngle, angle)
  near(session.elapsed, time)
})

test('countdown shows three digits while distance, racing time and lane input stay frozen', () => {
  const session = createSession()
  session.setReady()
  assert.equal(session.begin(), true)
  assert.equal(session.phase, 'countdown')
  assert.equal(session.countdownNumber, 3)
  assert.equal(session.begin(), false)
  for (const [seconds, expected] of [[0.5, 3], [0.5, 2], [1, 1]]) {
    session.moveLane(1)
    session.advance(seconds)
    assert.equal(session.countdownNumber, expected)
    assert.equal(session.phase, 'countdown')
    assert.equal(session.distance, 0)
    assert.equal(session.elapsed, 0)
    assert.equal(session.lane, 3)
    assert.equal(session.targetLane, 3)
  }
  session.advance(1)
  assert.equal(session.phase, 'running')
  assert.equal(session.elapsed, 0)
  session.advance(0.2)
  assert.ok(Math.abs(session.elapsed - 0.2) < 1e-8)
  assert.equal(session.targetLane, 3)
})

test('countdown excludes its time at different frame intervals and keeps only post-start time', () => {
  const whole = createSession()
  const split = createSession()
  for (const session of [whole, split]) { session.setReady(); session.begin() }
  whole.advance(3.5)
  for (let i = 0; i < 504; i++) split.advance(1 / 144)
  near(whole.elapsed, 0.5)
  near(split.elapsed, whole.elapsed)
  near(split.distance, whole.distance)
  assert.equal(split.countdownNumber, 0)
  assert.equal(split.phase, 'running')
})

test('manual and environmental interruptions preserve fractional countdown until explicit resume', () => {
  for (const reason of ['manual', 'hidden', 'portrait']) {
    const session = createSession()
    session.setReady()
    session.begin()
    session.advance(1.4)
    assert.equal(session.countdownNumber, 2)
    if (reason === 'manual') session.pause()
    else session.setEnvironment(reason !== 'hidden', reason === 'portrait')
    assert.equal(session.phase, 'paused')
    session.advance(100)
    assert.equal(session.countdownNumber, 2)
    assert.equal(session.elapsed, 0)
    if (reason !== 'manual') assert.equal(session.resume(), false)
    session.setEnvironment(true, false)
    assert.equal(session.phase, 'paused')
    assert.equal(session.resume(), true)
    assert.equal(session.phase, 'countdown')
    session.moveLane(1)
    session.advance(0.6)
    assert.equal(session.countdownNumber, 1)
    assert.equal(session.elapsed, 0)
    session.advance(1)
    assert.equal(session.phase, 'running')
    assert.equal(session.elapsed, 0)
    session.advance(0.2)
    near(session.elapsed, 0.2)
    assert.equal(session.targetLane, 3)
  }
})

test('lanes randomize once at start, stay fixed through pause, and reroll on the next run', () => {
  const obstacles = Array.from({ length: 12 }, (_, i) => ({ id: String(i), distance: 10 + i * 20, lane: 3, length: 2 }))
  let draws = 0
  const session = new GameSession({ initialSpeed: 10, course: createCircleCourse(300), speed: 10, obstacles,
    randomizeObstacleLanes: true }, () => ((draws++ % 7) + 0.5) / 7)
  assert.equal(session.begin(), false)
  assert.equal(draws, 0)
  session.setReady()
  startRunning(session)
  const first = session.obstacles
  assert.equal(draws, 12)
  assert.deepEqual(first.map(obstacle => obstacle.lane), [0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4])
  assert.deepEqual(first.map(({ lane, ...placement }) => placement), obstacles.map(({ lane, ...placement }) => placement))
  assert.ok(obstacles.every(obstacle => obstacle.lane === 3))
  startRunning(session)
  session.advance(0.5)
  session.setEnvironment(false, false)
  session.advance(100)
  session.setEnvironment(true, false)
  session.resume()
  assert.equal(session.obstacles, first)
  assert.equal(draws, 12)
  session.advance(100)
  assert.equal(session.phase, 'result')
  session.returnToTitle()
  assert.equal(session.obstacles, first)
  assert.equal(draws, 12)
  startRunning(session)
  assert.equal(draws, 24)
  assert.notDeepEqual(session.obstacles.map(obstacle => obstacle.lane), first.map(obstacle => obstacle.lane))
})

test('collision uses the randomized lane exposed to the view', () => {
  const session = new GameSession({ initialSpeed: 10, course: createCircleCourse(300), speed: 10,
    obstacles: [{ id: 'one', distance: 1, lane: 0, length: 1 }], randomizeObstacleLanes: true }, () => 4.5 / 7)
  session.setReady()
  startRunning(session)
  assert.equal(session.obstacles[0].lane, 4)
  session.moveLane(1)
  session.advance(0.2)
  assert.equal(session.hitCount, 1)
  assert.ok(session.player.resistanceSecondsLeft > 0)
  assert.ok(session.speed < 10)
})

test('a late hit flash expires after the goal even if the car stops first, and freezes while hidden', () => {
  const session = new GameSession({ course: createCircleCourse(80), speed: 10, initialSpeed: 10,
    finishStopSeconds: 0.05, obstaclePenalty: { resistance: 0, durationSeconds: 0.1 },
    obstacles: [{ id: 'finish', distance: 79.95, lane: 3, length: 0.1 }] })
  session.setReady()
  startRunning(session)
  session.advance(8.1)
  assert.equal(session.phase, 'result')
  assert.equal(session.speed, 0)
  assert.equal(session.isHitFlashing, true)
  assert.equal(session.isAdvancing, true)
  const player = session.player
  assert.equal(player, session.run.player)
  assert.equal(session.run.phase, 'finishing')
  session.setEnvironment(false, false)
  session.advance(100)
  assert.equal(session.isHitFlashing, true)
  session.setEnvironment(true, false)
  session.advance(0.5)
  assert.equal(session.player, player)
  assert.equal(session.isHitFlashing, false)
  assert.equal(session.isAdvancing, true)
  session.returnToTitle()
  assert.equal(session.isHitFlashing, false)
  assert.notEqual(session.player, player)
})

test('a new run resets hit IDs, speed and timed resistance after returning to title', () => {
  const session = new GameSession({ initialSpeed: 10, speed: 10, course: createCircleCourse(300),
    obstacles: [{ id: 'start', distance: 1, lane: 3, length: 1 }] })
  session.setReady()
  startRunning(session)
  session.advance(0.2)
  const firstSpeed = session.speed
  const firstResistance = session.player.resistanceSecondsLeft
  assert.ok(firstSpeed < 10)
  assert.ok(firstResistance > 0)
  assert.equal(session.isHitFlashing, true)
  session.setEnvironment(false, false)
  session.advance(100)
  near(session.speed, firstSpeed)
  near(session.player.resistanceSecondsLeft, firstResistance)
  session.setEnvironment(true, false)
  session.resume()
  session.advance(100)
  assert.equal(session.phase, 'result')
  session.returnToTitle()
  near(session.speed, 10)
  assert.equal(session.player.resistanceSecondsLeft, 0)
  assert.equal(session.isHitFlashing, false)
  startRunning(session)
  session.advance(0.2)
  near(session.speed, firstSpeed)
  near(session.player.resistanceSecondsLeft, firstResistance)
})

test('title waits for initialization and an explicit start; the completed run returns to title', () => {
  const session = createSession()
  session.advance(100)
  assert.equal(session.phase, 'title')
  assert.equal(session.distance, 0)
  assert.equal(session.begin(), false)
  session.setReady()
  assert.equal(startRunning(session), true)
  session.advance(31)
  assert.equal(session.phase, 'result')
  near(session.elapsed, 30)
  assert.equal(session.distance, 300)
  assert.equal(session.begin(), false)
  assert.equal(session.resume(), false)
  session.pause()
  assert.equal(session.phase, 'result')
  session.returnToTitle()
  assert.equal(session.phase, 'title')
  assert.equal(session.elapsed, 0)
  assert.equal(session.distance, 0)
  assert.equal(startRunning(session), true)
})

test('manual pause excludes time and distance until explicit resume', () => {
  const session = createSession()
  session.setReady()
  startRunning(session)
  session.advance(4)
  session.pause()
  session.advance(600)
  session.returnToTitle()
  assert.equal(session.phase, 'paused')
  near(session.elapsed, 4)
  near(session.distance, 40)
  assert.equal(session.resume(), true)
  session.advance(26)
  assert.equal(session.phase, 'result')
  near(session.elapsed, 30)
})

test('environmental pause cannot resume while hidden or portrait and never resumes automatically', () => {
  const session = createSession()
  session.setReady()
  session.setEnvironment(true, true)
  assert.equal(session.begin(), false)
  session.setEnvironment(true, false)
  startRunning(session)
  session.advance(2)
  session.setEnvironment(false, true)
  session.advance(100)
  assert.equal(session.phase, 'paused')
  assert.equal(session.resume(), false)
  session.setEnvironment(true, true)
  assert.equal(session.resume(), false)
  session.setEnvironment(false, false)
  assert.equal(session.resume(), false)
  session.setEnvironment(true, false)
  assert.equal(session.phase, 'paused')
  near(session.elapsed, 2)
  assert.equal(session.resume(), true)
})

test('lane input is gated by play state, freezes on interruption and resets on title return', () => {
  const session = createSession()
  session.moveLane(1)
  assert.equal(session.targetLane, 3)
  session.setReady()
  startRunning(session)
  session.moveLane(1)
  session.advance(0.05)
  const angle = session.laneAngle
  session.setEnvironment(false, false)
  session.moveLane(1)
  session.advance(10)
  assert.equal(session.laneAngle, angle)
  assert.equal(session.targetLane, 4)
  session.setEnvironment(true, false)
  session.resume()
  session.advance(100)
  assert.equal(session.phase, 'result')
  session.moveLane(-1)
  assert.equal(session.targetLane, 4)
  session.returnToTitle()
  assert.equal(session.targetLane, 3)
  assert.equal(session.lane, 3)
  assert.equal(session.laneAngle, 0)
})

test('boost clearance excludes only the gate lane and keeps remaining lane draws uniform', () => {
  const course = createCircleCourse(800)
  const startDistance = 40
  const boostGates = [[60, 3], [355, 2], [607, 4]].map(([distance, lane], i) =>
    ({ id: `boost-${i}`, distance: startDistance + distance, lane, length: 2 }))
  const obstacles = [82, 364, 619].map((distance, i) => ({ id: `mine-${i}`, distance: startDistance + distance, lane: 3, length: 2 }))
  const counts = obstacles.map(() => Array(7).fill(0))
  for (let i = 0; i < 42; i++) {
    let draws = 0
    const session = new GameSession({ course, speed: 10, startDistance, boostGates, obstacles,
      randomizeObstacleLanes: true }, () => { draws++; return (i + 0.5) / 42 })
    session.setReady()
    session.begin()
    assert.equal(draws, 3)
    session.obstacles.forEach((obstacle, j) => {
      assert.equal(obstacle.distance, obstacles[j].distance)
      counts[j][obstacle.lane]++
    })
    const selected = session.obstacles
    session.advance(3.1)
    session.pause()
    session.advance(100)
    session.resume()
    assert.equal(session.obstacles, selected)
    assert.equal(draws, 3)
  }
  assert.deepEqual(counts[0], Array(7).fill(6))
  assert.deepEqual(counts[1], [7, 7, 0, 7, 7, 7, 7])
  assert.deepEqual(counts[2], [7, 7, 7, 7, 0, 7, 7])
})

test('boost clearance includes both ends and works across the course-definition seam', () => {
  const course = createCircleCourse(800)
  const startDistance = 790
  const session = new GameSession({ course, speed: 10, startDistance,
    boostGates: [{ id: 'boost', distance: startDistance + 60, lane: 2, length: 2 }],
    obstacles: [59.999, 60, 80, 80.001].map((distance, i) => ({ id: String(i), distance: startDistance + distance, lane: 3, length: 2 })),
    randomizeObstacleLanes: true }, () => 2.5 / 7)
  session.setReady()
  session.begin()
  assert.deepEqual(session.obstacles.map(obstacle => obstacle.lane), [2, 3, 3, 2])
})

test('boost activation waits for GO, pauses with play and resets on the next run', () => {
  const session = new GameSession({ course: createCircleCourse(80), speed: 10, initialSpeed: 10,
    boostGates: [{ id: 'boost', distance: 2, lane: 3, length: 0.1 }] })
  session.setReady()
  session.begin()
  session.advance(2)
  assert.equal(session.speed, 10)
  assert.equal(session.distance, 0)
  session.advance(1.2)
  assert.equal(session.speed, 10)
  assert.equal(session.player.boostSecondsLeft, 1)
  session.advance(0.1)
  assert.ok(session.speed > 10)
  assert.equal(session.hitCount, 0)
  assert.equal(session.isHitFlashing, false)
  const boostedSpeed = session.speed
  const boostRemaining = session.player.boostSecondsLeft
  session.pause()
  session.advance(100)
  assert.equal(session.speed, boostedSpeed)
  assert.equal(session.player.boostSecondsLeft, boostRemaining)
  session.resume()
  session.advance(100)
  assert.equal(session.phase, 'result')
  session.returnToTitle()
  assert.equal(session.speed, 10)
  session.begin()
  session.advance(3.3)
  near(session.speed, boostedSpeed)
})

test('boost notifications occur once per advance before finish and work again on a new run', () => {
  const events = []
  const session = new GameSession({ course: createCircleCourse(80), speed: 10, initialSpeed: 10,
    boostGates: [
      { id: 'one', distance: 1, lane: 3, length: 0.1 },
      { id: 'two', distance: 2, lane: 3, length: 0.1 },
      { id: 'avoided', distance: 3, lane: 4, length: 0.1 },
    ] }, Math.random, {
    onStart: () => events.push('start'), onBoost: () => events.push('boost'),
    onFinish: () => events.push('finish'), onHit: () => events.push('hit'),
  })
  session.setReady()
  session.begin()
  session.advance(12)
  assert.deepEqual(events, ['start', 'boost', 'finish'])
  session.advance(100)
  assert.deepEqual(events, ['start', 'boost', 'finish'])
  session.returnToTitle()
  session.begin()
  session.advance(3.4)
  assert.deepEqual(events, ['start', 'boost', 'finish', 'start', 'boost'])
})
