# リザルトの運用と検証

[順位](../planning/game-rules.md)・[表彰](../planning/results.md)・[技術判断](../decisions/011-results.md)

## 対象と進行

新版で開始した本番ゲーム（setup/teams の archive が true）のみ対象。開始前に参加者へ写真・撮影地点・詳細な軌跡の共有と無期限保存を説明する。旧版の端末設定はリプレイ対象外。新しい同意表示を確認して再発行する。端末資格の失効・撤回は保存済みの記録に遡及しない。

終了後、運営のゲーム進行画面で「集計を開始」を押す。期限はサーバー時刻で判定し、画面を開くまで集計の書き込みは発生しない。初回集計後、離脱・失格や集計条件を確認する。必要な判定を選び、参加者にも表示できる理由を記入し再集計する。離脱・失格は結果上の扱いであり、ゲーム中の陣営変更操作ではない。運営による手動捕獲は捕獲者不明。実績を割り当てるには QR を使用する。

「この版を確定」後、表彰式を表示し、司会者が左右キーで進行する。終了後に「一括公開」を押す。結果通知を有効にした本番 Bot では公開した版ごとに通知を用意する。参加者側では「公開状況を更新」で確認できる。訂正は旧版を公開したまま再集計・再確定・再公開する。

公開版の保存データ管理で手動削除を行うと開催回全体の軌跡、捕獲地点、LOG UP・ミッションの投稿・撮影地点・写真を削除する。削除開始時に取得を拒否し、失敗時は同じ操作を再実行する。削除後は再集計不可。結果版に含まれる統計、接近した人の組み合わせと時刻、受賞記録は残る。外部共有済みの画像は回収されない。

## 集計と保存

- 各開催回は events/{eventId} 配下に分離する。本番進行の参照先は既存の第1回。結果 API は ye- と3〜8桁の番号を受け付け、同じ Discord サーバーでの運営権限または当該回の公開編成を検査する。過去一覧の索引は resultLibraries/{uid}/events。新たな開催回の作成機能は含まない。
- gameEvents は進行操作・ミッション増減の正本。LOG UP は既存台帳を使用する。停止中も実時間で進む未提出補正をゲーム経過時間に換算し、低得点補正との和集合を集計する。ペア離脱補正は含めない。
- positionHistory は1人10分ごとに1文書。30秒枠内は最新点で置換する。1受信ごとに最大1書き込み増える。8時間で1人最大48文書（終了境界を除く）。20人なら一括集計で最大約960文書を読む。閲覧時は地図を開いてから対象者ごとに取得する。通信量は履歴件数と参加人数に依存する。写真は選択時に取得する。
- setup/resultSettings の任意の数値を開始時に固定する。accuracy は50m、gap は180000ms、speed は150km/h、coverage は70%、radius は150m、dwell は120000ms、near は200mが初期値。距離は有効な連続点間の平面近似で、停止・長い欠損を分断し、測位誤差内の動きを除く。チームは30秒枠ごとの有効メンバー平均を合算。記録率は有効点のある枠の比率。駅は最寄り代表点に対応する駅名で重複排除する。同名別駅や地下の利用は断定できない。
- ニアミスは両者の測位時差15秒以内、精度半径の合計60m以内かつ別陣営の時だけ抽出。3分以内の連続接近から最短の場面を選び、50m単位の目安を表示する。距離や経路は実測経路を保証しない。
- setup/results の version、confirmed、public で表示先を制御する。resultRuns/{版} に理由・処理者・ルール・集計版、blocks に圧縮した結果を512KiBずつ保存する。予期した版が一致した場合だけ全体を同一トランザクションで保存する。競合時は再取得する。履歴の一括集計やトランザクション上限については大規模開催前に負荷試験が必要。
- Firestore のクライアント全面拒否を維持する。既存の単一フィールド索引を使用する。デプロイ対象は Web、eventRoster、OwnTracks 受信、Discord Bot。既存の TTL や IAM の変更は不要。運用前に履歴保存・公開・手動削除を架空データで確認する。

## 検証

pnpm build と pnpm test の後、Firestore Emulator で test:rules と test:field の検証を実行する。Windows の引用符で失敗する場合は emulators:exec の実行対象を二重引用符で囲む。Chrome がある環境で node apps/web/test/results-browser.mjs を実行すると、架空の応答を用いて以下の画像を更新する。

[入口](screenshots/results-entry.png) ／ [GPS同意](screenshots/results-gps.png) ／ [同意欄](screenshots/results-gps-bottom.png) ／ [LOG UP撮影](screenshots/results-logup.png) ／ [ミッション撮影](screenshots/results-mission.png) ／ [待機](screenshots/results-waiting.png) ／ [読込中](screenshots/results-loading.png) ／ [エラー](screenshots/results-error.png) ／ [全体](screenshots/results-overview.png) ／ [鬼勝利](screenshots/results-hunter.png) ／ [順位](screenshots/results-ranking.png) ／ [チーム](screenshots/results-team.png) ／ [順位推移](screenshots/results-trend.png) ／ [個人](screenshots/results-player.png) ／ [賞](screenshots/results-awards.png) ／ [該当なし](screenshots/results-empty.png) ／ [地図](screenshots/results-map.png) ／ [接近・履歴](screenshots/results-timeline.png) ／ [写真](screenshots/results-album.png) ／ [共有](screenshots/results-share.png) ／ [投稿](screenshots/results-post.png) ／ [過去](screenshots/results-library.png) ／ [管理](screenshots/results-admin.png) ／ [開幕](screenshots/results-opening.png) ／ [表彰式](screenshots/results-ceremony.png) ／ [写真スライド](screenshots/results-photo-slide.png) ／ [受賞](screenshots/results-award-slide.png)
