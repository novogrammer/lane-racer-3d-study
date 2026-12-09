import { Audio, AudioListener, AudioLoader } from 'three/webgpu'

export interface AudioSources {
  count: string
  bgm: string
  goal: string
  hit: string
  boost: string
}

/** Owns decoded clips, playback nodes and a clock that can pause with the game. */
export class GameAudio {
  readonly listener: AudioListener
  private readonly context: AudioContext
  private readonly urls: AudioSources
  private readonly loader: AudioLoader
  private readonly sounds = new Map<keyof AudioSources, Audio>()
  private active = false
  private disposed = false

  constructor(urls: AudioSources, listener = new AudioListener(), loader = new AudioLoader()) {
    this.urls = urls
    this.listener = listener
    this.context = listener.context
    this.loader = loader
    for (const key of ['count', 'bgm', 'goal', 'hit', 'boost'] as const) this.sounds.set(key, new Audio(listener))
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

  startCountdown(): void {
    if (this.disposed) return
    this.stop()
    this.resume()
    this.play('count')
    this.play('bgm', 3)
  }

  playHit(): void {
    this.playEffect('hit')
  }

  playBoost(): void {
    this.playEffect('boost')
  }

  playGoal(): void {
    if (this.disposed) return
    const now = this.context.currentTime
    this.play('goal')
    const bgm = this.sounds.get('bgm')!
    bgm.gain.gain.setValueAtTime(1, now)
    bgm.gain.gain.linearRampToValueAtTime(0, now + 2)
    // Stop only the BGM; the goal clip may have a longer natural tail.
    bgm.stop(2)
  }

  pause(): void {
    if (!this.disposed) this.setActive(false)
  }

  resume(): void {
    if (!this.disposed) this.setActive(true)
  }

  reset(): void {
    if (this.disposed) return
    this.stop()
    this.pause()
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
    // Start/Resume notifications arrive directly from the button handlers.
    const change = active ? this.context.resume() : this.context.suspend()
    void change.catch(error => console.warn('Could not change audio playback state.', error))
  }

  private play(key: keyof AudioSources, delay = 0): void {
    this.sounds.get(key)!.play(delay)
  }

  private playEffect(key: 'hit' | 'boost'): void {
    if (this.disposed) return
    const sound = this.sounds.get(key)!
    sound.stop()
    sound.disconnect()
    this.play(key)
  }

  private stop(): void {
    for (const sound of this.sounds.values()) {
      sound.stop()
      sound.disconnect()
      sound.offset = 0
      sound.gain.gain.cancelScheduledValues(this.context.currentTime)
      sound.gain.gain.setValueAtTime(1, this.context.currentTime)
    }
  }
}
