# Firestore の初期構成

既存の `yamanote-escape` が対象。Terraform で API と東京の Standard データベースを管理し、Firebase CLI でクライアントからの全読み書きを拒否するルールを管理する。Admin SDK はこのルールを経由しないため、サーバー側の認可と IAM は別途必要。PR をマージしても実環境には適用されない。

## ローカル検証

リポジトリ直下で Terraform 1.9 以上の 1.x、Node.js 24、pnpm、JDK 21 以上を使う。以下は Google の認証不要。初回はプロバイダーとエミュレーターを取得する。

```sh
terraform -chdir=infra/bootstrap init -backend=false
terraform -chdir=infra/bootstrap fmt -check
terraform -chdir=infra/bootstrap validate
terraform -chdir=infra/bootstrap test
terraform -chdir=infra init -backend=false
terraform -chdir=infra fmt -check
terraform -chdir=infra validate
terraform -chdir=infra test
pnpm install --frozen-lockfile
pnpm test:rules
```

## オレゴンの state バケット

管理者が一度だけ初期化する。バケット名は世界で一意のため、候補の `yamanote-escape-tfstate` が利用可能か確認する。他者の同名バケットを使わない。競合時は作成前に `bootstrap/main.tf` と両方の `backend.tf` で名前をそろえる。

- `terraform/bootstrap` はバケット自体、`terraform/infra` は Firestore などの state に使う。どちらも GCS のロックを使う。
- 公開アクセスを禁止し、権限はバケット単位の IAM で管理する。プロジェクトから継承する権限も確認する。通常の state 操作者には対象バケットで必要なオブジェクト操作権限だけを付与する。参加者やゲーム用クライアントには付与しない。
- 非現行になった世代は暫定で30日後に削除対象となる。処理の遅延やソフトデリートで保存期間は延び得る。無料枠は他の利用と共有し、旧世代の容量、操作、転送にも注意する。
- state と plan は機密扱いとし、リポジトリ、PR、ログに載せない。ゲームの位置情報や写真はこのバケットに入れない。

### Cloud Shell から初期化

新規環境用。Google Cloud Shell を対象アカウントで開き、プロジェクトが `yamanote-escape` であることを確認する。既存のローカル state や同名バケットがあれば新規初期化をせず、既存 state を確認する。Service Usage API が無効な場合は最初に有効化する。

次のコマンドは新しい作業ディレクトリに main を取得する。GitHub 上でレビューしたコミットを使う。Google の認証確認が表示されたら Cloud Shell 側で許可する。秘密鍵の作成やチャットへの貼り付けは不要。

```sh
git clone --depth 1 --branch main https://github.com/Ryota-Shiohara/yamanote-escape.git && cd yamanote-escape && bash infra/setup.sh
```

Cloud Shell で Terraform が未導入の場合、Linux x86_64 では HashiCorp 公式の 1.13.5 を取得して SHA-256 照合後に `~/.cache/yamanote-escape` へ展開する。sudo は不要。既存の Terraform 1.9 以上の 1.x が使える場合はそちらを優先する。

旧版でインストール案内に続いてバケットの 404 が出た場合は、同じ Cloud Shell で以下を実行する。未初期化の設定3ファイルだけがあり、内容が一致し、バケットも未作成の場合にだけ元のディレクトリを退避する。state や .terraform が残っていれば手動で削除しない。

```sh
cd ~/yamanote-escape && git pull --ff-only origin main && bash infra/setup.sh
```

1. 対象アカウントを確認してプロジェクト ID を入力する。最初の apply で Storage API とオレゴンの非公開バケットだけを確認して yes と入力する。
2. Terraform がローカル state を GCS にコピーする確認を出す。空の移行先であることを確認し、既存のリモート state があれば上書きせず中断する。
3. 2回目の apply では API、専用サービスアカウント、WIF、カスタムロール、IAM の差分を確認する。想定外の更新や削除があれば中断する。この時点では DB は作成されない。
4. 最後のプロジェクト番号を控える。移行を確認した後は Cloud Shell の `~/.yamanote-bootstrap` に残るバックアップを安全に処分する。中断時には同じ端末と作業ディレクトリで `bash infra/setup.sh` を再実行する。移行の途中で止まった場合は先に state の所在を確認する。

以降の管理用変更は管理者が `terraform -chdir=infra/bootstrap init` と plan で確認する。通常の DB 作成は [手動実行の手順](../docs/design/github-actions.md) を参照。初回適用前に GitHub の production 環境と承認方法を確認する。

## 管理端末での代替手順とルール適用

既に `infra` にローカル state がある場合は、作業を止めてバックアップし、下記の通常の init の代わりに `terraform -chdir=infra init -migrate-state` で空の移行先へコピーする。移行前後のリソース一覧を照合する。既存のリモート state があれば上書きしない。

1. 管理端末で Google の認証に加え `pnpm exec firebase login` を実行し、双方で対象プロジェクトへの権限を確認する。
2. `terraform -chdir=infra init` 後、コンソールで既存のデータベースを確認する。未作成なら手動で作らず次へ進む。既に作成済みで state に未登録なら下記を一度だけ実行する。

   ```sh
   terraform -chdir=infra import google_firestore_database.default 'projects/yamanote-escape/databases/(default)'
   ```

3. `terraform -chdir=infra plan -out=initial.tfplan` で対象と差分を確認する。東京の DB 新規作成または既存 DB の削除保護以外の変更があれば中断する。特にロケーションは変更できない。
4. 内容を承認した場合のみ `terraform -chdir=infra apply initial.tfplan` を実行する。
5. 既存ルールがある場合は上書きの影響を確認する。初期ルールはログイン済みを含むすべてのクライアントを拒否する。実データ投入前に `pnpm exec firebase deploy --only firestore:rules --project yamanote-escape` でルールのみ反映し、コンソールで確認する。検証用 Functions はデプロイしない。

削除保護は DB 本体に適用される。個別のドキュメント削除や位置履歴の保存期限は別途設計する。
