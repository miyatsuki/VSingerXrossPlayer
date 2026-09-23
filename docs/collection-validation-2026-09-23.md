# 少量の実収集記録（2026-09-23）

比較可能な歌唱を増やすため、[候補ファイル](collection-candidates-2026-09-23.json)に記録した別歌い手の「IRIS OUT」2動画を収集した。既存の3動画とは動画IDが異なり、同じ原曲IDへ統合された。

| 指標 | 収集前 | 収集後 | 差分 |
| --- | ---: | ---: | ---: |
| 公開動画 | 365 | 367 | +2 |
| 原曲グループ | 340 | 340 | 0 |
| 独立した複数動画のある原曲 | 23 | 23 | 0 |
| 「IRIS OUT」の独立動画 | 3 | 5 | +2 |
| 歌い手 | 91 | 93 | +2 |
| 3動画未満の歌い手 | 69 | 71 | +2 |
| durationがある公開動画 | 0 | 367 | +367 |
| 未確定動画 | 0 | 0 | 0 |

追加動画は[鴉紋ゆうくの歌唱](https://www.youtube.com/watch?v=zB8Sxi1BrG0)（147秒）と[苑楽アソビの歌唱](https://www.youtube.com/watch?v=XGwrZcJyqmY)（148秒）。収集実行では2件完了、未確定・失敗は0件。YouTube APIへのHTTPリクエストは**3回／設定上限5回**で、実行前の0回から+3回。これはリクエスト回数であり、クォータ単位や課金額ではない。OpenAI／Gemini APIの呼び出し数・トークン・費用はcollectorが記録していないため、正確な消費量は不明。

実行前に候補をdry-runで検証し、既収録・重複は0件だった。実行コマンドは`collector/`で `./.venv/bin/python -m collector.run_once --candidate-file ../docs/collection-candidates-2026-09-23.json --metadata-only --max-youtube-requests 5 --youtube-retries 1`。初回は実行環境のDNS制限でYouTubeへ到達できず、認証情報を含む通信例外がログに出た。例外メッセージを伏せる修正と回帰テストを追加してから、通信可能な環境で再実行した。初回のDNS失敗はYouTubeから応答がなく、実クォータ消費は確認できない。最終実行の収集エラーは0件。

公開世代は`b663baed9c294fa8878d`から`407785d2fd56bb4325c0`へ更新した。差分検査で追加動画ID2件、削除0件を確認。既存365動画にはdurationと`source_singer_names`が補完され、公開JSONにgroundingやAPIキーなどのprivateフィールドがないことを確認した。途中生成された2世代も復元可能なスナップショットとして残す。

カタログ値は`npm run catalog:report -- --json`、公開世代の整合は`npm run catalog:snapshot`で確認した。YouTubeクォータ単位は[公式のクォータ資料](https://developers.google.com/youtube/v3/determine_quota_cost)を参照し、現在の単価をこの記録に固定しない。
