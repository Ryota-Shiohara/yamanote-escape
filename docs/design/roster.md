# 第1回の参加登録とチーム編成

ログイン後、参加者は「参加する」を押して初めて名簿に載る。運営も同じ手順で参加できる。運営は参加登録前から `/admin` に移動できる。

## 編成の流れ

1. 運営が名簿から編成画面を開き、2人ずつ割り当てる。所属済みの人を選ぶと入れ替わる。途中の下書きは運営間で共有され、参加者には前回の公開内容が残る。
2. 初期鬼を1組選んで公開する。テスト用に最低2組とし、欠席者を想定して未所属者がいても人数を確認して公開できる仮仕様。全員の割り当てを必須にすると漏れを防げるが、当日欠席への対応が別途必要になる。
3. 参加者は「編成を確認」で自分の役割、相方の表示名とユーザー名を確認する。未所属者には待機画面が表示される。編成・進行は[自動更新](game.md)し、[本番Bot](discord-bot.md)をセットアップすると公開済みの編成がDiscordにも同期される。
4. 公開後からゲーム開始まではどちらのメンバーも自チームを改名できる。運営が下書きで別名を設定済みの場合は再公開時にそちらが優先される。古い版からの更新は拒否する。

## データと権限

- `POST /api/roster` に Firebase ID トークンを Bearer として送る。対象イベント、サーバー、ロール、登録者ID、表示名をリクエスト本文から受け付けない。
- 全操作で Firebase のカスタム認証を確認し、本人のDiscord IDで [Get Guild Member](https://docs.discord.com/developers/resources/guild#get-guild-member) を呼び出す。list、save、publish、control には対象サーバーの指定運営ロールが必要。Discord 障害時は取得・登録を中止する。更新前から開いている名簿は自動消去されないため、共有端末ではログアウトする。
- 登録先は `events/ye-001/participants/{Firebase UID}`。UIDはDiscord IDに由来し、文書には登録時の表示名・ユーザー名・登録時刻を保存する。再登録で上書きしない。運営にはID・表示名・ユーザー名と編成を返す。編成は `events/ye-001/setup/teams` に保存する。退会後も登録記録は自動削除されない。検証後は編成文書と対象の参加者文書を管理者が削除し、正式募集前に保存期限と辞退対応を決める。
- 位置情報は取得しない。Firestore のクライアントルールは全拒否を維持する。名簿関数の実行アカウントには既定DBの読み取り・一覧・作成・更新とトランザクション開始を許可する。IAMはコレクション単位で分離できない。実測位置の保存期間と重なる運用の前に分離を見直す。

## 初回配信

1. [Discord Developer Portal](https://discord.com/developers/applications/1586687521025433623/installation) で Guild Install の bot スコープを使い、対象のアプリを第1回サーバーに追加する。名簿照会のために管理者権限やメッセージ読み取り権限を付与しない。
2. マージ後のCloud Shellで最新の main を取得し、`bash infra/update-access.sh roster` を実行する。初回は13件の追加を想定。デプロイ用のアカウント・WIF・IAMが5件、API利用とビルド・実行アカウント利用が3件、実行アカウント、シークレット、参照権限、DBロールと関連付けが計5件。削除・更新がなく、差分を承認した場合のみ `deploy-roster` を入力する。
3. Bot Token を [Secret Manager](https://console.cloud.google.com/security/secret-manager?project=yamanote-escape) の DISCORD_BOT_TOKEN に新しいバージョンとして直接保存する。OAuth2 Client Secret とは別物。チャット・GitHub・シェルに貼らない。既存のBot Tokenを再発行すると他の利用箇所も更新が必要になる。
4. [Deploy Event Roster](https://github.com/Ryota-Shiohara/yamanote-escape/actions/workflows/deploy-roster.yml) を確認済み main の SHA で実行。新規作成時には公開権限を追加しない。Secret Manager の値を変更した場合は再デプロイする。
5. 管理者は `gcloud functions describe eventRoster --gen2 --region=asia-northeast1 --project=yamanote-escape --format='value(serviceConfig.service)'` で対象を確認する。外部からのリクエストには料金が発生し得る。公開を承認し、対象の末尾が eventroster と一致した場合のみ次を実行する。アプリ内では全操作に本人認証が必要。

   ```sh
   gcloud run services add-iam-policy-binding eventroster --region=asia-northeast1 --project=yamanote-escape --member=allUsers --role=roles/run.invoker
   ```

6. 認証なしでの名簿取得が拒否されることを確認してから Deploy Hosting を実行する。一般参加者と運営で権限差を確認する。停止時は Hosting の直前の版へ戻し、上のコマンドの add-iam-policy-binding を remove-iam-policy-binding に置き換えて公開権限を外す。
