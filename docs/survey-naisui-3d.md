# 調査結果：naisui-3d の再利用可否（依頼1 / Gate G0）

- 調査日: 2026-12-07
- 対象: `C:\github\naisui-3d`（最新コミット `bcef623`）
- コードは変更していない。行番号は上記コミット時点のもの。

## 0. 結論

1. **描画エンジンは CesiumJS ではなく three.js + 3d-tiles-renderer**。仕様書と構成図にある「CesiumJS + WebXR」は誤りなので直す。WebXR は three.js に標準で入っていて、Quest 3 での動作実績もある。仕様書の未決事項3「Cesium と WebXR の両立」は、この構成では問題にならない。
2. 地面と建物の出し方は2通りある。**雪には「地理院 1m DEM + PLATEAU 建物」（`/plateau/` ページの構成）を使う**。Google Photorealistic 3D Tiles は地面と建物が一枚のメッシュになっていて地面だけを取り出せないため、「地表からの相対高さ」で雪を置けない。さらに Google は 1日 100 回の枠がある。
3. **浸水の水面を持ち上げる仕組み（頂点シェーダーで高さを足す）が、そのまま積雪深に転用できる**。
4. 渋谷区の PLATEAU（2025年度）には、テクスチャ付き LOD2 の建物と LOD3 の道路の 3D Tiles がある。地理院の 1m DEM もスクランブル交差点で取れた。
5. 状態管理の仕組みはない。`main.ts`（1432行）に浸水専用の処理と一緒に詰まっている。import して使うより、**必要な部分を snow 側へ写して削る**ほうが早い。

## 1. 技術スタック

| 項目 | 内容 | 根拠 |
|---|---|---|
| ビルド | Vite 8、TypeScript 7（strict） | `package.json`, `tsconfig.json` |
| 3D | three 0.186.1（MIT） | `package.json`, `node_modules/three/package.json` |
| 3D Tiles | 3d-tiles-renderer 0.5.3（Apache-2.0） | 同上 |
| レイキャスト高速化 | three-mesh-bvh 0.9.16（MIT） | 同上 |
| UI | フレームワークなし（素の DOM） | `CLAUDE.md` の「構成」 |
| テスト | なし（typecheck とブラウザでの目視） | `CLAUDE.md` の「コマンド」 |
| 配信 | GitHub Pages（Actions） | `.github/workflows/deploy.yml`, `vite.config.ts` |
| Quest 実機確認 | `npm run dev:https`（LAN 公開 + 自己署名 HTTPS） | `vite.config.ts` |

## 2. 都市データ（3D Tiles）の読み込み

- PLATEAU の b3dm は Draco 圧縮 glTF + `CESIUM_RTC`。`GLTFExtensionsPlugin({ rtc: true, dracoLoader })` が必須（`src/main.ts:296-302`）。
- 建物は `createBuildings()`（`src/main.ts:428-447`）。`/plateau/` ではテクスチャなし LOD2 を灰色の `MeshLambertMaterial` で描く。
- タイルの URL は PLATEAU カタログ API（`https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets`）から `scripts/build-catalog.mjs` が `src/data/cities.json` に書き出す。**対象は内水浸水（ifld）のある 28 市町村だけなので、渋谷区は入っていない**。渋谷用の設定は自分で作る。
- 読み込む範囲は `LoadRegionPlugin` で切り（`src/terrain.ts:84-90`）、範囲外は `renderer.clippingPlanes` で描かない（`src/main.ts:174-188`）。
- タイルを覚えておくメモリの上限は機器ごとに決めている。Quest は 0.4〜0.6 GB（`src/main.ts:58-60`）。上限に達すると新しいタイルが断られ、欠けたままになる。

## 3. 地形・標高

