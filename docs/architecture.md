# 豪雪の渋谷 VR シミュレーター: アーキテクチャ v0.2

> Claude Code の Gate G0 調査（2026-12-07、naisui-3d `bcef623`、[survey-naisui-3d.md](survey-naisui-3d.md)）を反映した**設計案**。破線は MVP の後の段階（G4・G5）の部分を表す。積雪面の方式は G2 で決める。
>
> 目的: Claude Code に一括実装させず、モジュールごとに検証・交換・最適化する。
> M01〜M10 は仕様書のモジュール ID。M10 SnowGrounding は G0 調査で必要と分かって追加したもの。

## 1. システム構成図

```mermaid
flowchart TB
  subgraph SOURCES[データソース]
    P[PLATEAU 渋谷区 2025<br/>建物 LOD2 3D Tiles]
    D[地理院 1m DEM<br/>dem1a_png]
    C[渋谷の設定<br/>中心座標・groundHeight・ジオイド高]
    R[PLATEAU 道路 LOD2 MVT<br/>車道の面 → 除雪マスク PNG]
  end

  subgraph CORE[naisui-3d から写して削る]
    X[CoordinateSystem<br/>ECEF → 局所座標]
    T[M01 CityDataAdapter<br/>PLATEAU 建物タイル]
    G[TerrainAdapter<br/>地理院 DEM・ジオイド補正]
    K[TileManager<br/>読み込み範囲・メモリ・Scheduler]
  end

  subgraph SNOW[積雪ドメイン: 新規]
    S[M02 ScenarioStore<br/>積雪深 0〜300cm・視点・演出]
    M[M03 SnowSurfaceModel<br/>雪の層を重ねる（G2 で決定）]
    V[M04 SnowMaterial<br/>雪の質感]
    F[M05 SnowfallEffect<br/>降雪粒子]
    Q[M06 ClearanceMask<br/>仮想除雪]
    H[M10 SnowGrounding<br/>雪面の上の足元の高さ]
  end

  subgraph UX[体験]
    UI[PC UI<br/>スライダー・積雪の高さの表示]
    CAM[M07 CameraExperience<br/>俯瞰・地上・視点の保存]
    XR[M08 XRAdapter<br/>VR 移動・スナップ回転]
    DG[M09 CaptureDiagnostics<br/>FPS・タイル・メモリ]
  end

  THREE[three.js Renderer<br/>都市・地形・雪を合成]

  subgraph DEVICES[実行環境]
    PC[PC ブラウザ]
    QUEST[Meta Quest 3<br/>ブラウザ + WebXR]
  end

  P --> T
  D --> G
  C --> X
  R -.-> Q
  X --> T
  X --> G
  CORE -->|地表の高さ・建物| SNOW
  UI -->|操作| S
  S --> M
  S --> V
  S -.-> F
  S -.-> Q
  Q -.-> M
  M -->|今の雪の高さ| H
  H --> CAM
  H --> XR
  XR -->|XR セッション・頭の位置| K
  CORE --> THREE
  SNOW --> THREE
  UX --> THREE
  THREE --> DEVICES

  classDef future stroke-dasharray: 5 5,stroke:#888;
  class R,Q,F future;
```

**重要な設計判断**
- 描画エンジンは **three.js + 3d-tiles-renderer**。CesiumJS は使わない。
- Google Photorealistic 3D Tiles は使わない。地表を分けて扱える **地理院 DEM + PLATEAU 建物**を採用する。
- `naisui-3d` の `main.ts` は丸ごと移さない。必要な部分を抜き出してモジュールに分ける。
- Cesium 向けの降雪の GitHub 実装は、アルゴリズムと見た目の参考にとどめる。
- タイルの管理（TileManager）には、VR 中も `Scheduler.setXRSession(session)` と XR カメラの位置を渡し続ける。渡さないと VR の中でタイルが読まれない。
- 画面の UI（メニュー・ボタン列・切り替えスイッチ・積雪の操作・操作の説明）は `src/ui` に置き、アプリ（`main.ts`）と Storybook（`src/stories`）の両方から使う。Storybook は本物の `index.html` と `style.css` を読むので、アプリの UI を直すと Storybook も変わる。
- 街に置く 3D モデル（ハチ公像、サンタ）は `src/figures` に置く。ハチ公像は地面に立てるだけで、雪の層がその上に描かれて埋まる。サンタは屋根の雪（`roof-snow.ts`）が見つけた外側のへりから座る場所を選び、屋根の雪の厚さだけ持ち上がる。モデルの出典と軽くした手順は README。

## 2. コンポーネントの責務・依存

```mermaid
flowchart LR
  UI[PC UI / VR UI] --> STORE[M02 ScenarioStore]
  STORE --> SNOW[M03 SnowSurfaceModel]
  STORE --> CAM[M07 CameraExperience]
  STORE -.-> FX[M05 SnowfallEffect]
  STORE -.-> CLEAR[M06 ClearanceMask]
  DEM[TerrainAdapter] --> SNOW
  DEM --> FLOOR[M10 SnowGrounding]
  BLDG[M01 CityDataAdapter] --> FLOOR
  BLDG --> RENDER[three.js Renderer]
  CLEAR -.-> SNOW
  SNOW --> FLOOR
  SNOW --> RENDER
  FX -.-> RENDER
  FLOOR --> CAM
  FLOOR --> VR[M08 XRAdapter]
  CAM --> RENDER
  VR --> RENDER
```

UI は ScenarioStore だけを操作し、描画の中身には直接触れない（仕様書 3.2）。

