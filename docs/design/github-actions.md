# GitHub Actions と Google Cloud の認証

## PR と反映を分ける

Verify は PR で直接、main では [Release](deploy.md) から呼び出して動く。contents の読み取りだけを許可し、Google の認証と実際の state を使わない。Firestore ワークフローは手動実行専用で、マージしてもクラウドには変更を加えない。

## 初回の実行方法

1. [管理者の初期化](../../infra/README.md) を終え、対象の Firebase プロジェクトで既定 DB が未作成であることを確認する。既存 DB は管理者が先に取り込む。
2. GitHub の Settings → Environments → production でデプロイ対象を main に限定する。単独運用時は所有者による手動実行と SHA 入力で作成意思を確認する。これは独立した第三者の承認ではない。共同運用時は Required reviewers を追加する。環境の作成や保護設定はこのコードの対象外。
3. Actions → Firestore → Run workflow で main を選び、Cloud Shell が表示した数字のプロジェクト番号を入れる。approved_sha は空欄にする。初回は権限伝播に数分かかることがある。
4. Summary に unchanged と出たら終了。create の場合はコミットと設定を確認する。東京の Standard、Native、既定 DB、削除保護ありの新規作成だけを許可する。同じ番号と確認済みの完全な SHA で新たに Run workflow を実行すると、その時点で再計画して条件が一致した場合だけ反映する。過去のジョブの Re-run は許可しない。
5. もう一度空欄で確認し、unchanged を確認する。実データ投入前に[拒否ルールの適用](../../infra/README.md#管理端末での代替手順とルール適用)を別途行う。Functions は検証専用のためデプロイしない。

実行ログや PR に state、認証情報、実際の plan は載せない。エラー時は管理端末で詳細を確認する。更新、削除、別リソースを含む差分は自動反映しない。旧構成ですでに API を管理している場合は、管理者が両方の state をバックアップし、bootstrap で API を管理した後に infra の removed による管理解除だけを確認して適用する。

## 権限と制約

[WIF 定義](../../infra/bootstrap/github.tf) で GitHub の発行元、対象プロバイダーの既定 audience、所有者とリポジトリの数値 ID、実行者 ID、main、手動イベント、固定ワークフロー、production、初回実行に絞る。所有者やリポジトリ名の変更時は条件を見直す。

差分確認と作成は同じ専用サービスアカウントを使用する。確認時にも作成権限があるため、信頼済みの main に限定する。DB 作成権限はプロジェクト単位で、作成対象はワークフローでも制限する。ドキュメント読み書き、DB 削除、API 有効化、IAM 変更は付与しない。GCS は一覧に管理用オブジェクト名も含まれるが、内容の読み書きは通常の state とロックの2オブジェクトに限定する。

初回は管理者が Cloud IAM で継承権限も確認し、管理用 state にアクセスできないことを検証する。異常時はプロバイダーを無効化し、発行済み資格も考慮してサービスアカウントの権限を停止する。Secret scanning、Push protection、脆弱性の非公開報告は GitHub で別途確認する。

[Google Cloud の公式手順](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) · [GitHub の OIDC クレーム](https://docs.github.com/en/actions/reference/security/oidc)
