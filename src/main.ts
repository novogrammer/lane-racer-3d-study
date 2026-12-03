import './style.scss'
import { GameApp } from './game-app.ts'

// Prototype values; these are tuning parameters, not final game specifications.
const settings = {
  course: { straightLengths: [80, 55] as const, turnRadius: 32, pipeRadius: 7 },
  lapSeconds: 30,
  playerSize: 1.2,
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
