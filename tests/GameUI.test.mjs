import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Window } from 'happy-dom'
import { GameSession } from '../src/GameSession.ts'
import { GameUI } from '../src/GameUI.ts'

function mount() {
  const window = new Window()
  const container = window.document.createElement('div')
  window.document.body.append(container)
  const session = new GameSession({ speed: 10, courseLength: 300 })
  const ui = new GameUI(container, {
    start: () => { session.begin(); ui.render(session) },
    pause: () => { session.pause(); ui.render(session) },
    resume: () => { session.resume(); ui.render(session) },
    title: () => { session.returnToTitle(); ui.render(session) },
  })
  const find = selector => container.querySelector(selector)
  ui.render(session)
  return { window, container, session, ui, find }
}

test('DOM controls start the run, format time and return from results to a fresh title', async t => {
  const { window, container, session, ui, find } = mount()
  t.after(async () => { ui.dispose(); await window.happyDOM.close() })
  assert.equal(find('.game-title').hidden, false)
  assert.equal(find('h1').textContent, '3Dレーンレースの習作')
  assert.equal(find('[data-action="start"]').disabled, true)
  session.setReady()
  ui.render(session)
  find('[data-action="start"]').click()
  assert.equal(session.phase, 'running')
  assert.equal(find('.game-hud').hidden, false)
  assert.equal(find('.game-title').hidden, true)
  session.advance(1.234)
  ui.render(session)
  assert.equal(find('.game-time').textContent, '1.23')
  assert.equal(find('.game-left').disabled, true)
  assert.equal(find('.game-right').disabled, true)
  session.advance(30)
  ui.render(session)
  assert.equal(find('.game-result').hidden, false)
  assert.equal(find('.game-result-time').textContent, '30.00')
  assert.equal(find('.game-hud').hidden, true)
  assert.equal(container.querySelectorAll('[data-action="retry"]').length, 0)
  find('[data-action="title"]').click()
  assert.equal(session.phase, 'title')
  assert.equal(find('.game-title').hidden, false)
  assert.equal(find('.game-time').textContent, '0.00')
})

test('pause disables background controls; only the resume button resumes the run', async t => {
  const { window, session, ui, find } = mount()
  t.after(async () => { ui.dispose(); await window.happyDOM.close() })
  session.setReady()
  session.begin()
  ui.render(session)
  find('[data-action="pause"]').click()
  assert.equal(session.phase, 'paused')
  assert.equal(find('.game-paused').hidden, false)
  assert.equal(find('.game-hud').inert, true)
  assert.equal(find('[data-action="pause"]').disabled, true)
  assert.equal(window.document.activeElement, find('[data-action="resume"]'))
  find('.game-paused').click()
  find('.game-left').click()
  find('[data-action="pause"]').click()
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }))
  session.advance(100)
  assert.equal(session.phase, 'paused')
  assert.equal(session.elapsed, 0)
  find('[data-action="resume"]').click()
  assert.equal(session.phase, 'running')
  assert.equal(find('.game-paused').hidden, true)
  assert.equal(find('.game-hud').inert, false)
})

test('portrait notice blocks controls and recovery waits for the resume button', async t => {
  const { window, session, ui, find } = mount()
  t.after(async () => { ui.dispose(); await window.happyDOM.close() })
  session.setReady()
  session.begin()
  session.advance(3)
  session.setEnvironment(true, true)
  ui.render(session)
  assert.equal(find('.game-orientation').hidden, false)
  assert.equal(find('.game-orientation p').textContent, '横向きにしてください')
  assert.equal(find('[data-action="resume"]').disabled, true)
  find('[data-action="resume"]').click()
  assert.equal(session.phase, 'paused')
  session.setEnvironment(true, false)
  ui.render(session)
  assert.equal(find('.game-orientation').hidden, true)
  assert.equal(find('.game-paused').hidden, false)
  assert.equal(session.phase, 'paused')
  find('[data-action="resume"]').click()
  assert.equal(session.phase, 'running')
  assert.equal(session.elapsed, 3)
})

test('disposing UI removes its DOM and delegated input listeners', async t => {
  const { window, container, session, ui, find } = mount()
  t.after(async () => { await window.happyDOM.close() })
  session.setReady()
  ui.render(session)
  const button = find('[data-action="start"]')
  ui.dispose()
  ui.dispose()
  assert.equal(container.children.length, 0)
  button.click()
  assert.equal(session.phase, 'title')
})
