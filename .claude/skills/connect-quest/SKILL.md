---
name: connect-quest
description: Quest 3 から Mac の開発サーバー（または公開版）を開けるように準備する。家でも、Q3 が Wi-Fi につながらない会社でも（スマホのテザリング）。「Quest をつなぎたい」「Quest で見たい」「実機で確かめたい」「VR で試したい」「会社で Quest を使いたい」と言われたら使う。どこでつなぐかを見て、依存の確認、HTTPS の開発サーバーの起動、LAN の URL の確認までして、Quest でやることを伝える。
---

# Quest 3 をつなぐ

手順の元は [docs/setup-mac.md](../../../docs/setup-mac.md) の 3 章（2026-12-09 に Quest 3 で ENTER VR まで確かめた）。ユーザーには日本語で、一度に一つずつ、短く伝える。URL は独立した行に置く（全角の括弧や文につなげない）。Q3 は Quest 3 のこと。

## 0. どこでつなぐかを見る

Q3 は開くたびにインターネットから PLATEAU・地理院・Draco のデータを取る。なので Q3 は Mac とつながるだけでなく、インターネットにも出られる必要がある。

1. Mac の今のネットワークを見る：`ipconfig getifaddr en0` と `route -n get default | grep gateway`。
   - 家の LAN（2026-12-09 は `192.168.68.x`、ルーター `192.168.68.1`）なら、そのまま 1 へ。
   - それ以外なら、どこにいるかをユーザーに聞く。
2. 会社など、Q3 が Wi-Fi につながらない場所なら（会社の Wi-Fi はパスワードが合っていてもつながらなかった）、スマホのテザリングを使う。次の2通りを示して選んでもらう。
   - **公開版で見る**：Q3 だけテザリングにつなぎ、公開版を開く。Mac は会社の Wi-Fi のまま。直したところを見るには push が要る。この道なら 1 はせず、公開版の URL を伝えて終わり。

     https://junhongo-ccs.github.io/snow/

   - **開発サーバーで見る**：Q3 と Mac の両方をテザリングにつなぐ。会社の Wi-Fi の Mac とテザリングの Q3 は別のネットワークなので、Mac もつなぎ直さないと Q3 から見えない。ユーザーが Mac をつなぎ直したと言ってから 1 へ進み、**IP はつなぎ直した後に読み直す**。家とは IP が違うので、ブックマークを別に作るよう伝える。
   - どちらの道でも、スマホのデータ通信を使うこと（データが重い）を一言添える。
3. Mac の Wi-Fi を切り替えるのはユーザー。Claude は Wi-Fi の設定を変えない。

## 1. Mac の側を整える（ユーザーに聞かずに進めてよい）

1. `node_modules` がなければ `npm install`。
2. 開発サーバーがもう動いているか見る：`lsof -nP -iTCP:5173 -sTCP:LISTEN`。
   - 動いていれば、それを使う（ユーザーが自分のターミナルで起動したものかもしれない。止めない）。
   - 動いていなければ、Bash の `run_in_background: true` で `npm run dev:https` を起動する。Quest の計測値（`[metrics] …`）はこのバックグラウンドの出力に出る。
   - 5173 がふさがっていて別のポートで起動したら、出力の `Network:` の行のポートを使う。
3. Mac の IP アドレス：`ipconfig getifaddr en0`（空なら `ifconfig | grep 'inet '` で 127.0.0.1 以外を探す）。
4. Mac の中から開けるか：`curl -sk -m 5 -o /dev/null -w '%{http_code}\n' https://<IP>:5173/` が `200` になるまで待つ（起動直後は数秒かかる。Monitor の until ループで待ち、sleep はしない）。

## 2. ユーザーに伝える

- Quest のブラウザで開く URL（`https://` と `:5173` まで含めて、独立した行に）。
- `ERR_CERT_AUTHORITY_INVALID`（「この接続ではプライバシーが保護されません」）が出たら、つながっている証拠。「詳細設定」→「<IP> にアクセスする（安全ではありません）」で進む。
- 開けたらブックマーク。ENTER VR で交差点に立つ。A ボタン長押しで雪が積もる。
- 自分で起動したサーバーなら、Claude Code のセッションを閉じると止まることも一言添える。
- テザリングで開発サーバーを使ったなら、終わったら Mac を会社の Wi-Fi に戻すよう伝える。

## 3. つながらないと言われたら

まず Quest に出た文（`ERR_…` の英語）を聞く。そのうえで:

| Quest に出たもの | 意味と次の手 |
|---|---|
| `ERR_CERT_AUTHORITY_INVALID` | つながっている。詳細設定から進む |
| `ERR_CONNECTION_TIMED_OUT`・`ERR_ADDRESS_UNREACHABLE` | 途中で止まっている。Quest が Mac と同じ Wi-Fi か（ゲスト用でないか）を確かめてもらう。テザリングなら、スマホが端末どうしの通信を止めているのかもしれない。その場合は公開版に切り替える |
| `ERR_CONNECTION_REFUSED` | Mac が断っている。サーバーが動いているか、ポートが合っているかを見る。次に macOS のファイアウォール（`/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate` と `--listapps`）、ウイルスバスター for Mac |
| `ERR_LOCAL_NETWORK_PERMISSION_MISSING` | ブラウザに LAN へつなぐ許可がない。出た確認で「許可」を押してもらう（2026-12-09 は Android スマホの Chrome で出た。Mac や Wi-Fi のせいではない） |

- ファイアウォールやウイルスバスターの設定は、読むだけにする。変える・切るのはユーザーが決める。
- ユーザーは Quest でつなぎたいのであって、スマホでつなぎたいわけではない。切り分けにスマホを使うのは、Quest で原因が分からないときだけにする。
