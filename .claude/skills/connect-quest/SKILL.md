---
name: connect-quest
description: Quest 3 から Mac の開発サーバーを開けるように準備する。「Quest をつなぎたい」「Quest で見たい」「実機で確かめたい」「VR で試したい」と言われたら使う。依存の確認、HTTPS の開発サーバーの起動、LAN の URL の確認までして、Quest でやることを伝える。
---

# Quest 3 をつなぐ

手順の元は [docs/setup-mac.md](../../../docs/setup-mac.md) の 3 章（2026-12-09 に Quest 3 で ENTER VR まで確かめた）。ユーザーには日本語で、一度に一つずつ、短く伝える。URL は独立した行に置く（全角の括弧や文につなげない）。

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

## 3. つながらないと言われたら

まず Quest に出た文（`ERR_…` の英語）を聞く。そのうえで:

| Quest に出たもの | 意味と次の手 |
|---|---|
| `ERR_CERT_AUTHORITY_INVALID` | つながっている。詳細設定から進む |
| `ERR_CONNECTION_TIMED_OUT`・`ERR_ADDRESS_UNREACHABLE` | 途中で止まっている。Quest が Mac と同じ Wi-Fi か（ゲスト用でないか）を確かめてもらう |
| `ERR_CONNECTION_REFUSED` | Mac が断っている。サーバーが動いているか、ポートが合っているかを見る。次に macOS のファイアウォール（`/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate` と `--listapps`）、ウイルスバスター for Mac |
| `ERR_LOCAL_NETWORK_PERMISSION_MISSING` | ブラウザに LAN へつなぐ許可がない。出た確認で「許可」を押してもらう（2026-12-09 は Android スマホの Chrome で出た。Mac や Wi-Fi のせいではない） |

- ファイアウォールやウイルスバスターの設定は、読むだけにする。変える・切るのはユーザーが決める。
- ユーザーは Quest でつなぎたいのであって、スマホでつなぎたいわけではない。切り分けにスマホを使うのは、Quest で原因が分からないときだけにする。
