# 010 出発時刻を指定した経路検索

駅間と時刻表を端末で照合し、外部の経路検索サービスは使わない。時刻データの更新・配布はGoogle Cloudの従量課金サービスを使う。

## データ

[TokyoGTFSの鉄道GTFS](https://mkuran.pl/gtfs/)はJR東日本・東京メトロ・都営地下鉄を含み、提供者は時刻データをMini Tokyo 3D由来のMITライセンスと明示している。[ライセンスと出典](../../apps/web/public/data/LICENSE-timetable.txt)を添付する。非公式の参考データであり、運休・遅延を含む正確性は保証されない。

[変換スクリプト](../../scripts/timetable.py)は、公式資料と参考境界を基に登録済みの駅間だけに列車の停車順を照合し、対象駅間の発着時刻、運行日、例外日を生成する。対象外の駅間を飛び越えて案内しない。駅名の表記ゆれを明示的に正規化し、入力データの駅順と対象駅間の欠落を検査する。全線データを検索時に取得せず、端末への通信量を減らす。

Cloud Schedulerが毎週月曜日03:23（日本時間）に認証付きでCloud Functionsを呼び出す。[更新処理](../../services/timetable/index.cjs)は公開元の路線データと[祝日データ](https://holidays-jp.github.io/)を取得し、[生成処理](../../scripts/build-timetable.mjs)ですべての対象駅間を検証した後、Cloud Storageの公開用バケットの単一ファイルを更新する。途中で失敗した場合は前回のファイルを保持する。バケットには公開可能な時刻データとライセンスだけを置く。検索駅、日時、位置は配布元に送信しない。

生成日時から14日を超えたデータと、生成日から14日より先の日付は案内しない。祝日データは生成前日から15日後まで生成し、深夜の列車にも対応する。端末に保存済みで有効なデータはオフラインでも使用でき、1週間を過ぎたら配布元への更新を試みる。取得に失敗した場合は14日以内の端末キャッシュを使う。年末年始など祝日以外の特別ダイヤ、遅延・運休は含まれない。

## 運用

[専用Terraform構成](../../infra/timetable/main.tf)で公開用Storage、更新関数・Schedulerの専用サービスアカウント、呼び出し権限と週1回のジョブを管理する。Storageは無料利用枠の対象となるUS-CENTRAL1、関数とSchedulerはasia-northeast1とする。Functions、Storage、Schedulerには無料枠があるが、Blazeプランが必要で、通信量・リクエスト数・ビルドなどによっては課金される。予算アラートは利用額の通知であり、自動停止を保証しない。利用前に[Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)、[Functions](https://firebase.google.com/docs/functions/quotas)、[Scheduler](https://firebase.google.com/docs/functions/schedule-functions)の料金と無料枠を確認する。

初回の環境構築とIAM変更は、対象とTerraformのplanを確認してから管理者が行う。既存のTerraform stateとは別の `terraform/timetable` prefixを使う。以下は時刻用バケット、runtimeとschedulerのアカウントを作成済みで、Schedulerはまだ未作成の場合の手順。既にSchedulerを有効にしている場合は `enable_schedule=true` を維持し、削除が出る計画を適用しない。

1. PRブランチの最新版を取得する。`terraform -chdir=infra/timetable init` の後、`terraform -chdir=infra/timetable plan` を確認する。既存リソースに変更がなければ、配布用アカウント、WIFプール・プロバイダー、WIFの利用権限、Cloud Functionsデプロイ権限、Service Usage権限、runtime・buildアカウントの使用権限の8件が追加される。想定外の変更や削除がない場合に適用する。WIFはリポジトリID、所有者ID、実行者ID、main、production、初回実行と固定ワークフローに限定する。Cloud Functions Developerロールはプロジェクト単位であることを確認する。
2. `gcloud storage cp apps/web/public/data/LICENSE-timetable.txt gs://yamanote-escape-timetable/LICENSE-timetable.txt` でライセンスを置く。
3. PRをマージすると、[Release](../../.github/workflows/release.yml)が検証・変更判定後に[Deploy Timetable](../../.github/workflows/deploy-timetable.yml)を呼び、時刻更新関数をデプロイする。対象ファイルの照合、main先頭SHAの再確認、非認証アクセスの拒否を確認する。Release実行者は所有者アカウントに限定する。失敗時は原因を解消し、mainのReleaseを手動実行する（Re-runは不可）。
4. 関数がACTIVEになったら、`terraform -chdir=infra/timetable plan -var=enable_schedule=true` でSchedulerと専用アカウントへの呼び出し権限を確認し、同じ変数で適用する。
5. `gcloud scheduler jobs run timetable-weekly --location=asia-northeast1 --project=yamanote-escape` で初回更新を実行し、ログ、生成日時、公開ファイル、ブラウザーからの取得を確認する。失敗時はCloud LoggingとSchedulerを確認して再実行する。初回データが生成されるまでは、有効な同梱時刻データがある場合のみ時刻検索できる。

IAMの変更とデプロイは対象と差分の確認後に行い、認証情報・state・planを共有しない。GitHubのproduction環境ではmainのデプロイを許可する。検証用PRのワークフローにクラウド認証は渡さない。

## 検索と限界

GTFSの運行曜日・例外日、24時以降の表現と同一列車の停車順を考慮し、対象駅間の中で最も早く到着する経路を探索する。別列車への乗換は一律5分とする暫定値であり、実際の駅構内での移動を保証しない。参考時刻であることと、遅延・運休が含まれないことを画面に表示する。データが取得できない・古い・対象外のときは時刻を推測せず、既存の駅数検索を利用できるようにする。

開催前にデータの有効性、配布条件、運行状況と境界付近の乗換を確認する。
