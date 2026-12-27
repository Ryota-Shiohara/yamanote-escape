# 002 Firebaseのインフラ管理案

決定済みの方針は、Firebaseを1プロジェクトで運用し、原則無料で少額の課金を許容すること。可能な範囲で環境設定をコード化する。以下は実環境への適用前の提案。

| 対象 | 管理方法 | 理由 |
| --- | --- | --- |
| 既存プロジェクト、Blazeの請求先 | 当面は管理画面 | 初回の本人確認と支払い設定を分離し、既存プロジェクトの再作成を避ける |
| API、Firestore本体 | Terraform | 作成前の差分確認、削除保護、既存DBの取り込みができる |
| Firestoreルール | Firebase CLI | エミュレーターと実環境で同じファイルを使える |
| Functions、Hosting、インデックス | 今後Firebase CLIで管理 | アプリのリリースに合わせて更新できる |
| GitHub Actionsの認証、IAM、予算通知 | 今後Terraformで管理する候補 | 鍵を保存しないWorkload Identity Federationと最小権限を検討する |

管理画面だけで設定すると初期作業は少ないが、変更内容をレビューしづらい。Terraformは状態ファイルの管理が増えるため、同じリソースをFirebase CLIと重複管理しない。まずローカルで検証し、継続的に適用する前に状態ファイルの保管と復旧方法を決める。

[検証と取り込みの手順](../../infra/README.md) · [Firebase公式のTerraformガイド](https://firebase.google.com/docs/projects/terraform/get-started)
