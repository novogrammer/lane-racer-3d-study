import { Audio, AudioListener, AudioLoader } from 'three/webgpu'
import type { GameSession } from './GameSession.ts'

export interface AudioSources {
  count: string
  bgm: string
  goal: string
  hit: string
}

/** Owns decoded clips, playback nodes and a clock that can pause with the game. */
export class GameAudio {
  readonly listener: AudioListener
  private readonly context: AudioContext
  private readonly urls: AudioSources
  private readonly loader: AudioLoader
  private readonly sounds = new Map<keyof AudioSources, Audio>()
  private active = false
  private started = false
  private finished = false
  private lastHitCount = 0
  private disposed = false

  constructor(urls: AudioSources, listener = new AudioListener(), loader = new AudioLoader()) {
    this.urls = urls
    this.listener = listener
    this.context = listener.context
    this.loader = loader
    for (const key of ['count', 'bgm', 'goal', 'hit'] as const) this.sounds.set(key, new Audio(listener))
    this.sounds.get('bgm')!.setLoop(true)
  }

  async load(): Promise<void> {
    // Wait for every request to settle so teardown cannot race pending decodes.
    const results = await Promise.allSettled((Object.keys(this.urls) as (keyof AudioSources)[]).map(async key => {
      this.sounds.get(key)!.setBuffer(await this.loader.loadAsync(this.urls[key]))
    }))
    const failure = results.find(result => result.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason
  }

  sync(session: GameSession): void {
    if (this.disposed) return
    if (session.phase === 'title') {
      this.stop()
      this.setActive(false)
      return
    }
    this.setActive(session.canPlay && session.phase !== 'paused')
    if (!this.active) return
    if (!this.started) {
      this.started = true
      const remaining = session.phase === 'countdown' ? 3 - session.countdownElapsed : 0
      if (session.phase === 'countdown') this.play('count', 0, session.countdownElapsed)
      this.play('bgm', remaining, session.elapsed)
    }
    if (session.hitCount > this.lastHitCount) {
      this.lastHitCount = session.hitCount
      // Reuse one sound; a new contact restarts it instead of stacking voices.
      const hit = this.sounds.get('hit')!
      hit.stop()
      hit.disconnect()
      this.play('hit')
    }
    if (session.phase === 'result' && !this.finished) {
      this.finished = true
      const now = this.context.currentTime
      this.play('goal')
      this.sounds.get('bgm')!.gain.gain.setValueAtTime(1, now)
      this.sounds.get('bgm')!.gain.gain.linearRampToValueAtTime(0, now + 2)
      // Stop only the BGM; the goal clip may have a longer natural tail.
      this.sounds.get('bgm')!.stop(2)
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.stop()
    for (const sound of this.sounds.values()) {
      sound.gain.disconnect()
    }
    this.sounds.clear()
    this.listener.removeFromParent()
    this.listener.gain.disconnect()
    // Three.js shares this context; keep it usable by the next app/HMR instance.
  }

  private setActive(active: boolean): void {
    if (this.active === active) return
    this.active = active
    // sync() is called directly by Start/Resume clicks, preserving user activation.
    const change = active ? this.context.resume() : this.context.suspend()
    void change.catch(error => console.warn('Could not change audio playback state.', error))
  }

  private play(key: keyof AudioSources, delay = 0, offset = 0): void {
    const sound = this.sounds.get(key)!
    if (!sound.loop && offset >= sound.buffer!.duration) return
    sound.offset = sound.loop ? offset % sound.buffer!.duration : offset
    sound.play(delay)
  }

  private stop(): void {
    if (!this.started) return
    for (const sound of this.sounds.values()) {
      sound.stop()
      sound.disconnect()
      sound.offset = 0
      sound.gain.gain.cancelScheduledValues(this.context.currentTime)
      sound.gain.gain.setValueAtTime(1, this.context.currentTime)
    }
    this.started = false
    this.finished = false
    this.lastHitCount = 0
  }
}
