import './style.scss'
import { GameApp } from './GameApp.ts'
import type { GameSettings } from './GameApp.ts'

// Prototype values; these are tuning parameters, not final game specifications.
const settings: GameSettings = {
  course: {
    pipeRadius: 7,
    segments: [
      { type: 'straight', length: 80 },
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'straight', length: 55 },
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'straight', length: 80 },
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'straight', length: 55 },
      { type: 'turn', direction: 'right', radius: 32 },
    ],
  },
  startDistance: 40,
  lapSeconds: 30,
  driveAcceleration: 24,
  laneMoveSeconds: 0.2,
  playerSize: 1.2,
  obstacles: [
    // Fixed centerline positions. Lanes are randomized when starting each run.
    { id: 'exit-4', distance: 6, lane: 3, length: 2 },
    { id: 'straight-1-a', distance: 20, lane: 3, length: 2 },
    { id: 'straight-1-b', distance: 65, lane: 3, length: 2 },
    { id: 'exit-1', distance: 136, lane: 3, length: 2 },
    { id: 'straight-2-a', distance: 152, lane: 3, length: 2 },
    { id: 'straight-2-b', distance: 172, lane: 3, length: 2 },
    { id: 'exit-2', distance: 242, lane: 3, length: 2 },
    { id: 'straight-3-a', distance: 264, lane: 3, length: 2 },
    { id: 'straight-3-b', distance: 292, lane: 3, length: 2 },
    { id: 'exit-3', distance: 372, lane: 3, length: 2 },
    { id: 'straight-4-a', distance: 388, lane: 3, length: 2 },
    { id: 'straight-4-b', distance: 408, lane: 3, length: 2 },
  ],
  obstacleSize: 2,
  obstaclePenalty: { resistance: 50, durationSeconds: 0.35 },
  camera: { minVerticalFov: 60, maxVerticalFov: 70, followDistance: 19, height: 2, lookAhead: 6, targetDepth: 5.5 },
}

const app = new GameApp(document.querySelector<HTMLDivElement>('#app')!, settings)

import.meta.hot?.dispose(() => {
  void app.dispose().catch(error => console.error('描画リソースの解放に失敗しました。', error))
})

void app.start().catch(async error => {
  console.error('3Dレーンレースの初期化に失敗しました。', error)
  await app.dispose()
}).catch(error => console.error('描画リソースの解放に失敗しました。', error))
