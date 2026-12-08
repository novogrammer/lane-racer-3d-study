import './style.scss'
import { GameApp } from './GameApp.ts'
import type { GameSettings } from './GameApp.ts'

// Prototype values; these are tuning parameters, not final game specifications.
const startDistance = 40
const pipeRadius = 7
const settings: GameSettings = {
  courseShape: 'tube',
  lighting: { spacing: 40, intensity: 100, distance: 40, decay: 2 },
  bloom: { strength: 0.3, radius: 0.2, threshold: 0.8 },
  course: {
    pipeRadius,
    segments: [
      // メインストレート
      { type: 'straight', length: 160 },

      // 右側の折り返し
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'straight', length: 24 },
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'turn', direction: 'right', radius: 32 },

      // くぼみへ入り、短いバックストレートへ
      { type: 'turn', direction: 'left', radius: 32 },
      { type: 'straight', length: 32 },
      { type: 'turn', direction: 'left', radius: 32 },

      // 左側の折り返しからメインへ戻る
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'turn', direction: 'right', radius: 32 },
      { type: 'straight', length: 24 },
      { type: 'turn', direction: 'right', radius: 32 },
    ],
  },
  startDistance,
  lapSeconds: 30,
  driveAcceleration: 24,
  finishStopSeconds: 2,
  laneMoveSeconds: 0.2,
  // 車幅は30度間隔の隣接レーン中心間の直線距離の75％にする。
  playerSize: 0.75 * 2 * pipeRadius * Math.sin(Math.PI / 12),
  obstacles: [
    // Fixed travel distances from the start, across both straights and curves.
    27, 82, 136, 191,
    228, 255, 282, 309, 337, 364, 391, 418,
    439, 455, 472, 488, 504, 521, 537, 553, 570, 586, 603, 619,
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
