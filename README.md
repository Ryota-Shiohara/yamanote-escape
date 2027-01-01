# YAMANOTE ESCAPE

![山手線エスケープのコンセプトアート。東京の街を駆ける逃走者と鬼、山手線の地図](assets/yamanote-escape-concept-art.png)

*コンセプトアート*

## 走るたび、街がゲームになる。

山手線の内側が、今日だけのゲームフィールド。2人1組で街へ出て、逃走チームは仲間と作戦を立てながら制限時間いっぱいの逃げ切りを目指します。鬼に見つかり、ペアのどちらかが捕獲されると、2人とも鬼に転換。さっきまで逃げていた仲間と同じ陣営に立ち、次のチームを追いかけます。

捕まえるほど鬼が増え、街の見え方も作戦も変わる。最後まで逃げ切るか、追う側になって全チームを捕まえるか。東京の街を使い切る、追う側も逃げる側も主役の都市型鬼ごっこです。

矢上祭実行委員会 IT局のレクリエーション企画です。現在は第1回の参加登録・チーム編成・ゲーム進行とOwnTracksの実機検証ツールを開発中です。[初期の技術構成](docs/decisions/001-tech-stack.md)は決定済みで、地図タイル配信元と位置公開の詳細を検討しています。

[企画紹介サイト](https://yamanote-escape-it.ryota-shiohara.chatgpt.site/)

## 開発資料

**[機能一覧・優先度案・実装状況・関連PR](FEATURES.md)**

[複数人テストの操作・QR捕獲・実GPSの同意と撤回・Discord通知](docs/design/test-games.md) · [α版の合意事項](docs/planning/alpha.md)

[運営用デモプレイの操作と共有保存](docs/design/demo.md)

[ゲーム進行・地図・結果表示と運営手順](docs/design/game.md)

[第1回の参加登録・チーム編成とBotの準備](docs/design/roster.md)

[Discordログインの準備と接続仕様](docs/design/discord-login.md) · [本番Botとサーバーの初期設定](docs/design/discord-bot.md) · [Worker Pools の運用とFirestore使用量](docs/design/bot-worker.md)

[OwnTracks 実機検証の準備・開始・緊急停止](docs/research/field-test.md)

[権限の追加とデプロイ手順](docs/design/deploy.md)

[Firebaseのインフラ構成と検証手順](infra/README.md)

| 知りたいこと | 資料 |
| --- | --- |
| 参加者画面の配色・地図・今後の検討事項 | [デザインガイド](DESIGN.md) |
| 当日の流れと必要な機能 | [企画概要](docs/planning/overview.md) |
| 捕獲・勝利条件・ログアップ | [ゲームルールと未決事項](docs/planning/game-rules.md) |
| 範囲内の駅・バス停と行き方 | [交通機関ページの要件](docs/planning/transport.md) |
| 誰がどの情報を見られるか | [システム構成案](docs/design/architecture.md) |
| 開発費・運用負担をどう比べるか | [技術選定メモ](docs/research/tech-stack.md) |
| 地下鉄や画面ロック中の動作 | [OwnTracksの検証計画](docs/research/owntracks.md) |
| 開発の順番と完了条件 | [ロードマップ](docs/roadmap.md) |
| 合意した方針とその理由 | [決定記録](docs/decisions/README.md) |

## 公開リポジトリでの注意

[認証情報の管理と問題の報告](SECURITY.md) · [GitHub Actions と WIF の運用手順](docs/design/github-actions.md)

サンプルには架空のデータを使います。実際の参加者名簿、位置履歴、参加コード、OwnTracksの個人設定、Webhook URL、認証情報は、ファイル・Issue・Pull Request・スクリーンショットに含めないでください。

## ログイン画面

Node.js 24 と pnpm 11.25.0 で `pnpm install --frozen-lockfile` の後に `pnpm --dir apps/web dev` を実行します。ローカルでは画面の確認ができます。実際のログインは専用の Hosting オリジンで行います。Web のビルドは `pnpm --dir apps/web build` です。

## ローカルで受信テストを実行する

Node.js 24 と pnpm 11.25.0 を使います。リポジトリ直下で順に実行してください。Firebaseのプロジェクト作成やログインは不要です。

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm smoke
```

`pnpm test` はWebと認証、受信判定の単体テストです。`pnpm smoke` はFunctionsエミュレーターを起動し、架空のメッセージ7件をHTTPで送信してから停止します。両方のテストでTypeScriptをコンパイルします。

手動で試す場合は `pnpm lab` で起動し、別のターミナルから `node functions/test/smoke.mjs` を実行します。終了は Ctrl+C です。実端末は接続しないでください。[検証範囲と制約](docs/research/owntracks.md#ローカル受信テスト)も確認してください。

## ゲーム全体のリハーサル

[シミュレーション手順](docs/simulation.md) に従って準備し、`pnpm sim` でPC操作卓、`pnpm sim run standard` で6時間の自動検証、`pnpm sim e2e standard` でペア双方を含む画面撮影を実行します。実機接続は専用LANとHTTPSを使用します。

## スマートフォン2台分の動作テスト

Chrome または Chromium、Firestoreエミュレーター用のJavaを用意し、依存関係をインストールした後に実行します。ブラウザを自動検出できない場合は環境変数 CHROME_BIN に実行ファイルの場所を指定します。

```sh
pnpm build
pnpm test:rules
pnpm test:rooms
```

別々のブラウザセッションで運営兼鬼と逃走者が参加します。認証は架空の応答で置き換え、ゲーム状態をローカルのFirestoreで共有します。逃走者の画面に表示されたQRを模擬カメラで読み、圏外で保留した捕獲が通信復帰後に両画面へ反映されることを確認します。外部サービスへの書き込み、実機カメラと実測位置は使いません。
