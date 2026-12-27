# デプロイ手順

マージしても自動では反映されない。全ワークフローで GitHub の所有者本人が main から Run workflow を実行する。既存の production 環境、対象のワークフロー名、リポジトリ・所有者・実行者の数値 ID、初回実行を Google 側でも照合する。Re-run は使わない。

## 既存プロジェクトに Rules の権限を追加

初回構築済みの管理者が Cloud Shell で次を実行する。管理用の state は既存のオレゴンのバケットを使う。初期化スクリプトを最初からやり直す必要はない。

```sh
cd ~/yamanote-escape && git pull --ff-only origin main && bash infra/update-access.sh
```

初回は追加6件、変更0件、削除0件を想定する。専用サービスアカウント、WIF プールとプロバイダー、カスタムロール、IAM の関連付け2件を確認する。正しければ `deploy-rules` を入力する。新しいロールの伝播が遅れて関連付けに失敗した場合は数分待ち、同じコマンドで残りの差分を確認する。想定外の変更があれば停止する。plan や state を公開しない。

## 既定 DB の初期ルールを反映

1. [Deploy Rules](https://github.com/Ryota-Shiohara/yamanote-escape/actions/workflows/deploy-rules.yml) を main、approved_sha 空欄で起動する。これは API の読み取りだけを行う。
2. Summary の unchanged は全拒否と一致しており、操作不要。create はリリース未作成。replace は現在の内容と異なるため、[コンソール](https://console.firebase.google.com/project/yamanote-escape/firestore/rules) で既存の利用者と影響を確認する。全拒否にするとログイン済みのクライアントからも読み書きできなくなる。
3. 反映する場合だけ、確認済みの完全な SHA を入力して新たに実行する。対象は `projects/yamanote-escape/releases/cloud.firestore` のみ。検証済みの firestore.rules とハッシュが異なると停止する。将来ルールを変更するときはテストと照合値を合わせてレビューする。
4. verified はリリースを読み戻し、ルールセットの内容が一致したことを示す。反映の伝播と実クライアントの動作確認は別途必要。管理者の Admin SDK はルールを迂回するので検証に使わない。実データは認可と削除手順を確認するまで投入しない。

異常時は空欄で現在の状態を再確認する。生成済みのルールセットは自動削除しない。既存の動作に戻す場合は管理者が Firebase コンソールで直前の安全な版を確認して再公開する。

## Functions と Hosting の有効化条件

現在はワークフローと Terraform の定義だけを用意し、両方とも無効にしている。コードがない場合は認証前に終了する。次の準備ができた対象だけを別の PR で `infra/bootstrap/deploy.tf` の deploy_targets に追加し、テストと承認する差分の範囲を更新する。Rules 用の更新コマンドは他の対象を拒否する。

| ワークフロー | 反映先と準備するもの |
| --- | --- |
| Deploy Functions | services/owntracks の Node.js 24 HTTP エントリ owntracks を東京の第2世代関数として作成する。検証用 functions/ は使わない。ビルド権限、実行用 SA、端末認証、同意・期間チェック、公開範囲とコストを有効化前に検証する。匿名アクセスは追加しない。 |
| Deploy Hosting | apps/web の build が生成する dist だけを Firebase Hosting に配信する。既定サイトの所有と既存配信の有無、ビルド成果物の機密情報を事前確認する。 |

各対象でサービスアカウントと WIF プールを分ける。Rules 用ロールはプロジェクト単位でルールを変更できる。差分確認にも同じ主体を使うため、サービスの限定と SHA 照合はレビュー済みのワークフロー側で行う。ルール変更はデータの公開範囲に影響するので、権限とコードを同時に確認する。
