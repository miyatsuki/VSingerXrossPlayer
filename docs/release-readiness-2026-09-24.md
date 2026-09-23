# 実装計画の公開前棚卸し（2026-09-24 01:30 JST）

この記録は[計画11の7つの判定項目](implementation-plans/11-validation.md)を、現在の作業ツリーと既存の検証証跡で点検したもの。**公開可能という判定ではない**。計画00〜11はすべて一部実装で、項目別の残作業は[TODO](implementation-plans/TODO.md)にある。

| 判定項目 | 現時点 | 根拠・残り |
| --- | --- | --- |
| 1. 全計画の実装状況と未接続機能 | 棚卸し済み、実装は未完 | 00のURL・画面状態の所有、01の埋め込み境界、09・10の人が聴いた内容、11の実機・利用者確認などが残る。[TODO](implementation-plans/TODO.md)に分離。 |
| 2. オフラインテストとPC／スマホの主要シナリオ | 一部完了 | 以下のコマンドは通過。[7シナリオ記録](scenario-validation-2026-09-23.md)にはPCとCSS幅360pxの操作を記載。実機タップ、一部の実動画再生、公開編集データでの通し確認は未実施。 |
| 3. 実API・OAuth・分析・データ更新 | 確認済み／未確認を区別 | [少量収集](collection-validation-2026-09-23.md)は2動画追加・収集エラー0・YouTube HTTPリクエスト3回。Geminiの動画入力は1動画で非公開の候補・5軸・サビ応答を確認。候補は人が聴いておらず未公開。Google OAuthでのYouTube保存、公開サイト更新、次回の実収集は未確認。漏出したYouTubeキーの交換まで次の実収集を保留。 |
| 4. 公開データ・編集ファイル・保存互換・旧URL | コードと隔離環境で確認 | snapshot `407785d2fd56bb4325c0` は367動画・93歌い手で整合。編集注釈0件、参加者2動画、編集特集0件を検証。旧URL・ID移行・破損保存・保存済み欠損動画は[統合記録](validation-2026-09-23.md)とテストで確認。実公開版の切り戻しは未実施。 |
| 5. READMEと運用コマンド | 現行コードに合わせて更新 | [README](../README.md)に動的特集、分析値が未公開であること、候補レビュー、公開snapshot・復元の案内を記載。[collector手順](../collector/README.md)と[公開カタログ運用](catalog-operations.md)を参照。 |
| 6. 保存を破壊しない切り戻し | 手順作成済み、実デプロイは未確認 | [公開版の切り戻し](release-rollback.md)で端末内バックアップ、保存形式互換、snapshot復元、再確認を規定。公開サイトの実切り戻しはしていない。 |
| 7. レビュー・画像・引き継ぎ | 記録あり、PR単位は対象なし | 今回はローカルの小さなコミットで進めておりPRは未作成。[検証記録](validation-2026-09-23.md)、[シナリオ記録](scenario-validation-2026-09-23.md)、[画面画像](validation-screenshots/)、[TODO](implementation-plans/TODO.md)を次の実装者が参照できる。PRを作成する場合は該当差分の検証手順と画像を本文へ載せる。 |

## 今回のオフライン検証

2026-09-24 01:30 JST、現行コードで次のコマンドがすべて終了コード0となった。

- `npm test`: 126件通過。
- `collector/.venv/bin/python -m unittest discover -s collector/tests -q`: 56件通過。
- `npx tsc --noEmit`、`npm run build`: 型検査とビルド通過。共有ページ433件生成。
- `npm run catalog:snapshot`: 367動画・93歌い手の公開世代を検証。
- `npm run annotations:check`、`npm run participants:check`、`npm run editorial:check`: 編集ファイルの形式と参照を検証。
- `npm run catalog:report`: 公開注釈0件、解析履歴不明367件を確認。実APIでの非公開試行を公開カバレッジに加算しない。

実ブラウザーの証跡は各記録に分散している。CSS幅360pxのクリックは実機タップの代用にならず、オフラインテストはYouTube埋め込み・OAuthの実地成功を意味しない。
