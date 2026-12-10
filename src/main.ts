import './style.scss'
import { GameApp } from './GameApp.ts'
import type { GameSettings } from './GameApp.ts'

// Prototype values; these are tuning parameters, not final game specifications.
const startDistance = 40
const pipeRadius = 7
const settings: GameSettings = {
  courseShape: 'tube',
  lighting: {
    spacing: 40, color: 0xffffff, intensity: 100, distance: 40, decay: 2,
    angle: Math.PI / 3, penumbra: 0.3,
    hemisphere: { skyColor: 0xffffff, groundColor: 0x4b6570, intensity: 1.0 },
    shadow: { mapSize: 1024, near: 0.1, normalBias: 0.02 },
    fixture: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1, lightOffset: 1 },
  },
  bloom: { strength: 0.9, radius: 0.2, threshold: 1.0, resolutionScale: 0.5 },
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
  boostGates: [
    { id: 'boost-1', distance: startDistance + 60, lane: 3, length: 2 },  // メインストレート・中央
    { id: 'boost-2', distance: startDistance + 355, lane: 2, length: 2 }, // バックストレート・中央の左隣
    { id: 'boost-3', distance: startDistance + 607, lane: 4, length: 2 }, // 最後のカーブ出口付近・中央の右隣
  ],
  boostGateAppearance: { innerDiameter: 4.8, tubeDiameter: 0.08, centerHeight: 1.98, emissiveIntensity: 2 },
  boostSpeedMultiplier: 2,
  boostDurationSeconds: 1,
  camera: { minVerticalFov: 60, normalVerticalFov: 70, maxVerticalFov: 80, followDistance: 13, positionOffsetY: 0, lookAhead: 6, targetOffsetY: 0 },
}

const app = new GameApp(document.querySelector<HTMLDivElement>('#app')!, settings)

import.meta.hot?.dispose(() => {
  void app.dispose().catch(error => console.error('描画リソースの解放に失敗しました。', error))
})

void app.start().catch(async error => {
  console.error('3Dレーンレースの初期化に失敗しました。', error)
  await app.dispose()
}).catch(error => console.error('描画リソースの解放に失敗しました。', error))
