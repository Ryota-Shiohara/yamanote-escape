# 技術選定メモ

以下は選定時の比較資料。[採用した構成と理由](../decisions/001-tech-stack.md)を参照。最新の料金や無料枠は未確認。

| 候補 | 開発・保守上の利点 | 確認事項 |
| --- | --- | --- |
| [Next.js](https://nextjs.org/docs) + TypeScript | 画面とHTTP APIをまとめて管理できる | ホスティングの実行時間制限、定期処理の実行元、費用 |
| React + Viteと独立API | 静的な画面と受信処理を別々に配信できる | デプロイ先と認証設定が増える |
| [Firebase](https://firebase.google.com/docs/firestore) | 認証とリアルタイム表示を組み合わせやすい | 地理計算の実装、購読による読み取り回数、定期処理の料金 |
| [Supabase](https://supabase.com/docs) | PostgreSQLで所属と履歴を集計でき、PostGISも候補になる | SQLと権限管理の経験、休止条件、バックアップ |
| [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) | 境界や公開区画を重ねて描画できる | 別途タイル配信元を選ぶ。日本語の駅名、利用条件、帰属表示、通信量を比較する |
| [Discord Webhook](https://discord.com/developers/docs/resources/webhook) / Bot | Webhookで速報を送れる。Botならロールも変更できる | Botには権限設定とアカウント対応付けが必要。座標は通知に含めない |

## 費用試算の前提

14台が8時間、平均60秒に1回送信すると6,720件。30秒なら13,440件。いずれも負荷を見積もる仮定で、取得頻度の指定ではない。履歴保存・公開用データ更新・参加者の閲覧・地図タイル配信は別々に見積もる。

候補を絞る際に、開催月と休止月の費用、当日の復旧方法、次年度の担当者が保守できるかを比較する。
