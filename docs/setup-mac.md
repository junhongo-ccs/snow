# Mac で始める（clone したら最初に読む）

MacBook Pro で開発して、Quest 3 から直接つなぐための手順です。

Windows の会社の PC では、ファイアウォールの例外が効かず、Quest から開発サーバーにつながりませんでした。そのため、確かめるたびに GitHub Pages へ push していました。個人の Mac ならこの制限がないので、次のことができます。

- **保存してすぐ Quest で見る**：push を待たずに、Mac の開発サーバーを Quest のブラウザで開く。
- **Quest の計測値を見る**：fps やタイルのメモリが、数秒ごとに Mac のターミナルに出る（`src/diagnostics/report.ts`。公開版では動かない）。
- **Quest のブラウザのコンソールを見る**：USB でつなぎ、Mac の Chrome から Quest のエラーやログを読む。
- **録画を受け取る**：Quest で録った動画を Mac に移す。

アプリの中身と操作は [README](../README.md)、仕組みは [architecture.md](architecture.md) にあります。

## 1. 準備

| 要るもの | メモ |
|---|---|
| Node.js 22 | 公開版のビルド（`.github/workflows/deploy.yml`）と同じ版。[公式](https://nodejs.org/)のインストーラーか、Homebrew（`brew install node@22`） |
| git | Xcode のコマンドラインツールに入っている（`xcode-select --install`） |
| Google Chrome | Quest のコンソールを見るとき（4章） |
| データ転送に対応した USB-C ケーブル | Quest 3 に付いてきた白いケーブルは充電用。4章・5章で使う |

## 2. clone して動かす

```bash
git clone https://github.com/junhongo-ccs/snow.git
cd snow
npm install
npm run dev          # Mac の中だけで見る: http://localhost:5173/
```

コミットの名前とアドレスは、これまでと同じにそろえます（このリポジトリだけの設定）。アドレスは GitHub の非公開用（noreply）で、これまでのコミットと同じものです。

```bash
git config user.name JunH
git config user.email "$(git log -1 --format=%ae)"   # 最新のコミットのアドレスをそのまま使う
```

`main` に push すると、GitHub Actions が公開版（https://junhongo-ccs.github.io/snow/ ）と Storybook（/snow/storybook/）を作り直します（30 秒前後）。

## 3. Quest 3 から開く

```bash
npm run dev:https    # LAN に公開し、自己署名の HTTPS で開く（WebXR は HTTPS が要る）
```

1. ターミナルに出る `Network: https://192.168.x.x:5173/` が、Quest から開く URL です（`ipconfig getifaddr en0` でも Mac の IP アドレスがわかる）。
2. 初めて起動したとき、macOS が「受信接続を許可しますか」と聞いてきたら、許可します。
3. Quest のブラウザでその URL を開きます。証明書の警告が出たら、詳細から先に進みます。
4. 開けたら**ブックマーク**します。Quest で URL を打つのは面倒なので、打つのは最初の一度だけにします。Mac の IP アドレスが変わったら、ブックマークを作り直します。

つながらないとき：

- Mac と Quest が**同じ Wi-Fi**にいるか確かめる。会社や公共の Wi-Fi は、端末どうしの通信を止めていることがある。その場合は自宅の Wi-Fi か、スマホのテザリングにする。
- macOS の「システム設定 › ネットワーク › ファイアウォール」で、node への受信を止めていないか確かめる。

開いているあいだ、Quest の計測値が数秒ごとに `[metrics] …` としてターミナルに出ます。

## 4. Quest のブラウザのコンソールを見る

Quest のブラウザ（Chromium）は、USB でつなぐと Mac の Chrome から調べられます。

1. Quest を**開発者モード**にする。スマホの Meta Horizon アプリの、ヘッドセットの設定から入れる（Meta の開発者アカウントが要る）。
2. Quest と Mac を USB-C ケーブルでつなぎ、ヘッドセットに出る「USB デバッグを許可」を許可する。
3. Mac の Chrome で `chrome://inspect/#devices` を開くと、Quest のブラウザで開いているページが出る。「inspect」で、コンソール・ネットワーク・性能を見られる。

## 5. Quest の録画を Mac に移す

録画（ヘッドセットだけでできる）：

1. 右コントローラーの Meta ボタンでメニューを開き、「カメラ」から「録画」を選ぶ。声も入れるなら、先にマイクを入れる。
2. 録画中は視界に赤い点が出る。止めるのも同じメニューから。
3. 片目ぶんの見え方が、平面の動画になる。ブラウザで ENTER VR した中も録れる。

Mac に移す：

1. Mac に [OpenMTP](https://openmtp.ganeshrvel.com/)（無料のファイル転送アプリ）を入れる。Meta の手順は Windows 向けだけで、Mac は Android 機器と同じ方法で取り出す。
2. Quest と Mac を USB-C ケーブルでつなぎ、ヘッドセットに出る「データへのアクセスを許可」を許可する。
3. OpenMTP で `Oculus/VideoShots` を開き、動画をコピーする。動画は HEVC（H.265）のことがあるが、Mac ならそのまま再生できる。

開発者モードなら、`adb pull /sdcard/Oculus/VideoShots`（Homebrew の `android-platform-tools`）でも取り出せます。

## 6. ほかのコマンド

```bash
npm run typecheck        # 型チェック
npm run build            # 公開版と同じビルド（dist/）
npm run storybook        # 画面のパーツ http://localhost:6006/（3D を読み込まずに UI を見る）
```

作業の記録は [docs/devlog/](devlog/) にあります（後日、記事にするための材料）。
