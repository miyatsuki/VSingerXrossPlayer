# collector途中失敗から画面復旧までの確認（2026-09-24）

公開ビルドを隔離したローカルサーバーで配信し、collectorの`LocalJsonStore`から作った世代を同じブラウザーで読み直した。外部APIは使わず、実カタログ先頭の3動画を段階的に公開した。ブラウザーはmacOS上のCodexアプリ内ブラウザー、CSS幅360×800。ポインター操作であり実機タップの証拠ではない。

1. 2動画・2歌い手の初期世代`388b349044477b414c0f`を公開。動画「ロックンロールは鳴り止まないっ」とその原曲をお気に入りにして再読み込みした。ライブラリは歌唱1本・原曲1曲で、元の動画と原曲の聴き比べリンクを開けた。
2. 3本目「ミカヅキ」を追加し、`singers.json`の公開書き込みだけを`OSError`で失敗させた。非公開ストアには3本の索引が残り、manifestは初期世代のままだった。同じブラウザーで再読み込みすると画面は2動画を表示し、歌唱1本・原曲1曲の保存とYouTubeリンクを維持した。
3. 非公開ストアから`save()`を再実行すると新世代`24d5595db83f194748ce`へ切り替わった。`npm run catalog:snapshot -- --data-dir <隔離データ>`は「動画3本、歌い手3人」の整合を確認した。同じブラウザーで再読み込みすると3動画となり、保存件数、対象動画、原曲の聴き比べリンクは変わらなかった。横はみ出しは0。

画面証跡は[失敗前の保存](validation-screenshots/2026-09-24-mobile-collector-before-failure.png)、[失敗後の保存](validation-screenshots/2026-09-24-mobile-collector-after-failure.png)、[再試行後の保存](validation-screenshots/2026-09-24-mobile-collector-after-retry.png)。collectorのオフラインテスト49件も通過した。実APIで収集失敗を発生させる運用テストと実機タップは別途必要。
