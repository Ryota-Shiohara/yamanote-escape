# YAMANOTE ESCAPE

山手線の内側を舞台にした、2人1組の都市型鬼ごっこを支援するプロジェクトです。矢上祭実行委員会 IT局のレクリエーション企画として、スマートフォンから地図の確認や捕獲報告ができる仕組みを検討しています。

**現在は企画・要件定義の段階です。** [初期の技術構成](docs/decisions/001-tech-stack.md)を決定しました。地図タイル配信元と位置公開の詳細は検討中です。

[企画紹介サイト](https://yamanote-escape-it.ryota-shiohara.chatgpt.site/)

## 開発資料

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

サンプルには架空のデータを使います。実際の参加者名簿、位置履歴、参加コード、OwnTracksの個人設定、Webhook URL、認証情報は、ファイル・Issue・Pull Request・スクリーンショットに含めないでください。
