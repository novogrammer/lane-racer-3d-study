import type { GameSession } from './GameSession.ts'
import type { LaneDirection } from './LaneMovement.ts'

export interface GameUIActions {
  start(): void
  pause(): void
  resume(): void
  title(): void
  move(direction: LaneDirection): void
}

export class GameUI {
  private readonly root: HTMLDivElement
  private readonly actions: GameUIActions
  private readonly hud: HTMLDivElement
  private readonly timer: HTMLOutputElement
  private readonly titleScreen: HTMLElement
  private readonly pauseScreen: HTMLDivElement
  private readonly resultScreen: HTMLElement
  private readonly resultTime: HTMLOutputElement
  private readonly orientationScreen: HTMLDivElement
  private readonly startButton: HTMLButtonElement
  private readonly pauseButton: HTMLButtonElement
  private readonly resumeButton: HTMLButtonElement
  private readonly titleButton: HTMLButtonElement
  private readonly leftButton: HTMLButtonElement
  private readonly rightButton: HTMLButtonElement
  private readonly window: Window
  private readonly heldKeys = new Set<string>()
  private focusKey = ''
  private focusTarget: HTMLElement | undefined
  private session: GameSession | undefined
  private disposed = false

  constructor(container: HTMLElement, actions: GameUIActions) {
    this.actions = actions
    this.window = container.ownerDocument.defaultView!
    this.root = container.ownerDocument.createElement('div')
    this.root.className = 'game-ui'
    this.root.innerHTML = `
      <div class="game-hud" hidden>
        <output class="game-time" aria-label="経過時間（秒）" aria-live="off">0.00</output>
        <button class="game-button game-pause" data-action="pause" type="button" aria-label="一時停止">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>
        </button>
        <button class="game-button game-left" data-action="left" type="button" aria-label="左へ移動" disabled>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg>
        </button>
        <button class="game-button game-right" data-action="right" type="button" aria-label="右へ移動" disabled>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 4 8 8-8 8"/></svg>
        </button>
      </div>
      <section class="game-screen game-title" aria-labelledby="game-title" hidden>
        <h1 id="game-title">3Dレーンレースの習作</h1>
        <button class="game-button game-primary" data-action="start" type="button" disabled>スタート</button>
      </section>
      <div class="game-screen game-paused" role="dialog" aria-modal="true" aria-label="一時停止" hidden>
        <button class="game-button game-primary" data-action="resume" type="button">再開</button>
      </div>
      <section class="game-screen game-result" aria-label="結果" hidden>
        <output class="game-result-time" aria-label="走行タイム（秒）">0.00</output>
        <button class="game-button game-primary" data-action="title" type="button">タイトルへ戻る</button>
      </section>
      <div class="game-screen game-orientation" role="dialog" aria-modal="true" aria-label="横持ちの案内" tabindex="-1" hidden>
        <p>横向きにしてください</p>
      </div>
    `
    const find = <T extends HTMLElement>(selector: string): T => this.root.querySelector<T>(selector)!
    this.hud = find('.game-hud')
    this.timer = find('.game-time')
    this.titleScreen = find('.game-title')
    this.pauseScreen = find('.game-paused')
    this.resultScreen = find('.game-result')
    this.resultTime = find('.game-result-time')
    this.orientationScreen = find('.game-orientation')
    this.startButton = find('[data-action="start"]')
    this.pauseButton = find('[data-action="pause"]')
    this.resumeButton = find('[data-action="resume"]')
    this.titleButton = find('[data-action="title"]')
    this.leftButton = find('[data-action="left"]')
    this.rightButton = find('[data-action="right"]')
    this.root.addEventListener('click', this.handleClick)
    this.root.addEventListener('keydown', this.handleKeydown)
    this.window.addEventListener('keydown', this.handleLaneKeydown)
    this.window.addEventListener('keyup', this.handleLaneKeyup)
    this.window.addEventListener('blur', this.clearHeldKeys)
    container.append(this.root)
  }

  render(session: GameSession): void {
    if (this.disposed) return
    this.session = session
    const { phase, portrait, canPlay } = session
    const time = session.elapsed.toFixed(2)
    if (this.timer.textContent !== time) this.timer.textContent = time
    if (this.resultTime.textContent !== time) this.resultTime.textContent = time
    this.hud.hidden = phase === 'title' || phase === 'result'
    this.hud.inert = phase !== 'running' || portrait
    this.pauseButton.disabled = phase !== 'running' || !canPlay
    this.leftButton.disabled = phase !== 'running' || !canPlay
    this.rightButton.disabled = phase !== 'running' || !canPlay
    this.titleScreen.hidden = phase !== 'title'
    this.titleScreen.inert = portrait
    this.startButton.disabled = !canPlay || phase !== 'title'
    this.pauseScreen.hidden = phase !== 'paused' || portrait
    this.resumeButton.disabled = !canPlay || phase !== 'paused'
    this.resultScreen.hidden = phase !== 'result'
    this.resultScreen.inert = portrait
    this.titleButton.disabled = portrait || phase !== 'result'
    this.orientationScreen.hidden = !portrait

    const key = `${phase}:${portrait}:${canPlay}`
    if (key !== this.focusKey) {
      this.focusKey = key
      this.focusTarget = portrait ? this.orientationScreen
        : phase === 'title' && canPlay ? this.startButton
        : phase === 'paused' && canPlay ? this.resumeButton
        : phase === 'result' ? this.titleButton : undefined
      if (this.focusTarget) this.focusTarget.focus({ preventScroll: true })
      else if (phase === 'running') this.pauseButton.focus({ preventScroll: true })
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.root.removeEventListener('click', this.handleClick)
    this.root.removeEventListener('keydown', this.handleKeydown)
    this.window.removeEventListener('keydown', this.handleLaneKeydown)
    this.window.removeEventListener('keyup', this.handleLaneKeyup)
    this.window.removeEventListener('blur', this.clearHeldKeys)
    this.clearHeldKeys()
    this.root.remove()
  }

  private readonly handleClick = (event: MouseEvent): void => {
    const target = event.target as Element | null
    const button = target?.closest<HTMLButtonElement>('button[data-action]')
    const session = this.session
    if (!button || button.disabled || !session || session.portrait) return
    switch (button.dataset.action) {
      case 'start': if (session.phase === 'title' && session.canPlay) this.actions.start(); break
      case 'pause': if (session.phase === 'running' && session.canPlay) this.actions.pause(); break
      case 'resume': if (session.phase === 'paused' && session.canPlay) this.actions.resume(); break
      case 'title': if (session.phase === 'result') this.actions.title(); break
      case 'left': if (session.phase === 'running' && session.canPlay) this.actions.move(-1); break
      case 'right': if (session.phase === 'running' && session.canPlay) this.actions.move(1); break
    }
  }

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    const action = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-action]')?.dataset.action
    if ((action === 'left' || action === 'right') && (event.key === 'Enter' || event.key === ' ') && event.repeat) {
      event.preventDefault()
    }
    if (event.key !== 'Tab' || !this.focusTarget) return
    event.preventDefault()
    this.focusTarget.focus({ preventScroll: true })
  }

  private readonly handleLaneKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    if (event.repeat || this.heldKeys.has(event.key)) return
    this.heldKeys.add(event.key)
    if (this.session?.phase !== 'running' || !this.session.canPlay) return
    this.actions.move(event.key === 'ArrowLeft' ? -1 : 1)
  }

  private readonly handleLaneKeyup = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.key)
  }

  private readonly clearHeldKeys = (): void => {
    this.heldKeys.clear()
  }
}
