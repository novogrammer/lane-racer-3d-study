import { readFileSync } from 'node:fs'
import { PlayerView } from '../../src/PlayerView.ts'

const bytes = readFileSync(new URL('../../src/assets/models/player.glb', import.meta.url))
const url = `data:model/gltf-binary;base64,${bytes.toString('base64')}`

export async function loadPlayerView(size = 1.2) {
  if (!globalThis.ProgressEvent) globalThis.ProgressEvent = class extends Event {}
  const view = new PlayerView(size)
  await view.load(url)
  return view
}
