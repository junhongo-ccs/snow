# 豪雪の渋谷 VR シミュレーター

「もし渋谷スクランブル交差点が豪雪地帯だったら」を、PC のブラウザと Meta Quest 3（WebXR）で見るための技術 PoC です。**雪の高さや除雪は仮想のシナリオで、実際の積雪予測や防災判断には使えません。**

いまは M01（渋谷の表示）、M02（積雪深を変える）、M03（一様な積雪、0〜300cm。屋上にも積もる）、M05（降る雪と、もや）、M07（地上視点と雪なしとの比較）、M08（VR での移動）、M10（雪の上に立つ）までできています。積雪深は、PC では画面左上のスライダーとボタン、VR では A / B ボタンで変えます。仕様は [docs/specification.md](docs/specification.md)、構成は [docs/architecture.md](docs/architecture.md) にあります。

## 動かし方

```bash
npm install
npm run dev         # http://localhost:5173/
npm run dev:https   # LAN に公開し、自己署名の HTTPS で開く（Quest の実機で確かめるとき）
npm run typecheck
npm run build
```

公開版は https://junhongo-ccs.github.io/snow/ です。Quest 3 のブラウザで開き、ENTER VR を押すと交差点の真ん中に立ちます（会社の PC など LAN からつなげない環境でも、公開版なら開けます）。

PC の操作:

| 操作 | 動き |
|---|---|
| 「地上から見る」／「上から見る」 | 画面の真ん中の地点へ目の高さまで降りる／その上空へ昇る |
| 俯瞰：左ドラッグ・右ドラッグ・ホイール | 回す・動かす・近づく |
| 地上：ドラッグ | 見回す |
| 地上：W A S D（矢印キー）、Shift | 歩く、速く歩く |
| 地上：地面をクリック | そこへ歩く |
| 「雪なしと比べる」を押している間、または C キー | 同じ視点のまま雪なしを表示する |
| 「降雪」の切・弱・中・強 | 降る雪ともやの強さ（積雪深とは別） |

VR の操作:

| 操作 | 動き |
|---|---|
| 左スティック | 見ている向きに歩く |
| 右スティック左右 | 45° ずつ向きを変える |
| 右スティック上下 | 浮く・沈む（雪や屋根より下には沈まない） |
| トリガー | 押しているあいだ 4 倍の速さ |
| Y ボタン | 出発点に戻る |
| A ボタン（押し続ける） | 雪を増やす（3 秒で 0→300cm） |
| B ボタン（押し続ける） | 雪を減らす |
| X ボタン | 降雪を 切→弱→中→強 と切り替える |

左手の上に、いまの積雪深が出ます。足元はいつも雪の上（建物の上なら屋根の上）です。雪が深くなれば一緒に上がり、浅くなれば一緒に下がります。

URL のパラメーターで、見え方を比べられます。

| パラメーター | 内容 |
|---|---|
| `?view=…` | 開いたときの視点。視点を動かすと URL も変わるので、そのままリンクにすれば同じ景色で開ける |
| `?fall=low\|medium\|high` | 開いたときの降雪（標準は降らない） |
| `?snow=<cm>` | 開いたときの積雪深（0〜300、標準は 0）。深さを変えると URL も変わるので、そのままリンクにすれば同じ状態で開ける |
| `?snowMethod=lift` | 雪を「地面を持ち上げる」方式で描く（標準は「雪の層を重ねる」。比較は [docs/g2-snow-surface.md](docs/g2-snow-surface.md)） |
| `?bldg=plain` | テクスチャなしの LOD2 の建物にする |
| `?tex=<px>` | テクスチャ付きの建物のテクスチャの一辺の上限（標準は 1024。元のデータは 4096 で、メモリに収まらない） |
| `?base=photo\|pale\|std` | 地面に貼る地図（航空写真・淡色地図・標準地図） |

## データの出典

- 建物・橋梁: [国土交通省 PLATEAU](https://www.mlit.go.jp/plateau/)（渋谷区 2025年度 建築物モデル LOD2、橋梁モデル LOD2）
- 信号の位置: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL 1.0。`src/data/osm-traffic-signals.json`、2026-12-07 取得）。信号機の形は一般的な形の模型
- 地形・地図: [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（1m メッシュ標高 `dem1a_png`、航空写真など）

## 元にしたもの

地形・座標系・タイル管理・VR の入退場は [naisui-3d](https://github.com/junhongo-ccs/naisui-3d) から写しました。ライブラリは three.js（MIT）、3d-tiles-renderer（Apache-2.0）です。
