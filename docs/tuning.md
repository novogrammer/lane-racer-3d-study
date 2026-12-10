# 現在の調整値

挙動の説明は[ゲーム仕様](./game-spec.md)、計算方法と所有関係は[実装方針](./implementation-plan.md)を参照。この文書は現在採用している値を確認・調整するための参照表であり、値を永久に固定する要件ではない。設定変更時は該当表を更新する。テストは主に挙動と入力値からの関係を確認し、ここにある数値を一律に複写しない。

## コースと走行

主な設定場所は`src/main.ts`の`settings`。

| 設定 | 現在値 | 意味 |
| --- | --- | --- |
| `courseShape` | `tube` | 基本の表示。`half-pipe`は比較用 |
| `course.pipeRadius` | 7 | 断面半径。底面は世界Y=0、断面中心はY=7 |
| `course.segments` | 下記の凹型 | 順に接続する直線と左右90度円弧 |
| `startDistance` | 40 | コース定義の始点からの開始位置 |
| `lapSeconds` | 30秒 | 通常速度を`course.length / lapSeconds`で求める基準。制限時間ではない |
| `driveAcceleration` | 24 | 駆動による加速係数 |
| `finishStopSeconds` | 2秒 | 通常速度から一定減速度で止まる基準時間 |
| `laneMoveSeconds` | 0.2秒 | 1レーン分の移動時間 |
| 固定時間刻み | 1/120秒 | `Run.stepSeconds`。描画FPSとは独立 |
| 発進速度 | 0 | GO!から加速する |

コースの順序は、直線160 → 右R32 → 直線24 → 右R32 → 右R32 → 左R32 → 直線32 → 左R32 → 右R32 → 右R32 → 直線24 → 右R32。右・左は90度円弧を表す。全長は約642.12、直線の合計240、円弧の割合は約63％となる。通常速度は約21.40。測定時の完走時間や減速率は[開発履歴](./development-history.md)に記録し、調整値から常に保証される結果とは区別する。

## カメラ

設定場所は`settings.camera`。オフセットは断面中心が基準で、正は上、負は下。

| 設定 | 現在値 | 意味 |
| --- | --- | --- |
| `followDistance` | 13 | 同じ進行位置から接線方向に後退する距離 |
| `positionOffsetY` | 0 | カメラ位置のYオフセット |
| `lookAhead` | 6 | 注視点の接線方向の先読み距離 |
| `targetOffsetY` | 0 | 注視点のYオフセット |
| `minVerticalFov` | 60度 | 速度0の縦FOV |
| `normalVerticalFov` | 70度 | 通常速度の縦FOV |
| `maxVerticalFov` | 80度 | ブースト釣り合い速度以上の縦FOV上限 |

現在、カメラと注視点の世界Yはどちらも7。速度とFOVの関係はこの設定では`60 + 10 * clamp(speed / normalSpeed, 0, 2)`になる。

## 障害物と加速ゲート

| 設定 | 現在値 | 意味 |
| --- | --- | --- |
| 障害物の数と密度 | 序盤4・中盤8・終盤12、計24 | 後半ほど間隔を狭くする |
| `obstacleSize` | 2 | 機雷モデルの横幅。縦横比を維持 |
| 障害物の`length` | 2 | 中心線距離での判定長 |
| `obstaclePenalty.resistance` | 50 | 接触後の追加抵抗 |
| `obstaclePenalty.durationSeconds` | 0.35秒 | 追加抵抗の持続時間 |
| `boostSpeedMultiplier` | 2 | ブースト中の釣り合い速度／通常速度 |
| `boostDurationSeconds` | 1秒 | ブーストの持続時間 |
| ゲートの`length` | 2 | 中心線距離での判定長 |
| ゲート通過後の抽選除外範囲 | 0〜20、両端を含む | ゲートから進行方向へこの距離の障害物は同じレーンを除外 |
| ゲートの`innerDiameter` | 4.8 | リング内径 |
| ゲートの`tubeDiameter` | 0.08 | リングの線径。外径は4.96 |
| ゲートの`centerHeight` | 1.98 | コース表面から内向き法線方向への中心位置。下端は約0.5埋まる |
| ゲートの`emissiveIntensity` | 2 | 一定の発光強度 |
| ゲートの色・材質 | `0x66ff66`、roughness 0.6、metalness 0 | `BoostGateView`内の表示設定 |

配置距離はスタートから中心線に沿った距離。実際の配置距離には`startDistance`を加える。

| 区間 | 障害物の距離 |
| --- | --- |
| 序盤 | 27、82、136、191 |
| 中盤 | 228、255、282、309、337、364、391、418 |
| 終盤 | 439、455、472、488、504、521、537、553、570、586、603、619 |

| ゲート | 距離 | レーン（0〜6、中央3） | 場所 |
| --- | ---: | ---: | --- |
| 1 | 60 | 3 | メインストレート |
| 2 | 355 | 2 | バックストレート、左カーブ出口から約10先 |
| 3 | 607 | 4 | 最後の右カーブ出口から約5先 |

この配置では距離364の障害物からレーン2、619の障害物からレーン4を除き、各6候補から抽選する。その他は7候補。

## モデルと演出

材質ごとに結合済みの素材はPlayerが12メッシュ・12材質、機雷が7メッシュ・7材質。これは現在の素材の構成で、実装が必要とする条件は「1材質1メッシュ」と発光部分の独立性。Playerの`11 Cyan | thrust core`は名前で参照するため維持する。GLBの生寸法や材質の並び順はテストで固定しない。