| モジュール | 変更してよい範囲 | 単独で確認すること |
|---|---|---|
| M01 CityDataAdapter | PLATEAU タイルの取得・LOD・表示範囲 | 雪なしの渋谷が表示できる |
| TerrainAdapter | 1m DEM・標高変換・地形のレイキャスト | 建物と地面の高さが合う |
| M02 ScenarioStore | 積雪深 0〜300cm、演出、視点などの状態 | PC と VR が同じ状態を参照する |
| M03 SnowSurfaceModel | 地形の上の雪面の高さ・形、高さの変化のなめらかさ | 高さが変わり、元の地形の高さは失われない |
| M10 SnowGrounding | 地表・建物・雪面から足元の高さを決める | PC の地上視点と VR で雪面に立てる |
| M04 SnowMaterial | 雪の色・質感・陰影 | ほかの機能を変えずに見た目だけ変えられる |
| M05 SnowfallEffect | 降雪粒子・風 | OFF にすると処理負荷が下がる |
| M06 ClearanceMask | 仮想除雪の領域・雪の壁 | 幅 5.5m 以上の車道だけ雪を除ける（`?clear=1`） |
| M07 CameraExperience | 俯瞰・地上の視点、視点の保存（naisui-3d の `street.ts` が元） | 同じ視点のまま 0cm と設定値を見比べられる |
| M08 XRAdapter | Quest 3 の入出力・移動 | VR の中でもタイルの読み込みと移動が続く |
| M09 CaptureDiagnostics | FPS・タイル・メモリの表示（naisui-3d の `vr-debug.ts` が元） | G2・G4 の計測値を取れる |

## 3. 積雪スライダーのデータフロー

```mermaid
sequenceDiagram
  actor User as 利用者
  participant UI as PC UI / VR UI
  participant State as ScenarioStore
  participant Snow as SnowSurfaceModel
  participant Shader as GPU Shader
  participant Floor as SnowGrounding
  participant XR as XRAdapter / CameraExperience

  User->>UI: 積雪深 150cm を指定
  UI->>State: setSnowDepthCm(150)
  State->>Snow: 目標 1.5 m
  loop 毎フレーム（描画ループ）
    Snow->>Snow: 今の高さを目標へ少し近づける
    Snow->>Shader: uniform を更新
    Snow->>Floor: 今の雪の高さ
    Floor->>XR: 足元 = 地表 + 今の雪の高さ
    XR-->>User: 視点が雪面と一緒になめらかに上がる
  end
  Note over Snow,Shader: メッシュは作り直さない
  Note over Floor,XR: 視点を急に跳ばさない（仕様書 F03・9章）
```

## 4. Gate と判断ポイント

```mermaid
flowchart LR
  G0[G0 完了<br/>naisui-3d 調査] --> G1[G1 渋谷の都市・DEM<br/>PC / Quest 3]
  G1 --> G2[G2 積雪方式の比較<br/>地形変位 vs 別の雪面]
  G2 --> G3[G3 足元・VR・同視点比較]
  G3 --> G4[G4 降雪・質感と性能]
  G4 -.-> G5[G5 仮想除雪・雪壁]
```

### G2 の比較対象

- **案 A: 地形のシェーダーで地面そのものを持ち上げて白くする**。地形タイルを二重に読まずに済む。元の地面の高さが要る処理（当たり判定、0cm との比較）に影響がないかを確かめる。
- **案 B: 地形とは別の雪面を重ねる**。建物との交差、タイルの負荷、VR の描画負荷を比べる。
- どちらにするかは、PC と Quest 3 で見た目・FPS・メモリを比べてから決める。
- **結果（2026-12-07）：PC で比べて案B を採用。** 見た目は同じで、増える負荷はドローコール +7〜11 程度。Quest 3 での計測が残る（[g2-snow-surface.md](g2-snow-surface.md)）。

## 5. Claude Code への作業境界

1. **G1**: `naisui-3d` の必要な部分だけを `snow` に移し、渋谷の PLATEAU LOD2 と地理院 1m DEM を表示する。PC の地上視点（`street.ts`）も移す。雪の機能は作らない。
2. **G2**: `SnowSurfaceModel` を単独で作り、2つの方式を比べる。0/50/150/300cm を同じ位置で撮ったキャプチャと計測値を出す。
3. **G3**: `SnowGrounding`、`CameraExperience`（同視点比較）、WebXR だけを調整する。`Scheduler.setXRSession(session)` と XR カメラの変換は残す。
4. **G4**: three.js 向けの降雪と質感を独立して加える。Cesium 向けコードをそのまま移すことは前提にしない。
5. **G5**: 道路 LOD2（ベクトルタイル）の車道の面で、仮想除雪を実装した（2026-12-07、PC で確認。Quest 3 での計測が残る）。

各 Gate で **変更ファイル、採用理由、性能計測、未解決課題、戻し方** を記録する。

## 6. 参照 GitHub

- [naisui-3d](https://github.com/junhongo-ccs/naisui-3d): 基盤
- [PLATEAU Streaming Tutorial](https://github.com/Project-PLATEAU/plateau-streaming-tutorial): 3D Tiles の参考
- [Cesium Snow Demo](https://github.com/ccwq/cesium-snow-demo): 降雪の表現の参考のみ
- [Snow Rendering in Cesium](https://github.com/HuYuxin/CIS565FinalProjectCesiumSnow): 雪シェーダーの参考のみ
- [PLATEAU SDK for Unity](https://github.com/Project-PLATEAU/PLATEAU-SDK-for-Unity): 今回は使わない
- [OpenFOAM Snow Simulation](https://github.com/Project-PLATEAU/openfoam-snow-sim-tool): 今回は使わない

*この図は設計案で、Claude Code の G0 調査に基づく。渋谷のデータを実際に描けるかと、雪面の方式は G1・G2 で確定する。*