- `GSITerrainPlugin extends TerrainRGBMeshPlugin`（`src/terrain.ts:8-29`）が地理院の DEM PNG を地形にし、`decodeElevation` でジオイド高を足して PLATEAU の楕円体高にそろえる。
- 10m の DEM（`dem_png`）と 1m のレーザー測量 DEM（`dem1a_png`, z16）を切り替えられる（`src/terrain.ts:36-37`）。10m は谷で 3〜5m 高く出る。
- **地形のメッシュは平らで、起伏は GPU で付けている**。起伏を含めた当たり判定は、`group` 経由のプラグインの `raycastTile` だけが行う（`src/main.ts:1025-1033`）。
- 地理院は海などのタイルに 404 を返す。`window.fetch` を包んで差し替えている（`src/terrain.ts:57-69`）。

## 4. 座標系

- `world` グループで ECEF を市の中心の局所座標に変換する。x = 東、y = 上、z = 南（m）。y = 0 は `cities.json` の `groundHeight`（`src/main.ts:97-112`）。
- `toLocal(lat, lon, 標高)` と `toLatLon(p)`（`src/main.ts:114-130`）。
- 渋谷用には、中心の緯度経度、`groundHeight`、`geoidHeight`（地理院のジオイド API。`scripts/build-catalog.mjs` に呼び方がある）を用意する。

## 5. 状態管理・UI

- **状態をまとめる仕組みはない**。`main.ts` のモジュール変数（`let city`, `useGoogle`, `waterTarget` など）を、UI のイベントが直接書き換えている。例：`opacity` のスライダーがマテリアルを直接変える（`src/main.ts:682-689`）。
- 仕様書の M02 ScenarioStore は新しく作ることになる。

## 6. 雪に転用できる仕組み

- **浸水の水面の持ち上げ**（`src/main.ts:310-339`, `1330-1332`）
  - 頂点ごとの `lift`（m）と uniform の `waterLevel` を掛けた分だけ、上向きに頂点を動かす（`onBeforeCompile`）。
  - 目標値に向けて毎フレーム少しずつ動かすので、なめらかに上下する。
  - 積雪深のスライダー（0〜300cm）に同じ考え方が使える。メッシュを作り直さず uniform を変えるだけなので、仕様書 F02 の「変更時に不要なメッシュ再生成を避ける」を満たせる。
- 当たり判定で、表示上の持ち上げを足して戻すやり方（`src/main.ts:1053-1054`）。雪の上を歩くときの足元の高さにも同じ補正が要る。

## 7. WebXR（Quest）

| 項目 | 内容 | 根拠 |
|---|---|---|
| 開始 | `renderer.xr.enabled = true` と `VRButton` | `src/main.ts:87`, `1172-1182` |
| 移動 | 左スティックで視線の向きへなめらかに移動、右スティックで 45° のスナップ回転と上昇・下降、高さに応じて速さを変える、Y でスタート地点へ | `src/vr.ts:23-42` |
| 足元 | 地面と建物へ下向きにレイを飛ばして床の高さを決める | `src/vr.ts:107-160` |
| **必須の処理** | VR に入るとき `Scheduler.setXRSession(session)`、出るとき `null`。呼ばないと VR の中でタイルが読まれない | `src/main.ts:1232-1240` |
| XR カメラ | 親がないので、リグの行列を掛けてからタイルに渡す | `src/main.ts:1349-1356` |
| 読み込み待ち | 最初の読み込みが終わるまで VR ボタンを止め、スタート地点のタイルを先に読む | `src/main.ts:1189-1197`, `1364-1388` |

仕様書 F03 は「急激な強制移動を避ける、必要ならテレポート」としている。今の移動はなめらか移動とスナップ回転の組み合わせ。テレポートは手の地図からの移動（`src/vr-minimap.ts`）にしかない。

## 8. ライセンス・利用条件

| 対象 | 状態 | 対応 |
|---|---|---|
| naisui-3d | **LICENSE ファイルがない** | 自分（または組織）のコードなら snow へ写してよいが、公開するなら snow 側でライセンスを決める |
| three / three-mesh-bvh | MIT | 著作権表示を残す |
| 3d-tiles-renderer | Apache-2.0 | 同上（NOTICE があれば同梱） |
| PLATEAU データ | 国交省の利用規約 | 出典の表記が必要。条件は規約の最新版で確認する |
| 地理院タイル | 出典の表記が必要 | naisui-3d と同じ表記を画面に出す |
| Google 3D Tiles | 使わない予定 | — |

