# 山手線逃走中のUI比較


[A × C 統合試作の画面例](hybrid.png) — index.html の「A × C」から開く。白黒と青の配色、残り時間、分割目盛りを残し、地図をメインに配置。地図拡大は対象を基準に1.45倍。仕様と正式なデザインは未確定。
デザイン選定前の独立試作。既存のアプリには接続しない。[index.html](index.html) をブラウザーで開けばビルドなしで操作できる。公式資料へのリンク以外は通信不要。

[メイン6案](main.png) ｜ [地図6案](map.png) ｜ [チーム6案](team.png) ｜ [初期の生成イメージ](study.png)

生成イメージは方向性のラフ。時刻表、スタンプ収集などの演出や文言は仕様に含まれない。比較の基準はHTMLとそこから書き出した18画面。資料のリンクと各案の配色・書体・主要部品・操作性・没入感・難易度はギャラリー内に記載した。

## 比較の前提

既存の[試作](https://github.com/Ryota-Shiohara/yamanote-escape/blob/4535275/prototypes/session/index.html)は鬼Aが地図で対象を選び、確認後に役割と履歴が変わる。[企画](../../docs/planning/overview.md)と[未決事項](../../docs/planning/game-rules.md)に沿って、この流れを固定した。各案の初期状態は同一。6時間のうち残り3時間42分15秒、Eが鬼に転換済み。実際の位置公開、QR判定、勝利条件、緊急連絡先は未設定。

|案|最初の手掛かり|比較したい利点|屋外・片手での懸念|実装|
|---|---|---|---|---|
|A 秒針|時計と目盛り|時刻を大きく見せて短時間で確認|位置比較ではページ移動が必要|低|
|B 環状案内|地名と経過分の縦列|運行案内に近い読み方で複数組を比較|実際の駅順との誤認|中|
|C 街の俯瞰|広域地図と選択欄|位置関係から探せる|上方のピン、日なたの細線|高|
|D 追跡レーダー|照準と対象送り|下部キーで順次選べる|暗部の反射、距離の誤認|高|
|E まち歩き手帳|役割印と挿絵|仲間と参加状況を話しやすい|一覧情報量が少ない|中|
|F 速報デスク|発生時刻順の履歴|中断からの復帰に強い|上の切替が遠い|中〜高|

## 実地比較の手順案

参加者ごとに見る順を変え、同じ端末の同じ明るさで日なたと日陰を比較する。安全な場所で静止して行う。各案の開始前に初期化する。

1. メインを短く見て、残り時間と鬼の組数を答える。正答と所要時間を記録。
2. 通信遅延を有効にし、Bの最終確認地と何分前かを答える。古い情報を現在地と取り違えなかったか確認。
3. 片手でCを選び、捕獲報告を閉じてから再度確定。誤タップ数と対象の認識、チーム画面での転換確認を記録。
4. 3画面それぞれで緊急案内を開き、どこまでが模擬操作か説明できるか確認。実際の通報や送信は行わない。

これらは評価計画であり実測値ではない。縮小表示ではボタンの実寸も縮むため、採用前に端末実寸、文字拡大、読み上げ、端末の省電力設定で再評価する。

## 調査範囲

公式Webサイトへの接続が制限されたため、以下の公開ソースと画面例を参照。リンク先の各社のガイドライン全文や最新版への準拠は未確認。

- [Apple Food Truck](https://github.com/apple/sample-food-truck/blob/main/App/Orders/OrderRow.swift) と [Primer](https://github.com/primer/react/blob/main/packages/react/src/ActionList/Item.tsx) の識別子と行内の情報配置をA・B・Eで比較。
- [Material Web](https://github.com/material-components/material-web/blob/main/docs/components/fab.md) のラベル付き主要操作、[Base Web](https://github.com/uber/baseweb/blob/main/src/drawer/drawer.tsx) の表示位置を選べるパネルをC・Eの操作に応用。
- [Geist](https://github.com/vercel/geist-font) の書体の使い分けからAの時計とDの等幅表示を比較。試作のフォントは端末標準。
- [Carbon](https://github.com/carbon-design-system/carbon/blob/main/packages/react/src/components/Notification/Notification.mdx) と [Fluent](https://github.com/microsoft/fluentui/blob/master/packages/react-components/react-toast/library/src/components/Toast/useToast.ts) から通知の役割と操作の分離を検討。Fでは記録を時刻順に残す。
- [デジタル庁](https://github.com/digital-go-jp/design-system-example-components-react/blob/main/src/components/ModalDialog/ModalDialog.tsx) の明示的な閉じる操作を緊急案内に使用。
- [OneBusAway](https://github.com/OneBusAway/onebusaway-android/blob/main/docs/images/arrival-row-chronological.png) の到着表示をBの時間列に、[Organic Maps](https://github.com/organicmaps/organicmaps/blob/master/iphone/Maps/Tests/UI/PlacePageTests/ActionBarViewControllerTests.swift) の状態別アクションを地図選択時に応用。
