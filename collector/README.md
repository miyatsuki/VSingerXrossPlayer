# VSingerXrossPlayer Collector

YouTubeの動画情報を収集し、Gemini 3.8 FlashのGoogle Search groundingで原曲を特定します。テキストのみの分類・コメント解析にはGPT-6 Lunaを使います。収集結果はローカルJSONへ保存します。

## セットアップ

Python 3.11以上とuvを使用します。

```bash
cd collector
uv sync
cp .env.example .env
```

`.env` にYouTube／Gemini／OpenAIのAPIキーを設定してください。キーはコミットしないでください。

```dotenv
YOUTUBE_API_KEY=your_youtube_api_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.8-flash
OPENAI_API_KEY=your_openai_api_key
OPENAI_TEXT_MODEL=gpt-6-luna
LOCAL_STORE_PATH=../data/collector-store.json
PUBLIC_DATA_DIR=../public/data
ORIGINAL_SONGS_PATH=../public/original-songs.json
CHANNELS_PATH=../public/channels.json
```

`ORIGINAL_SONGS_PATH` は確認済み原曲の対応表です。未登録の初期値は `[]` です。存在しないファイルや矛盾した対応表はエラーになります。

ローカルJSONでは、再処理用のgrounding根拠を `LOCAL_STORE_PATH` に保存し、Git管理しません。
画面用に必要な項目を `PUBLIC_DATA_DIR/snapshots/<snapshotId>.json` にまとめて自動出力します。動画と歌い手を同じ世代のファイルに入れ、最後に `manifest.json` の参照先を切り替えます。フロントエンドはmanifestからこのファイルを読みます。`videos.json` と `singers.json` もオフラインレポート用に出力します。
動画の統計値とチャンネル名も画面用データに含めます。公開スナップショットは歌手別索引またはチャンネル情報の更新が完了した時点で書き換え、処理途中の非公開ストアは別途保存します。公開書き込みが途中で失敗した場合、manifestは旧世代を指したままです。旧世代のスナップショットは残すため、復元時は選択先IDと件数・生成日時を既存スナップショットに合わせてmanifestへ戻します。
整合確認・復元には [公開カタログの確認と復元](../docs/catalog-operations.md) のコマンドを使います。
新規収録動画には初回収録日時 `first_seen_at` をUTCで記録し、再取得しても保持します。既存動画で初回日時が不明な場合は推測して補いません。YouTube動画情報を取得した日時は`metadata_updated_at`に別途記録し、再取得時に更新します。既存の公開動画へ日時を推測で補いません。動画の長さ `duration` が取得できた場合は公開スナップショットにも含めます。

`CHANNELS_PATH` は収集対象のチャンネルIDとYouTube上のチャンネル名だけを保存します。
歌手名は登録せず、動画タイトル・説明・チャンネル名とGeminiのgrounding結果から動画ごとに
判定します。

## チャンネル登録と収集

収集対象は2段階で扱います。最初にチャンネルを一度だけ登録します。チャンネルURL、動画URL、
ハンドル、チャンネルIDを指定でき、動画URLからは所属チャンネルを解決します。チャンネル名は
YouTube APIから取得しますが、歌手名とは別の情報として保存します。

```bash
uv run vsxp-register-channel \
  --channel-url 'https://www.youtube.com/watch?v=VIDEO_ID'
```

登録内容は `CHANNELS_PATH`（既定は `public/channels.json`）に保存されます。共同チャンネルでも
メンバー名を事前登録する必要はありません。

次に、引数なしの `vsxp-collect` で登録済みの全チャンネルを巡回します。保存済み動画は候補数に
含めず、未確認動画だけを取得・分類・登録します。コラボ歌手が見つかった場合は、Geminiの
Google Search groundingで本人の公式YouTubeチャンネルを確認し、YouTube APIでも解決できた
チャンネルだけを `channels.json` へ自動追加します。追加されたチャンネルは次回の収集対象です。

```bash
uv run vsxp-collect --max-videos 100 --max-song-videos 30 --metadata-only
```

特定のチャンネルだけを臨時に収集する場合は、従来どおり `--channel-url` を指定できます。

```bash
uv run vsxp-collect --channel-url 'https://www.youtube.com/@handle' --max-videos 100 --max-song-videos 30
```

