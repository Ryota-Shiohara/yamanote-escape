# 001 初期の技術構成

2026-12-27 採用決定。対象は初回開催向けの構成。実装・デプロイは未実施。

| 領域 | 採用する技術 |
| --- | --- |
| スマートフォン向けWebアプリ | React、Vite、TypeScript、React Router、Tailwind CSS |
| 配信 | Firebase Hosting（SPA） |
| API・定期処理 | Cloud Functions for Firebase 第2世代、Cloud Scheduler |
| 認証 | Discord OAuth2 と Firebase Authentication のカスタム認証 |
| データ・写真 | Cloud Firestore、Cloud Storage for Firebase |
| 位置情報・地図 | OwnTracks HTTP、MapLibre GL JS、Turf.js |
| Discord Bot | HTTP Interactions、Discord REST API |
| 開発 | pnpm、Firebase Emulator Suite |

## 選定理由

- ログイン後の地図操作が中心で、企画紹介サイトは別にある。ReactとNext.jsの習熟度は同程度なので、静的配信とAPIを分離できるViteを選んだ。
- 開発者にFirebase各サービスの運用経験がある。地理検索に強いSupabaseも比較した。初期はFirebaseに集約し、公開位置の加工はサーバー側で行う。地理計算の負荷や読み取り費用が問題になればデータ構成を再検討する。
- Discordのロール付与とコマンド操作に使うIDをログイン時に確認でき、Googleログイン後に別途紐付ける手間を省ける。バックエンドでDiscordの本人確認を行い、Firebaseカスタムトークンを発行する。イベント参加資格と管理権限は別途確認する。OwnTracksは端末別認証を使う。

## Botの実行環境と見直し条件

Cloud Functionsで署名を検証してコマンドを受け付け、通知、ロール変更、チャンネル作成はREST APIで行う。ゲーム状態はWeb側で管理し、Bot停止時は[手動運用](../design/architecture.md)に切り替えられるようにする。

初回は専用VMを用意しない。ボイス参加状況の監視などDiscord Gatewayへの常時接続が必要になったら、Cloud Runの常駐構成とCompute Engineを、接続維持・復旧・保守・費用で比較する。

## 検証事項

- 課金プランはBlazeを想定し、無料枠内での運用を目指す。料金は未確認。開催月と休止月で[負荷と費用](../research/tech-stack.md)を試算し、請求アラートを設定する。アラートだけでは課金は止まらない。
- 地図タイル配信元は未決定。日本語の駅名、利用条件、帰属表示、通信量、料金を比較する。
- [OwnTracksの実機検証](../research/owntracks.md)に加え、Functionsの初回起動時にもDiscordの応答期限を守れるか確認する。

## 入室通知

入室検知には [Gateway の Voice State Update](https://discord.com/developers/docs/events/gateway-events#voice-state-update) が必要なため、[独立したNode.jsプロセス](../../services/voice/README.md)を追加する。discord.js に接続維持と再接続を任せる。試遊では開催中だけ運営端末で1プロセス動かすことができる。常駐先は未決定。Cloud Run はインスタンスベースの課金と最小台数、Compute Engine はVMの保守と通信費を考慮する。
