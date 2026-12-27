# 002 Firebaseのインフラ管理案

決定済みの方針は、Firebaseを1プロジェクトで運用し、原則無料で少額の課金を許容すること。可能な範囲で環境設定をコード化する。以下は実環境への適用前の提案。

| 対象 | 管理方法 | 理由 |
| --- | --- | --- |
| 既存プロジェクト、Blazeの請求先 | 当面は管理画面 | 初回の本人確認と支払い設定を分離し、既存プロジェクトの再作成を避ける |
| API、Firestore本体 | Terraform | 作成前の差分確認、削除保護、既存DBの取り込みができる |
| Firestoreルール | Firebase Rules API | インデックス変更権限を分離できる |
| Functions、Hosting、インデックス | Functions は gcloud、配信は Firebase CLI | アプリのリリースに合わせて更新できる |
| GitHub Actionsの認証、IAM | Terraform | 鍵を保存しないWorkload Identity Federationと最小権限を検討する |

管理画面だけで設定すると初期作業は少ないが、変更内容をレビューしづらい。Terraformは状態ファイルの管理が増えるため、同じリソースをFirebase CLIと重複管理しない。state は無料枠の対象となるオレゴンの GCS Standard に置く。ゲーム中の通信経路に入らず、端末紛失時の復旧と将来の CI での排他制御を行える。Firestore は東京のままにする。保存世代の期限は暫定30日とする。

[検証と取り込みの手順](../../infra/README.md) · [Firebase 公式の Terraform ガイド](https://firebase.google.com/docs/projects/terraform/get-started) · [GCS バックエンド](https://developer.hashicorp.com/terraform/language/backend/gcs)

## 初回構築と認証

管理者が Cloud Shell でバケットと WIF を初期化する。API の有効化もこの構成に移し、GitHub Actions から IAM と API の設定変更を分離する。長期鍵の保管とローテーションを避けるため Google の短期認証を使う。単独運用の初期段階では、所有者が手動で承認した既定 DB の作成だけを自動化する。共同運用や更新権限の追加前に、確認用主体の分離と環境承認を見直す。

## デプロイ権限の分離

firebase-tools 15.40.0 の deploy は firestore 対象についてインデックス変更権限も確認する。初期ルールには [Firebase Rules API](https://firebase.google.com/docs/reference/rules/rest) を直接使い、エミュレーターでは同じファイルを Firebase CLI で検証する。専用のプールで対象ごとの信頼を分け、既存の DB 用 WIF に新しい認証経路を加えない。Functions は専用の実行主体を指定できる gcloud を想定する。[適用手順](../design/deploy.md)を参照。

## 短時間の実機検証

端末資格と最新位置を1ドキュメントに集約し、削除と再送の競合を Firestore のトランザクションで扱う。軌跡が必要な本番向けモデルは別に設計する。TTL は有料だが、管理端末が切断された場合の削除漏れに備える。認証主体には DB 全体に及ぶ権限があるため、検証中は本番データと混在させない。

受信関数は Functions Framework と Firestore SDK を直接使用する。管理用 CLI を配布物に含めず、実機の接続には検証中だけ Cloud Run の起動権限を開く。ビルド用・実行用・デプロイ用のサービスアカウントを分ける。Cloud Build から単独で導入できるよう npm のロックファイルを分離し、間接依存の uuid は既知の脆弱性に対応した CommonJS 対応版に固定する。