配信やShortsが多く、新着一覧だけでは通常尺の歌動画を拾いにくいチャンネルでは、
チャンネル内検索の候補を追加します。検索結果も通常と同じ分類・grounding検証を通ります。

```bash
uv run vsxp-collect \
  --channel-id UC_channel_a \
  --max-videos 30 \
  --song-search-results 50 \
  --max-song-videos 20 \
  --metadata-only
```

指定した動画だけを少量収集する場合は `--video-url` を使います。動画URLを
`--channel-url` に渡すと、その動画が属するチャンネル全体が対象になるため注意してください。

```bash
uv run vsxp-collect \
  --video-url 'https://www.youtube.com/watch?v=VIDEO_ID' \
  --metadata-only
```

複数の確認済み動画を収集するときは、候補ファイルを使えます。JSON配列の各行に
`videoUrl` と選定理由 `reason` を記入します。YouTubeの正規のHTTPS動画URLだけを
受け付けます。候補ファイルの理由は収集の判断用で、公開データには転記しません。

```json
[
  { "videoUrl": "https://www.youtube.com/watch?v=VIDEO_ID", "reason": "同じ原曲の別歌唱として確認" }
]
```

実行前にAPIキー不要・外部通信なしで、重複、既収録動画、実行対象、最低限の
`videos.list` 呼び出し数を確認できます。既収録動画は通常スキップし、`--overwrite`
を指定した場合だけ再取得します。

```bash
uv run vsxp-collect --candidate-file candidates.json --dry-run --json
uv run vsxp-collect --candidate-file candidates.json --metadata-only \
  --max-youtube-requests 20 --youtube-retries 1
```

`--max-youtube-requests` は再試行を含むYouTube Data APIへのHTTPリクエスト数の
実行時上限で、到達後は追加リクエストを送らず失敗として終了します。0は無制限です。
`--youtube-retries` は一時的な通信エラー・429・5xxへの再試行回数です。
実行終了時にYouTubeリクエストの実数を表示します。この上限にはGemini/OpenAIの
リクエストや各APIの料金・クォータ単位は含まれません。`--dry-run` でもチャンネルの
動画件数とAI/API費用は外部通信せずに確定できないため表示しません。

`--metadata-only` は類似度計算に必要な原曲・歌手・grounding根拠だけを収集し、
コメント分析、AI特徴量、サビ解析を省略します。

- `--channel-url` は繰り返し指定できます。チャンネルURL・動画URL・ハンドル・チャンネルIDに対応します。動画URLを指定した場合も収集対象はそのチャンネルです。
- `--channel-id` は互換用の別名です。収集対象を省略すると登録済みの全チャンネルを使います。
- `--max-videos` は保存済み動画を除いてチャンネルから取得する未処理動画IDの上限、`--max-song-videos` は原曲特定と保存に成功した歌動画数の上限です。どちらもチャンネルごとで、0は無制限です。保存済み動画は `--max-videos` の件数に含めず、必要数の未処理動画が見つかるまで過去の投稿へページングします。チャンネルの全投稿を調べ終えた場合や、未確定の動画がある場合は上限数まで集まらないことがあります。
- `--song-search-results` は「歌ってみた」「Cover」「MV」などでチャンネル内検索する候補数です。YouTube Data APIのsearch.listはクォータ消費が大きいため、必要なチャンネルだけで使用してください。
- 通常は保存済みの動画をスキップします。`--overwrite` でYouTube情報を再取得・再解析できます。メタデータ更新で既存の原曲情報を消しません。
- 同じCLIを `uv run python -m collector` または `uv run python -m collector.run_once` でも実行できます。

YouTube情報取得、動画分類、原曲特定、コメント・動画特徴・サビの解析が動作します。歌動画の対象時間は60秒〜20分です。歌枠全体からのセットリスト抽出は未対応です。動画ごとの処理間に1秒待ちます。

