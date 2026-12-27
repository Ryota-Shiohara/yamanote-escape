# Discordログインの準備

[採用構成](../decisions/001-tech-stack.md)に沿って第1回の認証処理を実装した。共通のアプリIDと第1回のサーバーID・運営ロールIDは [discord.ts](../../functions/src/discord.ts) で別々に保持する。これらは公開識別子で、IDを知っていても権限は得られない。

## 運営の準備

1. [Discord Developer Portal](https://discord.com/developers/applications/1586687521025433623/oauth2) の OAuth2 → Redirects に `https://yamanote-escape.web.app/auth/discord/callback` を登録する。末尾にスラッシュは付けない。Bot招待や管理者権限の付与は不要。
2. マージ後、Cloud Shell の main で `bash infra/update-access.sh discord` を実行する。初回は Secret Manager API、空のシークレット、専用サービスアカウント、署名ロール、IAM関連付け2件の計6件の追加だけを確認する。承認する場合に限り `deploy-discord` を入力する。
3. [Secret Manager](https://console.cloud.google.com/security/secret-manager?project=yamanote-escape) で DISCORD_CLIENT_SECRET にバージョンを追加し、Discord の Client Secret を直接登録する。Bot Token は使わない。秘密値は Terraform、GitHub、チャット、シェルの履歴に残さない。

4. Firebase Authentication を有効にし、既定サイトと公開用設定を確認する。Web は Hosting の予約パス `/__/firebase/init.json` から同じプロジェクトの設定を読み込む。API キーや設定 JSON をチャットや Git に貼り付ける必要はない。
5. [配信手順](deploy.md#ログイン画面の初回配信)に従い、ログイン関数と Hosting を順に反映する。既存の Deploy Functions は OwnTracks 専用で、検証用 owntracksLab を含む一括デプロイは行わない。

## Webとの接続仕様

- 同一オリジンから `POST /api/discord` に JSON で `{"action":"start"}` を送る。Hosting は SPA のフォールバックより先にこのパスを東京の discordLogin へ転送する。返された url に同じタブで遷移する。state 照合用の HttpOnly Cookie は5分間で、同じブラウザで再開始すると上書きされる。
- Discord への要求は [identify と guilds.members.read](https://docs.discord.com/developers/topics/oauth2) に限定する。戻り先では外部スクリプトの読み込み前に code と state を取得し、履歴からクエリを消す。ログや解析に送らず、同じ API に action が finish の JSON で渡す。キャンセルや期限切れは最初からやり直す。
- 関数は [本人のサーバー所属情報](https://docs.discord.com/developers/resources/user#get-current-user-guild-member) を確認し、Firebase のカスタムトークンを返す。Web は signInWithCustomToken でログインする。Discord トークンをブラウザやDBへ渡さない。未所属は403、外部API障害は503として扱う。
- showAdmin は管理画面へのリンク表示用。管理APIは操作時に対象サーバーの指定ロールを再検証する必要がある。ログインでは参加登録、位置情報の同意、管理権限の永続化を行わない。
