# 豪雪の渋谷 3D シミュレーター

「もし渋谷スクランブル交差点が豪雪地帯だったら」を、PC のブラウザと Meta Quest 3（WebXR）で見るための技術 PoC です。**雪の高さや除雪は仮想のシナリオで、実際の積雪予測や防災判断には使えません。**

いまは M01（渋谷の表示）、M02（積雪深を変える）、M03（一様な積雪、0〜300cm。屋上にも積もる）、M05（降る雪と、もや）、M06（広い車道の仮想除雪）、M07（地上視点）、M08（VR での移動）、M10（雪の上に立つ）までできています。ハチ公像（雪に埋まり、深さの目安になる）と、どこかの屋上のへりに座るサンタもいます。積雪深は、PC では画面左上のスライダーとボタン、VR では A / B ボタンと左手の操作盤で変えます。仕様は [docs/specification.md](docs/specification.md)、構成は [docs/architecture.md](docs/architecture.md) にあります。

## 動かし方

```bash
npm install
npm run dev         # http://localhost:5173/
npm run dev:https   # LAN に公開し、自己署名の HTTPS で開く（Quest の実機で確かめるとき）
npm run typecheck
npm run build
npm run storybook   # 画面のパーツの一覧 http://localhost:6006/
```

Mac で開発して Quest 3 から直接つなぐ手順（Quest のコンソール、録画の受け取りも）は [docs/setup-mac.md](docs/setup-mac.md) にあります。

### 画面のパーツ（Storybook）

メニュー・☰ と積雪の札・読み込みの窓・スティックなど、画面に重なる UI を、3D を読み込まずに見られます。公開版は https://junhongo-ccs.github.io/snow/storybook/ です（push のたびに作り直します）。

- **画面全体**：上空・地上、メニューの開閉、読み込み中、読み込めなかったときの画面。
- **パーツ**：部品ごと。メニューの部品は、メニューの中の位置のまま、ほかを隠して出します。
- **見比べ**：PC（1280×800）とスマホ縦（390×844）の2つの枠に、同じ画面を並べます。スマホは縦持ちだけを考えています（横持ちは URL 欄などで見にくく、渋谷の高層ビルは縦のほうが空・ビル・雪が見える。[仕様書](docs/specification.md)）。

上のツールバーの「PC／スマホ」で操作の説明やスティック（スマホの UI）が、画面サイズの切り替えで幅が変わります。下の Controls で積雪の高さなどを変えられます。

本物の index.html と style.css を読み、ボタンは画面と同じコード（src/ui）で作るので、アプリを直せば Storybook も変わります。3D の景色の代わりに、UI を隠して撮った景色（src/stories/backdrops）を後ろに敷いています。景色を撮り直すときは、ここを差し替えます。

公開版は https://junhongo-ccs.github.io/snow/ です。Quest 3 のブラウザで開き、読み込みが終わって画面の真ん中に出る ENTER VR を押すと、交差点の真ん中に立ちます（会社の PC など LAN からつなげない環境でも、公開版なら開けます）。Quest のブラウザでは、メニューは出しません（Quest をかぶってページのまま使う人はいないため）。

PC の操作:

