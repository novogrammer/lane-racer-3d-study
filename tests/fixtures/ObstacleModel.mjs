import { readFileSync } from 'node:fs'
import { ObstacleView } from '../../src/ObstacleView.ts'

const bytes = readFileSync(new URL('../../src/assets/models/obstacle-mine.glb', import.meta.url))
export const obstacleModelUrl = `data:model/gltf-binary;base64,${bytes.toString('base64')}`

export async function loadObstacleView(course, obstacles, size = 2) {
  if (!globalThis.ProgressEvent) globalThis.ProgressEvent = class extends Event {}
  const view = new ObstacleView(course, obstacles, size)
  await view.load(obstacleModelUrl)
  return view
}