動画分類、検索結果のJSON整理、コメントの特徴語抽出は `gpt-6-luna` を使います。原曲特定とコラボ相手の公式チャンネル調査のGoogle検索、動画の5軸特徴量とサビ解析は `gemini-3.8-flash` を使います。`--metadata-only` では5軸・コメント・サビ解析を省略します。動画解析のAPI失敗・不正値は未分析として扱い、50点などの代替点数を公開しません。再解析に失敗したときは公開索引にある前回の有効な解析値を保持します。
解析を試みた動画には `analysis_provenance` を公開し、動画・音声入力、モデル、処理版、実行日時、5軸とサビそれぞれの成功／失敗、最後の成功日時を区別します。項目がない既存動画は未分析または解析履歴不明です。コメント取得・特徴語抽出が失敗しても、動画そのものの5軸・サビ解析を続けます。5軸とコメント特徴語は主観的な補助情報で、歌唱能力の測定値ではありません。

## 原曲特定とWeb grounding

原曲特定は2段階で行います。Gemini 3.8 Flashの `google_search` で動画タイトル・説明欄・歌手／チャンネル名・動画IDから調査し、GPT-6 Lunaが引用付きの検索結果だけをJSONに整理します。原曲名・原曲アーティストと歌唱者を区別し、参照元との対応を検証します。

検索の実行自体はモデルが判断します。検索クエリ・引用付きWebソースがAPIから返らない場合は、推測で確定せず未確定として保存します。同名異曲・メドレー・複数候補が未解決の場合も同様です。groundingがあっても内容の正しさを保証するものではなく、少量収集後に根拠を確認してください。

根拠は非公開の `LOCAL_STORE_PATH` に保存します。検索クエリ、ソースURLとタイトル、APIのgrounding metadata、検索調査文、選択した根拠、判定理由、両モデル名、特定成功時の日時を含みます。API例外時は例外の種類を保存します。

[Structured OutputとGoogle検索の併用仕様](https://ai.google.dev/gemini-api/docs/generate-content/structured-output)はありますが、このコレクターで必要な引用情報が実API試行で返らなかったため、検索とJSON整理を分けています。検索クエリと引用元が返らない結果は未確定にします。モデルは `GEMINI_MODEL` と `OPENAI_TEXT_MODEL` で変更できます。

## 原曲ID

- 確認済み対応表の動画ID・曲名＋アーティスト別名に一致すれば、対応表の原曲IDと正式名を使います。
- それ以外は検索で特定された正式名と全原曲アーティストを正規化し、`title-artist:v1:<SHA-256>` を生成します。これはメタデータ由来のIDで、外部の公式楽曲IDではありません。表記が変わると別IDになるため、後から対応表で統合してください。
- 動画本体と歌手別索引の両方に `original_song_id` を保存します。原曲が未確定の新規動画は歌手別索引に追加しません。原曲を再特定できなかった場合は既存の索引を保持します。索引書き込み途中の失敗はerrorとして再試行対象にします。
- `grounding_status` は `pending`（保存途中）、`identified`（完了）、`unresolved`（未確定）、`error`（失敗）です。

## 再試行・既存データの原曲ID付与

YouTubeの再取得をせず、保存済みの動画を処理します。

```bash
uv run vsxp-enrich --channel-id UC_channel_a --max-videos 30 --metadata-only
```

未確定・失敗・保存途中・未解析の動画と、原曲IDのない既存歌動画が対象です。未確定・失敗が残った実行は終了コード1を返します。成功分は保存されます。すべて再解析したい場合は `--overwrite` を追加します。コマンドを省略して `uv run python -m collector.enrich_batch` としても使えます。

対応表を更新した後は、該当チャンネルの再解析で新しい原曲IDを保存します。既存データの一括更新は自動では実行しません。

## 画面用データ

収集完了後に世代別スナップショット、`public/data/videos.json` と `public/data/singers.json` を更新し、最後に `public/data/manifest.json` を切り替えます。フロントエンドはmanifestの選択先だけを読み込みます。

動画の展開前の歌手名は `source_singer_names` として公開します。共演の出典付き確認記録は `public/video-participants.json` に置き、収集時は確認状態・出典・確認日を検証して同じスナップショットの `participants` に反映します。編集ファイル自体は収集で変更しません。確認済み記録がない動画は、名前が複数あっても確認済み共演にはしません。

## テスト

`collector/` から、外部APIに接続しないテストを実行します。

```bash
uv run python -m unittest discover -s tests -v
```

実APIでの検索品質の確認には、APIキーと収集対象チャンネルを用意した少量の実行が別途必要です。
