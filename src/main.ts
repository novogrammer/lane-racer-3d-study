import './style.scss'
import { GameApp } from './GameApp.ts'
import type { GameSettings } from './GameApp.ts'

// Prototype values; these are tuning parameters, not final game specifications.
const startDistance = 40
const settings: GameSettings = {
  courseShape: 'tube',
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
  startDistance,
  lapSeconds: 30,
  driveAcceleration: 24,
  finishStopSeconds: 2,
  laneMoveSeconds: 0.2,
  playerSize: 1.2,
  obstacles: [
    // Fixed travel distances from the start, across both straights and curves.
    20, 60, 100, 140,
    167, 187, 207, 227, 247, 267, 287, 307,
    322, 334, 346, 358, 370, 382, 394, 406, 418, 430, 442, 454,
  ].map((distance, index) => ({
    id: `obstacle-${index + 1}`,
    distance: startDistance + distance,
    lane: 3, // Randomized when starting each run.
    length: 2,
  })),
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
