import type { GameSession } from './GameSession.ts'

export interface AudioSources {
  count: string
  bgm: string
  goal: string
}

/** Owns decoded clips, playback nodes and a clock that can pause with the game. */
export class GameAudio {
  private readonly context: AudioContext
  private readonly urls: AudioSources
  private readonly buffers = new Map<keyof AudioSources, AudioBuffer>()
  private readonly sources = new Set<AudioBufferSourceNode>()
  private bgmGain: GainNode | undefined
  private active = false
  private started = false
  private finished = false
  private disposed = false

  constructor(urls: AudioSources, context = new AudioContext()) {
    this.urls = urls
    this.context = context
  }

  async load(): Promise<void> {
    await Promise.all((Object.keys(this.urls) as (keyof AudioSources)[]).map(async key => {
      const response = await fetch(this.urls[key])
      if (!response.ok) throw new Error(`Could not load audio: ${this.urls[key]}`)
      const buffer = await this.context.decodeAudioData(await response.arrayBuffer())
      this.buffers.set(key, buffer)
    }))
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
      const now = this.context.currentTime
      const remaining = session.phase === 'countdown' ? 3 - session.countdownElapsed : 0
      if (session.phase === 'countdown') this.play('count', now, session.countdownElapsed)
      this.bgmGain = this.context.createGain()
      this.bgmGain.gain.value = 1
      this.bgmGain.connect(this.context.destination)
      this.play('bgm', now + remaining, session.elapsed, this.bgmGain, true)
    }
    if (session.phase === 'result' && !this.finished) {
      this.finished = true
      const now = this.context.currentTime
      this.play('goal', now)
      this.bgmGain!.gain.setValueAtTime(1, now)
      this.bgmGain!.gain.linearRampToValueAtTime(0, now + 2)
      // Stop only the BGM; the goal clip may have a longer natural tail.
      for (const source of this.sources) if (source.loop) source.stop(now + 2)
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.stop()
    this.buffers.clear()
    await this.context.close()
  }

  private setActive(active: boolean): void {
    if (this.active === active) return
    this.active = active
    // sync() is called directly by Start/Resume clicks, preserving user activation.
    const change = active ? this.context.resume() : this.context.suspend()
    void change.catch(error => console.warn('Could not change audio playback state.', error))
  }

  private play(key: keyof AudioSources, when: number, offset = 0, output: AudioNode = this.context.destination, loop = false): void {
    const buffer = this.buffers.get(key)!
    if (!loop && offset >= buffer.duration) return
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.loop = loop
    source.connect(output)
    source.onended = () => {
      source.disconnect()
      this.sources.delete(source)
    }
    this.sources.add(source)
    source.start(when, loop ? offset % buffer.duration : offset)
  }

  private stop(): void {
    for (const source of this.sources) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    this.sources.clear()
    this.bgmGain?.disconnect()
    this.bgmGain = undefined
    this.started = false
    this.finished = false
  }
}