| 項目 | 現在値・計算 | 設定場所 |
| --- | --- | --- |
| 車幅 | 隣接レーン中心間の直線距離の75％、`0.75 * 2 * r * sin(15度)`。約2.72 | `settings.playerSize` |
| 車体の表面オフセット | `playerSize / 2 + 0.03` | `GameApp.updateView()` |
| 車体の概寸 | 幅約2.72・高さ約1.33・奥行き約3.38 | GLBと車幅からの換算値 |
| 中央レーンの車体下端の隙間 | 約0.73 | 配置とモデル寸法からの換算値 |
| 鼻先の回頭 | 最大20度、`sin(πp)²` | `PlayerView.update()` |
| 推進器の発光倍率 | 通常5・ブースト20・ダメージ演出中1 | `PlayerView` |
| 機雷の表面オフセット | モデル高さの半分 + 0.03 | `ObstacleView` |
| 機雷の概寸 | 幅2・高さ約2.24・奥行き約1.90 | GLBと横幅からの換算値 |
| 機雷の発光倍率 | 0.5〜5.5、周期0.5秒 | `ObstacleView`のTSL |
| フラッシュ表示時間 | 接触後0.5秒 | `Player`・`PlayerView` |
| フラッシュ拡大 | 0.75 → 3.0、線形 | `PlayerView` |
| フラッシュのフェード | 最初の0.25秒はalpha 1、最後の0.25秒で0へ | `PlayerView` |
| フラッシュの基準幅 | 車幅の1.5倍の正方形 | `PlayerView` |

素材の発光強度そのものはGLBを維持し、ゲーム側では上記の倍率を掛ける。生の発光強度を二重に固定管理しない。

## コース表面と照明

| 項目 | 現在値 | 設定場所 |
| --- | --- | --- |
| 路面 | 色`0x7398a5`、roughness 0.6、metalness 0、FrontSide | `CourseView` |
| パネル継ぎ目 | 目安間隔8、幅0.18、色`0x6b8d99`、roughness 0.9 | `CourseView` |
| レーン模様 | 幅0.05、色`0xc9e0e5` | `CourseView` |
| チェッカー帯 | 奥行き2、表面オフセット0.05、進行方向2列、断面方向22マス（半径から算出） | `StartFinishView` |
| チェッカー帯の材質 | roughness 0.6、metalness 0、DoubleSide | `StartFinishView` |
| 曲面分割 | ハーフパイプ36、チューブ72。進行方向は区間長に対し約1.5間隔 | `CourseView` |
| 器具 | 半径0.5の球体、経度16・緯度12分割、roughness 1、metalness 0 | `CourseLighting` |

パネル数は全長から整数へ丸めるため、現在は80区画・約8.03間隔。照明器具は下記の間隔設定から16灯・約40.13間隔となる。これらは導出値。

`settings.lighting`は次の値を使う。`shadow.mapSize`は縦横へ適用し、影用カメラのfarは`distance`と同じ値を使う。

```ts
lighting: {
  spacing: 40, color: 0xffffff, intensity: 100, distance: 40, decay: 2,
  angle: Math.PI / 3, penumbra: 0.3,
  hemisphere: { skyColor: 0xffffff, groundColor: 0x4b6570, intensity: 1.0 },
  shadow: { mapSize: 1024, near: 0.1, normalBias: 0.02 },
  fixture: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1, lightOffset: 1 },
}
```

`angle`は片側の角度なので全角120度。`fixture.lightOffset`は器具中心から下方への光源距離。後方から順に4灯の強度は`intensity × [1-p, 1, 1, p]`。器具自体の発光はこのフェードで変更しない。

## Bloomと描画解像度

| 設定 | 現在値 | 意味 |
| --- | --- | --- |
| `settings.bloom.strength` | 0.9 | にじみの強さ |
| `settings.bloom.radius` | 0.2 | にじみの広がり |
| `settings.bloom.threshold` | 1.0 | 抽出する輝度の閾値 |
| `settings.bloom.resolutionScale` | 0.5 | 最初の内部画像の縦横を描画解像度の半分にする |
| pixelRatio | `min(devicePixelRatio, 2)` | `GameApp.resize()`。DOM UIは対象外 |
| Bloom初期状態 | ON | Inspectorで比較用に切り替え可能。保存せず再読み込みでON |

## UIと音

| 項目 | 現在値 | 設定場所 |
| --- | --- | --- |
| カウントダウン | 3 → 2 → 1、各1秒 | `GameSession` |
| GO! | 走行開始後1秒 | `GameUI` |
| 音のゲイン | 1（素材の100％） | `GameAudio` |
| BGM開始予約 | スタートから3秒後 | `GameAudio`。カウントダウンと合わせる |
| ゴール後のBGMフェード | 2秒 | `GameAudio` |
| ポーズの黒い層 | 不透明度50％ | `style.scss` |
| UI単位 | `0.25dvh`、高さ400px時に1単位=1px | `style.scss` |
| 四隅のUI | 基本の1.5倍 | `style.scss` |
| Webフォント | Noto Sans JP Black、weight 900 | `index.html`・`style.scss` |

UIの各部寸法・余白・配色は`style.scss`、音素材の内容は`src/assets/audio/`を参照。BGMの制作メモはゲーム仕様の音の節に残す。