| 操作 | 動き |
|---|---|
| 「上空へ｜下りる」の切り替え | エレベーターのように、今いる所の真下へ降りる（屋上なら屋上に立つ）／真上 60m へ上がる。向きはそのまま |
| 上空：左ドラッグ | 町をつかんで水平に動かす |
| 上空：右ドラッグ | 回す（左右で向き、上下で見下ろす角度） |
| 上空：ホイール | 近づく・離れる |
| 上空：W A S D（矢印キー）、Shift | 高さを保って見ている向きへ進む、速く進む（押し続けると速くなり、離すと惰性で止まる） |
| 上空：ビルにぶつかる | 壁の前を真上に上がり、屋根の上に出る。そこで「下りる」を押すと屋上に立てる |
| 地上：ドラッグ | 見回す |
| 地上：W A S D（矢印キー）、Shift | 歩く、速く歩く |
| 地上：地面をクリック | そこへ歩く |
| 「雪を降らせる」のスイッチ | 雪を降らせる。強さは積雪の高さに合わせて弱・中・強（〜90cm は弱、100〜220cm は中、230cm〜は強） |
| 「仮想除雪」のスイッチ | 幅 5.5m 以上の車道の雪を除き、道の両側に雪の壁を立てる |
| サンタレーダー | 降参の上。真ん中が自分（矢印が向いている方）、赤い点がサンタ（縁まで 350m）。「サンタまで 約 ○ m」は高さも含めた直線距離なので、点が真ん中なのに遠ければ真上か真下にいる |
| 「降参（サンタの場所へ）」 | サンタの目の前（正面 2m、顔の高さの空中）へ飛ぶ。そこから回して見られ、ホイール（スマホは 2 本指で縮める）で離れられる。サンタが屋上に座れたときだけ、レーダーといっしょにメニューに出る（スマホも同じ） |
| 「再挑戦する」 | サンタが別の屋上（いまの場所から 40m 以上離れた所）に移り、視点は開いたときの場所（交差点の上空）へ一瞬で戻る。レーダーも新しい場所を指す。何度でも押せて、ひと回りするまで同じ場所には戻らない |
| 積雪が 10cm 以下のとき | サンタがいなくなる（VR も同じ）。レーダーには「雪が積もると、来るらしい」と出て、「降参」「再挑戦する」は押せない。10cm を超えると、同じ屋上に戻る |
| サンタをクリック（スマホはタップ） | サンタから 30m 以内（高さも含めた直線距離）なら、サンタがぴょんと跳ね、まわりに金色の星が弾け、頭の上に「メリークリスマス」の吹き出しが 4 秒出る（端末が「動きを減らす」設定なら吹き出しだけ）。笑い声と、星が弾ける「きらりん」も鳴る（音が出るのはここだけ。「動きを減らす」設定なら笑い声だけ）。PC は 30m 以内でサンタに重ねるとカーソルが指の形になる。遠くの小さなサンタは押せない（見つけたことにならないため）。降参で飛んだ所からも押せる。地上でサンタを押しても、そこへは歩かない |
| 画面右下のスピーカー（スマホも同じ） | サンタの笑い声と「きらりん」を消す・戻す。絵はいまの状態で、スピーカーは音が出る、× つきは消している。PC で重ねると、押すとどうなるか（「サンタをミュートする」「サンタミュート解除」）が出る。笑っている途中で押すとすぐ止まり、吹き出しと星は出る。ブラウザが覚えているので、次に開いたときも同じ。初めて開いたときは音が出る。Quest のブラウザには出ない |

VR の操作:

| 操作 | 動き |
|---|---|
| 左スティック | 見ている向きに歩く |
| 右スティック左右 | 45° ずつ向きを変える |
| 右スティック上下 | 浮く・沈む（雪や屋根より下には沈まない） |
| 左トリガー | 押しているあいだ 4 倍の速さ |
| 右トリガー | 右手の光線で指した、左手の操作盤のボタンを押す（指すと明るくなり、コントローラーが小さく震える） |
| 右トリガー（サンタを指して） | サンタから 30m 以内なら、光線がサンタまで伸び、サンタが少し明るくなり、コントローラーが震える。押すとサンタが笑って跳ね、星が「きらりん」と弾け、頭の上に「メリークリスマス」の吹き出しが 4 秒出る。着地でもう一度震える |
| A ボタン（押し続ける） | 雪を増やす（3 秒で 0→300cm） |
| B ボタン（押し続ける） | 雪を減らす |
| X ボタン | 雪を降らせる 切／入 を切り替える（強さは積雪の高さに合わせる） |
| Y ボタン | 仮想除雪を 切／入 と切り替える |

上の 4 つのボタン（A・B・X・Y）は、どれも雪のことです。

左手には、PC のメニューのような操作盤が付いています。

| 操作盤 | 動き |
|---|---|
| 積雪 NNN cm | 今の積雪の高さ（押せない） |
| 0 / 50 / 150 / 300 cm | 積雪の高さを選ぶ |
| 上空へ | PC の上空の視点と同じ場所（北西、高さ 190m）に浮かぶ |
| 下りる | 交差点の出発点に立つ |
| サンタレーダー | PC と同じ。上が自分の向いている方 |
| 降参（サンタの場所へ） | サンタの目の前（正面 2m、顔の高さの空中）に浮かび、サンタを向く |
| 再挑戦する | サンタが別の屋上に移り、自分は交差点の出発点に一瞬で戻る |
| 操作方法・出典 | 押すと開く／たたむ |

