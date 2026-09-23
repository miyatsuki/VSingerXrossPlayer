# 歌唱タグ候補の確認と公開

AIの提案はそのまま公開しない。`public/video-annotations.json` に入るのは、対象動画の音声・映像を人が確認し、採用したタグ・紹介・時刻だけ。編集者が直接登録する場合も、公開状態の注釈には確認日時の`reviewedAt`と確認元の`sourceUrls`を必ず記録する。動画タイトルやコメントから声質を推測しない。

1. 公開カタログから動画IDを選ぶ。1回あたり最大5本とし、`collector/.env` のキーを設定してからリポジトリのルートで `collector/.venv/bin/python -m collector.annotation_candidates --video-id 実際の動画ID` を実行する。YouTube動画の音声・映像をGeminiに渡し、成功・失敗、入力URL、モデル、処理版、解析日時、提案をGit管理外の `data/annotation-candidates.json` に保存する。失敗しても最後の成功候補を保持し、1本でも失敗した実行は終了コード1を返す。API利用分は課金・クォータの対象になり得る。
2. 候補の各動画を実際に再生して聴く。歌唱ごとにタグが妥当か、紹介が作品の事実と印象を混同していないか、聴きどころの秒数が動画尺内か確認する。候補に含まれていても、不確かなタグ・文・時刻は削る。確認できなければ見送る。
3. Git管理外の `data/annotation-reviews.json` に、動画ごとの採用・見送りを記録する。採用の例は次の通り。`candidateAnalyzedAt` は候補の `analyzedAt` と完全に一致させる。`listenedUrl` は確認したYouTube動画のURL、`reviewedAt` は実際に確認した日時。`tagIds`、`summary`、`moments` は候補をそのまま転記せず、確認結果に合わせる。

```json
[
  {
    "videoId": "実際の11文字ID",
    "decision": "approved",
    "candidateAnalyzedAt": "候補に記録されたISO日時",
    "listenedUrl": "https://www.youtube.com/watch?v=実際の11文字ID",
    "reviewedAt": "実際に確認したISO日時",
    "tagIds": ["vocal-clear"],
    "summary": "実際に聴いて確認した短い紹介",
    "moments": [{ "startSeconds": 0, "endSeconds": 10, "label": "確認した区間" }]
  }
]
```

4. `npm run annotations:review -- --candidates data/annotation-candidates.json --reviews data/annotation-reviews.json` でプレビューする。見送りは `decision: "rejected"` とし、採用内容は不要。確認済みの既存注釈は自動上書きしない。
5. 内容を確認したうえで末尾に `--write yes` を付けると `public/video-annotations.json` に採用分だけを反映する。続けて `npm run annotations:check`、`npm test`、`npm run build` を実行し、ローカル画面でタグ表示・絞り込み・聴きどころを確認する。

AI候補の `observedAudio` はモデルの自己申告であり、聴いたことの証明ではない。公開前の実動画確認を省略しない。既存の確認済み値を変更するときは、古い注釈の再確認と明示的な編集を行う。候補ファイル、確認の下書き、個人情報は公開ディレクトリへ置かない。
