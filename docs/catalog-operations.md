# 公開カタログの確認と復元

画面は `public/data/manifest.json` が指す世代別の `snapshots/<snapshotId>.json` を読み込む。スナップショットには動画と歌い手が一緒に含まれる。収集時は新しいファイルを先に作り、最後にmanifestを切り替える。

収集後や公開前に、次のコマンドで選択中の世代と内容の整合を確認する。

```bash
npm run catalog:snapshot
npm run catalog:snapshot -- --list
npm run catalog:report
```

`catalog:snapshot` は世代ID、件数、内容から計算したハッシュを照合する。公開差分は `git diff -- public/data` と `npm run catalog:report -- --json` の前後結果で確認する。収集結果の意図しない削除・原曲ID変更・歌い手の増減を調べてから公開する。

問題がある世代を戻す場合は、`--list` に表示された以前のIDを指定する。コマンドは対象を検証してから `videos.json` と `singers.json` を戻し、最後にmanifestを切り替える。

```bash
npm run catalog:snapshot -- --restore <以前のsnapshotId>
npm run catalog:snapshot
npm test
npm run build
```

この操作はリポジトリ内の公開ファイルを変更するだけで、公開サイトへの反映には通常のレビュー・デプロイが必要。個人の端末内ライブラリには触れない。collectorの非公開ストアは別に残るため、古い公開世代を維持したい場合は次の収集・公開前にストアと差分を確認する。破損したスナップショットは復元候補として受け付けない。
