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
    { id: 'straight-1', distance: 65, lane: 3, length: 2 },
    { id: 'straight-2', distance: 155, lane: 4, length: 2 },
    { id: 'straight-3', distance: 275, lane: 2, length: 2 },
  ],
  obstacleSize: 2,
  obstaclePenalty: { resistance: 30, durationSeconds: 0.25 },
  camera: { verticalFov: 60, followDistance: 19, height: 2, lookAhead: 6, targetDepth: 5.5 },
}

const app = new GameApp(document.querySelector<HTMLDivElement>('#app')!, settings)

import.meta.hot?.dispose(() => {
  void app.dispose().catch(error => console.error('描画リソースの解放に失敗しました。', error))
})

void app.start().catch(async error => {
  console.error('3Dレーンレースの初期化に失敗しました。', error)
  await app.dispose()
}).catch(error => console.error('描画リソースの解放に失敗しました。', error))
