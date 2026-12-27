# GitHub Actions と Google Cloud の認証設計案

今回導入する Verify は PR と main のテストのみ。GitHub の保護設定、Google Cloud の IAM、Workload Identity Federation（WIF）、デプロイは未設定として扱い、実環境に接続する前に確認する。

## 検証と反映を分ける

| 実行契機 | 実行内容 | 認証 |
| --- | --- | --- |
| main 宛ての pull_request と main への push | Terraform の書式、構文、モック、Functions と Firestore のテスト | contents の読み取りのみ。OIDC 発行権限なし |
| 将来の手動実行 | 保護された main の確定コミットで差分を確認 | 専用の読み取り主体。state のロック取得と解放だけは別途権限を検討 |
| 将来の承認後 | 同一コミットで再計画し、差分が変われば中止 | production 環境の承認を経た専用の反映主体 |

公開リポジトリでは実際の plan、state、差分の生ログを Actions の出力、コメント、成果物に載せない。非公開で差分を確認する仕組みができるまでは、実環境の操作は管理端末に限定する。

## WIF を有効化する前の確認

1. GitHub の Secret scanning、Push protection、非公開の脆弱性報告を確認する。main に PR と Verify の成功を必須とし、強制 push と削除を制限する。ワークフロー、Terraform、依存関係の変更は特に確認する。
2. production 環境を main 限定にし、承認者を指定する。単独運用で自己承認を禁止すると反映できなくなるため、承認者を確保できるまでは手動運用を続ける。
3. 専用の WIF プールで GitHub の発行元と対象プロバイダーの audience を検証する。以下は反映用プロバイダーの属性条件案。ワークフローはまだ作成していない。所有者変更や移管時は ID とパスを再確認する。

```cel
assertion.repository_owner_id == '169583185' &&
assertion.repository_id == '1513087399' &&
assertion.ref == 'refs/heads/main' &&
assertion.event_name == 'workflow_dispatch' &&
assertion.workflow_ref == 'Ryota-Shiohara/yamanote-escape/.github/workflows/apply.yml@refs/heads/main' &&
assertion.environment == 'production'
```

4. リポジトリ ID を属性にマッピングし、該当主体だけに専用サービスアカウントの利用を許可する。プール全体への許可、Owner、Editor、長期鍵を使わない。反映ジョブだけに id-token の発行を許可する。IAM、WIF、バケット管理は通常の反映権限から外す。GCS の両 state は同一バケットのため、プレフィックスを分けるだけではアクセス制御にならない。IAM 条件と実際のアクセス拒否を検証する。
5. fork、別ブランチ、別ワークフロー、環境指定なしの各ケースで認証を拒否することを確認する。異常時はプロバイダーを無効化し、発行済み資格の有効期間も考慮して対象主体の権限を停止する。

[Google Cloud の公式手順](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) · [GitHub の OIDC クレーム](https://docs.github.com/en/actions/reference/security/oidc)
