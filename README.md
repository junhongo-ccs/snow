# 豪雪の渋谷 VR シミュレーター

「もし渋谷スクランブル交差点が豪雪地帯だったら」を、PC のブラウザと Meta Quest 3（WebXR）で見るための技術 PoC です。**雪の高さや除雪は仮想のシナリオで、実際の積雪予測や防災判断には使えません。**

いまは M01（渋谷の表示）と M03（一様な積雪、0〜300cm）までできています。積雪深を変えるスライダーは M02 で入れる予定で、今は URL で指定します。仕様は [docs/specification.md](docs/specification.md)、構成は [docs/architecture.md](docs/architecture.md) にあります。

## 動かし方

```bash
npm install
npm run dev         # http://localhost:5173/
npm run dev:https   # LAN に公開し、自己署名の HTTPS で開く（Quest の実機で確かめるとき）
npm run typecheck
npm run build
```

Quest 3 では、`npm run dev:https` で表示された LAN の URL をブラウザで開き、ENTER VR を押します。交差点の真ん中に立ちます。VR の中での移動は M08 で入れる予定です。

URL のパラメーターで、見え方を比べられます。

| パラメーター | 内容 |
|---|---|
| `?snow=<cm>` | 積雪深（0〜300、標準は 0） |
| `?snowMethod=lift` | 雪を「地面を持ち上げる」方式で描く（標準は「雪の層を重ねる」。比較は [docs/g2-snow-surface.md](docs/g2-snow-surface.md)） |
| `?bldg=plain` | テクスチャなしの LOD2 の建物にする |
| `?tex=<px>` | テクスチャ付きの建物のテクスチャの一辺の上限（標準は 1024。元のデータは 4096 で、メモリに収まらない） |
| `?base=photo\|pale\|std` | 地面に貼る地図（航空写真・淡色地図・標準地図） |

## データの出典

- 建物: [国土交通省 PLATEAU](https://www.mlit.go.jp/plateau/)（渋谷区 2025年度 建築物モデル LOD2）
- 地形・地図: [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（1m メッシュ標高 `dem1a_png`、航空写真など）

## 元にしたもの

地形・座標系・タイル管理・VR の入退場は [naisui-3d](https://github.com/junhongo-ccs/naisui-3d) から写しました。ライブラリは three.js（MIT）、3d-tiles-renderer（Apache-2.0）です。
