# Mac で始める（clone したら最初に読む）

MacBook Pro で開発して、Quest 3 から直接つなぐための手順です。

Windows の会社の PC では、ファイアウォールの例外が効かず、Quest から開発サーバーにつながりませんでした。そのため、確かめるたびに GitHub Pages へ push していました。個人の Mac ならこの制限がないので、次のことができます。

- **保存してすぐ Quest で見る**：push を待たずに、Mac の開発サーバーを Quest のブラウザで開く。
- **Quest の計測値を見る**：fps やタイルのメモリが、数秒ごとに Mac のターミナルに出る（`src/diagnostics/report.ts`。公開版では動かない）。
- **Quest のブラウザのコンソールを見る**：USB でつなぎ、Mac の Chrome から Quest のエラーやログを読む。
- **録画を受け取る**：Quest で録った動画を、スマホか Mac に移す。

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

2026-12-09 に、この手順で Mac の開発サーバーを Quest 3 で開き、ENTER VR まで確かめました。Claude Code に「Quest をつなぎたい」と言えば、家でも会社でも、1〜2 までを済ませて URL を教えてくれます（`.claude/skills/connect-quest`）。会社のように Q3 が Wi-Fi につながらない場所では、次の節のテザリングを使います。

1. Mac で開発サーバーを起動します。

   ```bash
   npm run dev:https    # LAN に公開し、自己署名の HTTPS で開く（WebXR は HTTPS が要る）
   ```

2. Quest から開く URL は、ターミナルに出る `Network: https://192.168.x.x:5173/` です（`ipconfig getifaddr en0` でも Mac の IP アドレスがわかる）。**`https://` と末尾の `:5173` まで**打ちます。どちらかが欠けると開けません。
3. Quest のブラウザでその URL を開きます。`ERR_CERT_AUTHORITY_INVALID`（「この接続ではプライバシーが保護されません」）が出れば、**Mac までつながっています**。開発サーバーがその場で作った証明書なので、この警告は毎回出ます。「詳細設定」を押し、「192.168.x.x にアクセスする（安全ではありません）」を押します。
4. 渋谷が出たら**ブックマーク**します。Quest で URL を打つのは最初の一度だけにします。Mac の IP アドレスが変わったら、ブックマークを作り直します。
5. ENTER VR で交差点に立ちます。Mac でコードを保存すると、Quest のページも読み込み直します。

開いているあいだ、Quest の計測値が数秒ごとに `[metrics] …` としてターミナルに出ます。止めるときは、そのターミナルで `Ctrl + C` です。

つながらないとき：

- まず Mac の中から開けるかを見る：`curl -sk -o /dev/null -w '%{http_code}\n' https://$(ipconfig getifaddr en0):5173/` が `200` なら、開発サーバーは動いている。
- Mac と Quest が**同じ Wi-Fi**にいるか確かめる。ゲスト用の Wi-Fi や、会社・公共の Wi-Fi は、端末どうしの通信を止めていることがある。その場合は自宅の Wi-Fi か、スマホのテザリングにする。
- macOS のファイアウォールが node への受信を止めていないか確かめる（「システム設定 › ネットワーク › ファイアウォール」、または `/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate`）。この Mac では切ってあった。
- ウイルスバスター for Mac が入っていて、ネットワークの拡張機能が動いている。今回はつながったので止めていなかったが、Wi-Fi もファイアウォールも問題ないのにつながらないときは、ここを疑う。
- 切り分けに Android スマホの Chrome で開くと、`ERR_LOCAL_NETWORK_PERMISSION_MISSING` が出ることがある。これは**スマホの Chrome に LAN の機器へつなぐ許可がない**という意味で、Mac や Wi-Fi のせいではない。スマホで試すなら Chrome の権限を許可する。試さずに Quest で開いてよい。

### 会社など、Q3 が Wi-Fi につながらない場所で

会社の Wi-Fi には、パスワードが合っていても Q3 がつながりませんでした（理由は分かっていません。会社が登録した機器しか通さない、などが考えられます）。このアプリは、開くたびに **Q3 自身がインターネットから** PLATEAU の建物や地理院の地図を取ってきます。なので、Q3 を Mac とつなぐだけでなく、インターネットにも出す必要があります。そこで、Android スマホのテザリング（アクセスポイント）に Q3 をつなぎます。

1. スマホでテザリングを入れる。
2. Q3 の設定 › Wi-Fi で、スマホのテザリングにつなぐ。
3. **公開版で見るだけなら**、ここで次の URL を開く。Mac は会社の Wi-Fi のままでよい。直したところを見るには push が要る。

   https://junhongo-ccs.github.io/snow/

4. **保存してすぐ見たいときは**、Mac もスマホのテザリングにつなぎ直す。会社の Wi-Fi の Mac とテザリングの Q3 は別のネットワークにいるので、そのままでは Q3 から Mac が見えない。つなぎ直したら `npm run dev:https` を起動し、`ipconfig getifaddr en0` で出た**新しい IP** の URL を Q3 で開く（3章の 2〜5 と同じ）。家とは IP が違うので、ブックマークは別に作る。
5. 終わったら、Mac を会社の Wi-Fi に戻す。

- スマホのデータ通信を使います。建物と地図のデータは重いので、データの残りに気をつけてください。
- 会社でテザリングを使ってよいかは、会社の決まりを確かめておいてください。
- 4 で Q3 に `ERR_CONNECTION_TIMED_OUT` が出たら、スマホがテザリングの端末どうしの通信を止めているのかもしれません。その場合は、3 の公開版で確かめます。

## 4. Quest のブラウザのコンソールを見る

Quest のブラウザ（Chromium）は、USB でつなぐと Mac の Chrome から調べられます。

1. Quest を**開発者モード**にする。スマホの Meta Horizon アプリの、ヘッドセットの設定から入れる（Meta の開発者アカウントが要る）。
2. Quest と Mac を USB-C ケーブルでつなぎ、ヘッドセットに出る「USB デバッグを許可」を許可する。
3. Mac の Chrome で `chrome://inspect/#devices` を開くと、Quest のブラウザで開いているページが出る。「inspect」で、コンソール・ネットワーク・性能を見られる。

## 5. Quest の録画を受け取る

録画（ヘッドセットだけでできる）：

1. 右コントローラーの Meta ボタンでメニューを開き、「カメラ」から「録画」を選ぶ。声も入れるなら、先にマイクを入れる。
2. 録画中は視界に赤い点が出る。止めるのも同じメニューから。
3. 片目ぶんの見え方が、平面の動画になる。ブラウザで ENTER VR した中も録れる。

スマホの Meta Horizon アプリで受け取る（いちばん簡単。ケーブルも Mac も要らない）：

1. Quest の「設定」→「カメラ」で、写真と動画の同期をオンにする。**1 分を超える動画は自動では同期されない**ので、Quest の「ギャラリー」でその動画のオプションから「同期」を選ぶ。
2. Quest を Wi-Fi につなぎ、電源を入れたまま、ほかのアプリを開かずに置いておく。アプリを開いたり Wi-Fi が切れたりすると、同期は失敗する。
3. スマホの Meta Horizon アプリで、メニューの「ギャラリー」から動画を開き、ダウンロードする。パソコンなら、ブラウザで [meta.com/gallery](https://www.meta.com/gallery) からもダウンロードできる。

（[Meta の説明](https://www.meta.com/help/quest/317431133450056/)。メニューの名前は、アプリの版によって違うことがある。）

Mac にケーブルで移す（長い動画や、Wi-Fi が使えないとき）：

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
