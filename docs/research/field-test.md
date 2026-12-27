# OwnTracks 短時間検証

対象は同意した本人の端末1台。検証は1回1〜120分で、最初は15分を想定する。この設定はゲーム本番のルールには使わない。検証中は運営者が Cloud Shell を監視する。歩行中の操作を避け、実際の居場所、アカウント、端末の認証値、画面写真は共有しない。

## 1. 権限と非公開関数の準備

前提は既定 DB、全拒否ルール、管理用の GCS state、GitHub production 環境が利用可能なこと。既存の Cloud Shell で、main へのマージ後に管理者が実行する。

```sh
cd ~/yamanote-escape && git pull --ff-only origin main && bash infra/update-access.sh functions
```

初回は最大21件の追加を想定する。変更と削除は認めない。API 4件、Functions 用の WIF とデプロイ主体、実行・ビルド主体と IAM、東京のイメージ保管先、検証用 TTL のみを確認し、承認する場合は `deploy-functions` と入力する。関連付け直後のロール反映待ちでは数分後に同じコマンドで再確認する。TTL の有効化にも時間がかかる。権限エラー時に Owner や Editor を与えない。

[Deploy Functions](https://github.com/Ryota-Shiohara/yamanote-escape/actions/workflows/deploy-functions.yml) の Run workflow から main を選択し、承認済みの完全なコミット SHA を入力する。関数は東京、最小0・最大2インスタンス。リリースだけでは公開権限を追加しない。既存の公開設定を自動で解除する処理もない。再デプロイは検証窓を閉じてから行う。

受信者の権限は既定 DB のトランザクション、取得、更新に限定する。Firestore の IAM は同じ DB 内のコレクション単位では分離できない。検証中は他の参加者データを入れず、実運用前に権限と分離を再検討する。ビルド、イメージ保管、通信、Firestore の読み書きには費用が生じ得る。TTL 削除は無料枠対象外。最大インスタンス数は課金の上限ではない。

## 2. 本人の同意後に検証を開始

目的、保存内容、閲覧者、削除、撤回方法を下記のとおり説明する。位置情報の利用に同意したあと、Cloud Shell の個人用端末で実行する。Node.js 24 を使用する。

```sh
cd ~/yamanote-escape/services/owntracks
npm ci --ignore-scripts && node trial.js 15
```

- TTL が ACTIVE かつ既存の allUsers 起動権限がないことを確認する。対象と時間を確認して `open-trial` を入力すると、端末資格を発行し、対象の Cloud Run サービスに限り allUsers へ起動権限を付ける。外部からのリクエストで料金が生じるため、必要な間だけ開く。端末認証は別途関数が行う。
- 端末 ID は緊急削除用に手元に控える。認証情報の表示中は画面共有や端末ログ記録をしない。OwnTracks は HTTP モードで、表示された HTTPS URL と Username・Password を個別の欄に入力する。URL に資格やクエリを入れない。Basic 認証を有効にする。暗号化ペイロードは未対応。以前のキューに私的な測位が残っていないことを確認する。
- OS で位置情報を許可し、手動で1回送信してから Cloud Shell で Enter を押す。count が増えることを確認する。増えない場合は IAM の反映、URL、認証、端末の時計、位置権限、HTTP ステータスを確認する。測位開始前の点や未来時刻、古い点、同一秒の再送、位置以外の通知は 200 と空配列で破棄する。
- 画面ロックとバックグラウンド復帰、機内モード解除を順に試す。maxGapSeconds は最新位置を更新した受信間の最大秒数、maxDelaySeconds は最大到着遅延。測位時刻と受信時刻は Unix 秒。電池や精度の未送信は異常扱いしない。集計値以外を共有しない。
- 同意撤回・検証終了時は端末側の測位と送信を止め、Cloud Shell で `stop` と入力する。端末設定から資格も消す。資格・位置の削除と allUsers の解除が両方表示されることを確認する。端末が停止してもサーバー側の終了操作は必要。

### iPhone で設定の手入力を省く場合

上記の手入力版とどちらか一方だけを使う。参加者への配布機能は未実装。検証用の端末で既存の接続先や端末 ID を上書きしてよい場合だけ進める。インポート前に未送信キューが空で、Secret encryption key が未設定であることを確認する。アプリを Quiet にする。

1. OwnTracks の Settings 下部で Remote Control 横の詳細ボタンを開く。Allow external configuration だけを一時的にオンにする。設定変更の確認画面も共有しない。
2. 本人の同意後、Cloud Shell で次を実行する。対象と期間を確認し、承認時だけ `open-trial` と入力する。検証中はターミナルを閉じない。

   ```sh
   cd ~/yamanote-escape/services/owntracks
   npm ci --ignore-scripts && node trial.js 15 --ios
   ```

3. 緊急削除用の端末 ID を手元に控える。Cloud Shell の「ファイルをダウンロード」で表示された絶対パスの .otrc を取得し、自分の iPhone で開く。例として本人の Mac から本人の iPhone へ AirDrop できる。平文の一時パスワードが含まれるので、公開リンク、共有ストレージ、チャット、メールには載せない。安全に移せない場合は `stop` で中止する。
4. 「ファイル」で .otrc を OwnTracks で開き、変更内容を確認して承認する。Allow external configuration をオフに戻し、ダウンロードしたコピーを「最近削除した項目」も含めて削除する。HTTP と Manual を確認して地図右上から手動送信する。Cloud Shell で Enter を押し、設定の手入力なしで count が増えれば成功。
5. 端末は Quiet に戻し、Cloud Shell に `stop` を入力する。資格・位置の削除と公開停止の両方を確認する。Cloud Shell の生成ファイルは終了処理で削除する。強制終了時は下記の復旧に加え、表示された .otrc が残っていれば削除する。取り込んだ設定自体は端末に残るため、テスト用の接続情報を消す。

[公式 iOS 実装](https://github.com/owntracks/ios/tree/5413984e8fe7960ea55c9a9634ed2db39a6e1b32/OwnTracks/OwnTracks) の Settings.h、Settings.m、LocationManager.h、OwnTracksAppDelegate.m、OwnTracking.m を参照。HTTP は mode 3、手動送信は monitoring 0。extendedData を無効にして Wi-Fi 名・BSSID の付加を抑え、リモート操作も無効にする。実機でのインポートと送信の成否はアプリのバージョンごとに確認する。

## 3. 保管と中断時の復旧

運営管理者だけが扱う `owntracksTrials/{ランダムID}` 1件に資格のハッシュ、開始・終了、同意、最新の座標・精度・測位時刻・受信時刻・電池残量、受信統計を置く。軌跡は保持しない。位置を含む応答は返さない。Cloud Run のアクセスログには時刻や IP などが残り得る。検証終了後の受信はサーバーで拒否し、通常は終了時に1件ごと削除する。削除漏れは [Firestore TTL](https://firebase.google.com/docs/firestore/ttl) で期限後に非同期削除する。通常24時間以内が目安で即時削除は保証されない。

**Cloud Shell の強制終了や回線断では、公開権限は時間だけで失効しない。** 次の手順で速やかに公開停止と削除を確認する。公開中は有効な資格がなくても不正なリクエストの処理費用が生じ得る。

```sh
gcloud run services remove-iam-policy-binding owntracks --region=asia-northeast1 --project=yamanote-escape --role=roles/run.invoker --member=allUsers
cd ~/yamanote-escape/services/owntracks
node admin.js revoke 端末ID
```

削除済みなら再実行しても問題ない。ID を紛失した場合は管理者が Firestore コンソールの owntracksTrials で該当の検証を特定して削除する。運営者が明示的に有効化した資格以外を消さない。端末も別途停止する。

## ローカル検証

```sh
pnpm install --frozen-lockfile
npm --prefix services/owntracks ci --ignore-scripts
pnpm test:field
```

エミュレーターと Functions Framework に架空データを送り、同意、認証、重複、逆順、撤回、競合、削除を確認する。Node.js 24 で既存の受信判定を共有し、テスト・デプロイ前に receive.ts をコピーする。Cloud Build で単独インストールできるようサービス内に npm lock を持つ。実機、実際の IAM、TTL 削除、費用の確認は別途必要。
