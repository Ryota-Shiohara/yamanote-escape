# 第1回の本番Discord Bot

[構成判断](../decisions/007-discord-bot.md) · [運営画面の例](screenshots/discord-settings.png)

本番は [Cloud Run Worker Pools の構築・運用とFirestore使用量](bot-worker.md) を参照する。以下の手動起動はローカル運用時だけ行い、常駐版との同時起動を避ける。

## 準備

- 運営が専用サーバーと運営ロールを作り、[第1回の識別子](../../functions/src/discord.ts)に一致することを確認する。運営ロールは手動管理。Botに運営ロールや管理者権限を付けない。
- bot と applications.commands で導入する。ロール順は運営 ＞ Bot ＞ 自動作成したロール。Botにはロール管理、チャンネル管理、チャンネル表示、履歴閲覧、メッセージ送信、接続、発言を許可する。全員が持つ一般ロールに非公開チャンネルの閲覧権限を付けない。Discordの管理者は非公開の部屋も閲覧できる。
- コマンドの受信はGateway。既存のHTTP Interactions送信先が設定されている場合は移行の影響を確認する。特権インテントは使用しない。
- Node.js 24、ルートの pnpm install --frozen-lockfile、npm --prefix functions run build、npm --prefix services/voice ci --ignore-scripts を使用する。設定画面を利用するには更新済みの eventRoster と Web が必要。
- 常駐先には専用の実行主体とADCを使う。Firestoreで名簿・公開編成・進行・ミッション・LOG UP・同意済み端末を読み、setup/discordBot と setup/discordLease を読み書きする。認証情報や端末情報を出力しない。DISCORD_BOT_TOKEN は秘密管理から渡し、YE_CONFIRM_GUILD は第1回サーバーIDに設定する。開発用の認証情報を配布しない。

## 手動で起動する場合とDiscord側の設定

1. リポジトリ直下で `node functions/scripts/discord-bot.mjs register` を実行する。対象サーバーの同名コマンドを作成・更新する。無関係なコマンドは削除しない。
2. `node functions/scripts/discord-bot.mjs` を1プロセスだけ常駐させる。従来のVC単独監視と同じ部屋を重複監視しない。
3. 運営が Discord で `/setup check` と `/setup preview` を実行し、作成予定を確認する。既存リソースがある場合は `/setup bind key:runner id:…` のように同名のIDを登録する。対応キーは [layout](../../services/voice/layout.mjs) を参照。例として cat_runner はカテゴリ、runnerChat はテキスト、runnerVC は通話。既存の参加者以外にロールが付いていないことを運営が確認する。自動管理には親カテゴリ・権限の一致が必要。差異を残す対象は管理画面で手動にする。
4. `/setup apply` で反映する。INFORMATION と COMMUNITY はサーバー全員、GAME は参加者、STAFF は運営、逃走者本部と鬼本部は各陣営が利用する。ルールや参加方法の本文は運営が投稿する。チームの部屋は公開後に作る。チーム番号は初回の公開順で固定し、表示名が変わっても同じIDなら再利用する。
5. Webの参加者名簿で「Discord 連携設定」を開く。初期値は自動同期のみ有効。通知と[位置情報の異常検知モード](bot-worker.md#本番の異常検知)を選択し保存する。ミッション達成の通知先は既存のミッション設定で参加者限定のチャンネルIDを指定する。写真をDiscordに転送しない。

## 設定ポップアップ

参加者名簿で「Discord 連携設定」を開く。3画面ともチェックを入れた項目が有効になる。画面を移動しても編集中の変更は残る。最後に「設定を保存」で全画面の変更をまとめて反映する。

- [機能設定](screenshots/discord-settings.png)で定期同期、緊急連絡コマンド、GPS更新停止とペア離脱の検知を切り替える。
- [通知設定](screenshots/discord-settings-notices.png)で進行や入室などの通知を選ぶ。通知を外してもゲームは進行する。
- [自動管理の対象](screenshots/discord-settings-targets.png)でロール・カテゴリ・部屋を選ぶ。手動で管理したい対象はチェックを外す。ロールやカテゴリを外すと、配下の部屋の個別設定は保持したまま一時停止する。逃走者と鬼は両方を同時に切り替える。

## 当日

- 参加者向けは /help、/rules、/map、/game、/time、/team、/status、/mission、/score。応答は本人限定。得点は自チームの承認済みミッション分。非公開位置は返さない。
- /bot status でエラーと配信待ち、/sync status または /sync preview で差分、/sync apply で現在の公開状態を反映する。起動後は約15秒ごとに状態を確認し、編成・進行版の変更時と約2分ごとに所属を照合する。通信・レート制限による遅延がある。
- 捕獲時は元チームを維持し、逃走者を解除して鬼を付与する。訂正済み状態なら逆に反映する。本番の捕獲訂正操作はBotに含めない。通話中の強制退室や既読内容の回収はしないため運営が確認する。
- /emergency は有効時だけ全員が見られる緊急連絡に投稿する。個人情報・位置を含めない。別の連絡手段も用意する。VC通知は設定を有効にしている間、ゲームの状態に関係なく入室先の付属チャットへ投稿する。GPS更新停止・ペア離脱は本人のDMと運営の異常通知のみ。DM拒否は運営に伝える。
- 終了後の /sync archive は自動管理中の参加者・陣営・チームロールを追跡対象者から解除し、自動運用を停止する。部屋・ロール・投稿履歴は残す。再開には /setup apply を使う。

## 障害時

同期が途中で停止したら、サーバー側の実態と /sync preview を確認する。必要に応じて対象を手動管理にして運営が変更する。手動設定を解除してから /sync apply で最新の状態を反映する。Bot再起動直後は直前の実行権が最大90秒残る。二重起動せず、期限後に再起動する。Discord自体の障害中はWebの所属確認も失敗する。権限を迂回せず、代替連絡と手動記録に切り替える。

「参加者」が未登録と表示された場合、同名ロールのメンバーと閲覧範囲を運営が確認する。ロールのサーバー権限をすべてOFFにしてBotより下に置き、Discordの開発者モードでロールIDをコピーして `/setup bind key:player id:ロールID` を実行する。同名だけでは自動登録しない。登録済みIDが削除された場合も同じ操作で復旧できる。登録済みロールが存在する場合の別IDへの切り替えは拒否する。登録後は `/sync preview` を確認し、問題がなければ `/sync apply` を実行する。

進行履歴と通知待ちはそれぞれ直近40件まで。長時間停止後の欠落・重複や期限切れに注意し、履歴を照合する。設定や作成済みIDを失った場合、同名の部屋を無条件には再利用しない。手動でID・権限を確認する。
