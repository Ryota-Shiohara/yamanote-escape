# デプロイ手順

## アプリの自動配布

所有者が main にマージすると [Release](https://github.com/Ryota-Shiohara/yamanote-escape/actions/workflows/release.yml) が Verify を呼び、成功後に変更のあるアプリを OwnTracks → Discord Login → Event Roster → 時刻更新 → Hosting の順で配布する。PR は Verify のみ。Firestore Rules、Terraform、IAM、常駐ボットの更新は手動。時刻更新関数の初回設定は[運用手順](../decisions/010-timetable.md)を参照する。インフラ変更が先に必要な機能はPRを分け、管理者の反映後にアプリをマージする。

### 初回のみ

この変更のマージ直後はアプリ配布対象なしの想定。次のアプリ変更前に、管理者の Cloud Shell で実行する。

```sh
cd ~/yamanote-escape && git pull --ff-only origin main && bash infra/update-access.sh cd
```

既存の WIF プロバイダー functions、login、roster、hosting の attribute_condition 更新だけを確認する。初回の想定は追加0・変更4・削除0。条件は既存の手動経路に Release 経由の呼び出しを追加する。想定どおりなら `deploy-cd` と入力する。スクリプトは他の差分を拒否する。state や plan は公開しない。未適用の場合、自動ジョブの Google 認証は失敗する。production 環境では main のみを許可する。

### 日常運用

- 前回成功した Release からの変更を集計する。成功履歴がない場合は反映確認済みの #29 が基準。過去の履歴が消えると再配布する場合がある。未反映のアプリ変更がなければ資料だけの更新で配布しない。
- 実行中の配布はキャンセルしない。main の先頭が変わっていたら次の配布前に停止する。次の Release で未反映分も対象に含める。途中失敗時は後続配布を止める。反映済みのサービスは自動で巻き戻さない。
- 関数は ACTIVE、Hosting は公開 HTML とビルドの一致を確認する。ログインやゲーム操作の実機検証は別途行う。
- 失敗を解消したら所有者が Release → Run workflow → main で再実行する。Re-run は使わない。アプリを戻すときは revert PR をマージする。シークレットのみの変更時は従来どおり個別の Deploy ワークフローに最新 main の完全な SHA を渡す。
- Discord 通知は任意。リポジトリの Actions Secret `CD_DISCORD_WEBHOOK` に専用の Discord Webhook URL を設定した場合だけ配布結果・対象・短縮 SHA・実行リンクを送る。ログ、認証情報、参加者情報は送らない。通知失敗は警告のみ。
- 配布ファイルや共通モジュールを増やす場合は `infra/release.mjs` とテストを更新する。配布の仕組みだけの変更はアプリ更新を伴わない。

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

Functions は [OwnTracks の実機検証手順](../research/field-test.md) に従って有効にする。Hosting の配信前に配信元とログイン関数への転送設定を確認する。Rules と Functions の権限追加は別々に行う。

| ワークフロー | 反映先と準備するもの |
| --- | --- |
| Deploy Functions | services/owntracks の Node.js 24 HTTP エントリ owntracks を東京の第2世代関数として作成する。検証用 functions/ は使わない。ビルド権限、実行用 SA、端末認証、同意・期間チェック、公開範囲とコストを有効化前に検証する。匿名アクセスは追加しない。 |
| Deploy Hosting | apps/web の build が生成する dist だけを Firebase Hosting に配信する。既定サイトの所有と既存配信の有無、ビルド成果物の機密情報を事前確認する。 |

各対象でサービスアカウントと WIF プールを分ける。Rules 用ロールはプロジェクト単位でルールを変更できる。差分確認にも同じ主体を使うため、サービスの限定と SHA 照合はレビュー済みのワークフロー側で行う。ルール変更はデータの公開範囲に影響するので、権限とコードを同時に確認する。


## ログイン画面の初回配信

本番への反映は自動では行わない。ログインだけで名簿登録や位置取得をしない。画面の地図は説明用の模式図。

1. [Discordログインの準備](discord-login.md)を済ませる。マージ後、Cloud Shell で最新の main を取得し、`bash infra/update-access.sh web` を実行する。初回の追加は15件。Hosting API、login と hosting のデプロイ用アカウント・WIF・IAM 各5件、API利用権限2件、ビルドと認証のサービスアカウント利用権限2件。変更・削除がなく対象を確認できた場合に `deploy-web` と入力する。
2. [Deploy Discord Login](https://github.com/Ryota-Shiohara/yamanote-escape/actions/workflows/deploy-login.yml) を実行する。東京のビルド環境を再利用し、認証専用の実行アカウントで起動する。既存の OwnTracks やローカル検証用の関数は配布しない。Secret Manager のバージョンを変更した際は再デプロイする。
3. `gcloud functions describe discordLogin --gen2 --region=asia-northeast1 --project=yamanote-escape --format='value(serviceConfig.service)'` で Cloud Run の対象を確認する。初回はログイン前の利用者から呼び出すため認証関数に限り公開が必要。外部からのリクエストで料金が発生し得る。公開を承認し、対象の末尾が discordlogin と一致した場合だけ管理者が実行する。

   ```sh
   gcloud run services add-iam-policy-binding discordlogin --region=asia-northeast1 --project=yamanote-escape --member=allUsers --role=roles/run.invoker
   ```

4. 既定の Hosting サイトの所有と既存コンテンツを確認してから [Deploy Hosting](https://github.com/Ryota-Shiohara/yamanote-escape/actions/workflows/deploy-hosting.yml) を実行する。`https://yamanote-escape.web.app/` で認証、キャンセル、未所属、再読み込み、ログアウトを確認する。認可コードを含むURLは共有しない。
5. 公開停止時は上のコマンドの `add-iam-policy-binding` を `remove-iam-policy-binding` に置き換える。画面を戻す場合は Firebase Hosting のリリース履歴から直前の版に戻す。