左手の上に、いまの積雪深が出ます。足元はいつも雪の上（建物の上なら屋根の上）です。雪が深くなれば一緒に上がり、浅くなれば一緒に下がります。

URL のパラメーターで、見え方を比べられます。

| パラメーター | 内容 |
|---|---|
| `?view=…` | 開いたときの視点。視点を動かすと URL も変わるので、そのままリンクにすれば同じ景色で開ける |
| `?fall=0` | 開いたときに雪を降らせない（標準は `1` で、降っている）。切り替えると URL も変わる |
| `?clear=0` | 開いたときに仮想除雪を切る（標準は `1` で、除雪あり）。切り替えると URL も変わる |
| `?snow=<cm>` | 開いたときの積雪深（0〜300、標準は 300）。深さを変えると URL も変わるので、そのままリンクにすれば同じ状態で開ける |
| `?snowMethod=lift` | 雪を「地面を持ち上げる」方式で描く（標準は「雪の層を重ねる」。比較は [docs/g2-snow-surface.md](docs/g2-snow-surface.md)） |
| `?bldg=plain` | テクスチャなしの LOD2 の建物にする |
| `?town=lite\|full` | 建物と橋のデータ。`lite` は先に軽くした街を最初に全部読む（スマホの標準）、`full` は PLATEAU のデータを見えている所だけ読む（PC・Quest の標準） |
| `?tex=<px>` | テクスチャ付きの建物のテクスチャの一辺の上限（標準は 1024、スマホは 512。元のデータは 4096 で、メモリに収まらない） |
| `?base=photo\|pale\|std` | 地面に貼る地図（航空写真・淡色地図・標準地図） |

### 読み込み

開いてすぐは、画面の真ん中に読み込みの窓が出ます。読み込みが終わるまで、視点もメニューも操作できません。終わると窓は自動で消えます。

- 待つあいだ、窓の中に「操作方法」と「サンタかくれんぼのヒント」のカードを 1 枚ずつ出します。ヒントのカードの下に「※サンタイベントでは音が出ます」と青い文字で添えます。操作方法は PC・スマホ・Quest で中身が変わります。
- 最初のカードは、読み込みが半分まで進むと次に替わります（短くても 4 秒は出します）。進みが遅くても、どのカードも 8 秒で次に替わり、最後まで行くと最初に戻ります。
- スマホでは、先に軽くした街のデータ（`public/town-lite`、約 34 MB）を使い、範囲内を最初に全部読みます。そのあとは、見渡しても歩いても街の読み込みは起きません。PLATEAU の元のデータは建物の画像が 1 枚最大 4096px あり、開く瞬間のメモリが大きく、iPhone でページが落ちたためです。PC と Quest は、元のデータを見えている所だけ読みます。
- 軽いデータは、範囲内のいちばん細かいタイルだけを集め、画像を 512px に縮め、使わない属性の表を外したものです。PLATEAU のデータの年度や範囲（`src/data/site.ts`）を変えたら作り直します：`node scripts/light-town-fetch.mjs <作業フォルダー>`、`python scripts/light-town.py <作業フォルダー> public/town-lite 512 80`（Pillow が必要）。
- 地形・建物・橋梁のタイルのダウンロードに失敗したとき（時間切れや配信元のエラー）は、5 秒おきに 3 回まで読み込み直します。そのあいだ棒は「読み込み中」のままです。視点を動かしたあとに失敗したタイルも、同じように読み込み直します。
- 3 回読み込み直しても失敗したタイルが残ったときや、メモリが足りずに読み込めなかったタイルがあるときは、「読み込み完了」の代わりに「一部の建物を読み込めませんでした」などと出ます（地形・橋梁も同じ）。そのタイルの所は、建物が抜けたり、粗いままになったりします。ページを開き直すと直ることがあります。
- 失敗したタイルは、ブラウザの開発者ツールのコンソールに `TilesRenderer : Failed to load tile at url "…"` と出ます。
- 3d-tiles-renderer 0.5.4 の `resetFailedTiles()` は使っていません。準備前のタイルに触れて例外を出すうえ、失敗したタイルをキャッシュに残すので、読み込み直しが黙って断られるためです。同じことを `src/data/city-data-adapter.ts` の `resetFailed` でしています。