## 9. 渋谷のデータ（PLATEAU カタログ、2025年度、渋谷区 13113）

| 種類 | LOD | 形式 | 雪での使い道 |
|---|---|---|---|
| 建築物 bldg | LOD2 テクスチャ付き / LOD2 テクスチャなし / LOD1 | 3D Tiles | 街並み（M01） |
| 道路 tran | **LOD3（テクスチャ付き）** / LOD1・LOD2 は MVT | 3D Tiles / MVT | 仮想除雪の対象の道路・歩道の形（M06） |
| 都市設備 frn | LOD3 / LOD1 | 3D Tiles | 標識・柵が雪に埋まる様子（任意） |
| 植生 veg | LOD3 / LOD1 | 3D Tiles | 街路樹（任意） |
| 橋梁 brid | LOD2 | 3D Tiles | 歩道橋（任意） |
| 地下街 ubld | LOD4 / LOD1 | 3D Tiles | 使わない |

- 地理院 DEM（スクランブル交差点、z16 のタイル 58199/25811）: `dem1a_png` は 200（あり）、`dem5a_png` と `dem_png` は z16 では 404。1m DEM が使える。
- URL はカタログ API から取る。手で控えた URL は年度の更新で変わることがある。

## 10. 雪の実装への示唆（G1・G2 で確かめる仮説）

- **積雪面（M03）の第一案**: 地形のマテリアルにも浸水と同じ方法で `snowDepth` の uniform を入れ、上へずらして白くする。地形タイルを二重に読まずに済む。
  - 0cm のときは今の地形のまま。
  - 建物は地面から立つ箱なので、雪面が建物の中を通っても外からは壁で隠れる。仕様書 F02 の「雪面が建物を貫通する」は、外から見る限り目立たないはず。屋根の雪は MVP ではなし。
  - 比べるために「雪の層を別に重ねる」案も残す。G2 で見た目と負荷を比べて決める。
- **足元の高さ**: 地形の当たり判定（`raycastTile`）は CPU 側の標高を返すので、雪の上を歩くには積雪深を足す。
- **Quest の負荷**: `CLAUDE.md` に「PLATEAU の建物が重すぎて Quest で出なかった」とある（鎌倉市全体のとき）。渋谷は範囲を交差点周辺に絞り、テクスチャ付きとなしの LOD2 を比べる（G1）。
- **仕様書の直し**: `SnowSurfaceAdapter` を「Cesium と Three.js のどちらでも受ける」としているのは不要（three.js だけでよい）。Cesium 向けの雪のリポジトリ（cesium-snow-demo, HuYuxin）は、シェーダーや粒子の考え方を参考にするだけになる。

## 11. snow へ持ってくるもの・持ってこないもの（案）

| 持ってくる | 持ってこない |
|---|---|
| `terrain.ts`（地理院 DEM、404 対策、`maskTo`） | 浸水（`flood.ts`、凡例、浸水深の指さし） |
| `main.ts` の座標系・範囲・クリッピング・タイル管理・描画ループ・XR まわり | Google 3D Tiles とフォールバック |
| `street.ts`（PC の地上視点。仕様書 F03・M07 に要る。`/plateau/` では止めているので有効に戻す） | |
| `vr.ts` の移動・足元（浸水と市町村一覧の部分は削る） | ピン・解説の札・写真（`places.ts`, `screen-pins.ts`, `place-dialog.ts`） |
| `loading.ts`, `vr-debug.ts` | 市町村の切り替え（`vr-menu.ts`）、ホーム画面に追加（`install.ts`） |
| 文字の大きさの表（`CLAUDE.md`） | 手の地図（`vr-minimap.ts`）は後で検討 |
