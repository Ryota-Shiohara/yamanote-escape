# Firestore の初期構成

既存の `yamanote-escape` が対象。Terraform で API 2件と東京の Standard データベースを管理し、Firebase CLI でクライアントからの全読み書きを拒否するルールを管理する。Admin SDK はこのルールを経由しないため、サーバー側の認可と IAM は別途必要。PR をマージしても実環境には適用されない。

## ローカル検証

リポジトリ直下で Terraform 1.9 以上の 1.x、Node.js 24、pnpm、JDK 21 以上を使う。以下は Google の認証不要。初回はプロバイダーとエミュレーターを取得する。

```sh
terraform -chdir=infra init -backend=false
terraform -chdir=infra fmt -check
terraform -chdir=infra validate
terraform -chdir=infra test
pnpm install --frozen-lockfile
pnpm test:rules
```

## 初回の実環境への適用案

実環境の構成、管理者権限、状態ファイルの保管先を確認してから進める。現状はローカル state を使うため、適用者と作業端末を一つに絞り、暗号化した場所にバックアップする。共同作業や CI 適用の前に、アクセスを制限しバージョニングを有効にした GCS バケットなどへ移行する。state、plan、鍵はリポジトリや PR に添付しない。

1. 管理端末で `gcloud auth application-default login` と `pnpm exec firebase login` を実行し、双方で対象プロジェクトへの権限を確認する。Service Usage API が無効なら初回のみ有効化する。
2. `terraform -chdir=infra init` 後、コンソールで既存のデータベースを確認する。未作成なら手動で作らず次へ進む。既に作成済みで state に未登録なら下記を一度だけ実行する。

   ```sh
   terraform -chdir=infra import google_firestore_database.default 'projects/yamanote-escape/databases/(default)'
   ```

3. `terraform -chdir=infra plan -out=initial.tfplan` で対象と差分を確認する。API の有効化、東京の DB 新規作成または既存 DB の削除保護以外の変更があれば中断する。特にロケーションは変更できない。
4. 内容を承認した場合のみ `terraform -chdir=infra apply initial.tfplan` を実行する。
5. 既存ルールがある場合は上書きの影響を確認する。初期ルールはログイン済みを含むすべてのクライアントを拒否する。実データ投入前に `pnpm exec firebase deploy --only firestore:rules --project yamanote-escape` でルールのみ反映し、コンソールで確認する。検証用 Functions はデプロイしない。

削除保護は DB 本体に適用される。個別のドキュメント削除や位置履歴の保存期限は別途設計する。