## データの出典

- 建物・橋梁・道路: [国土交通省 PLATEAU](https://www.mlit.go.jp/plateau/)（渋谷区 2025年度 建築物モデル LOD2、橋梁モデル LOD2、交通（道路）モデル LOD2）。画像を縮めるなど、加工して使っている（スマホ用に加工したデータは `public/town-lite`）。道路は、仮想除雪のマスク（`src/data/clearance-mask.png`、`scripts/clearance-mask.py` で作成）に使った。除雪は道路の形に沿った仮想のもので、実際の除雪計画や実績ではない
- 地形・地図: [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（1m メッシュ標高 `dem1a_png`、航空写真など）

- メニューのアイコン: [Material Symbols](https://fonts.google.com/icons)（Outlined、Apache License 2.0）。`height`・`weather_snowy`・`agriculture`・`mouse`・`touch_app`・`refresh` の形を `index.html` に書き込んでいる（開くたびに読み込まない）

### 音

- サンタの笑い声: "[Santa Claus Laugh](https://pixabay.com/sound-effects/santa-claus-laugh-252035/)" by Universfield（Pixabay）。[Pixabay Content License](https://pixabay.com/service/license-summary/)。`src/figures/sounds/santa-laugh.mp3`、約 2.5 秒、加工なし。この音だけを取り出して配ることはできない
- 星が弾ける音: "[Shine 11](https://pixabay.com/sound-effects/shine-11-268907/)" by benkirb（Pixabay）。[Pixabay Content License](https://pixabay.com/service/license-summary/)。`src/figures/sounds/star-shine.mp3`、約 5.6 秒（聞こえるのは初めの 2 秒ほど）、加工なし。この音だけを取り出して配ることはできない

### 3D モデル

どちらも [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) で、スマホと Quest のために軽くして使っています（下の「軽くした手順」）。

- "[渋谷駅ハチ公像 Hachiko Statue Loyal Akita Inu (3D)](https://skfb.ly/pCtpL)" by Elliott Santana is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
  - `src/figures/models/hachiko.glb`。約 9,300 → 約 5,100 三角形。金属の質感と台座の字の発光を外して、つや消しにしている（`src/figures/hachiko.ts`）
  - 位置は OpenStreetMap の「忠犬ハチ公像」。向きは、ご主人を待つ駅のほう（ハチ公口、北から時計回りに 70°）。高さは台座込みで約 2m
- "[Seated Santa Claus](https://sketchfab.com/3d-models/seated-santa-claus-89c5ba2f64a74798b66ce8790ed212f2)" by restore50 is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).
  - `src/figures/models/santa.glb`。約 33 万 → 約 1.6 万三角形、22MB → 0.7MB。色のテクスチャだけ残し（512px の JPEG）、凹凸・光沢・発光のテクスチャを外している
  - 開くたびに、交差点から 20〜350m の、交差点を向いた屋上のへりを1つ選んで座る（`src/figures/santa.ts`）。高さは屋上＋屋上の雪の厚さ

軽くした手順（[glTF Transform](https://gltf-transform.dev/) の CLI）:

```bash
G="npx -y @gltf-transform/cli@4"
# サンタ: 色のテクスチャ以外を外してから、三角形を 5% に、テクスチャを 512px の JPEG に
python -I scripts/glb-base-color-only.py seated_santa_claus.glb santa-a.glb
$G prune santa-a.glb santa-b.glb && $G weld santa-b.glb santa-c.glb
$G simplify santa-c.glb santa-d.glb --ratio 0.05 --error 0.01
$G resize santa-d.glb santa-e.glb --width 512 --height 512
$G prune santa-e.glb santa-f.glb && $G jpeg santa-f.glb santa.glb --quality 85 --formats png
# ハチ公像: 三角形を 40% に
$G weld hachiko_statue_loyal_akita_inu_3d.glb hachiko-a.glb
$G simplify hachiko-a.glb hachiko-b.glb --ratio 0.4 --error 0.005 && $G prune hachiko-b.glb hachiko.glb
```

## 元にしたもの

地形・座標系・タイル管理・VR の入退場は [naisui-3d](https://github.com/junhongo-ccs/naisui-3d) から写しました。ライブラリは three.js（MIT）、3d-tiles-renderer（Apache-2.0）です。
