# 00 共通データ・状態・URL設計

状態: 受け入れ条件を確認済み。依存: なし。

## 現状と目的

`src/d3/App.ts`が読み込み、歌手名の展開、カテゴリ生成、絞り込み、選択、詳細表示を管理している。`Song`は実質YouTube動画で、原曲そのものとは異なる。歌手IDは現在名前を使う。お気に入りやURLが追加される前に、動画・原曲・歌手の参照と選択／再生の状態を分離する。

## 共通契約

- `videoId`: 既存のYouTube動画ID。コラボでも1動画として扱う。
- `originalKey`: `OriginalSongResolver.resolve()`のkeyを再利用。照合不能は`video:<videoId>`。原曲ID → 確認済み対応表 → 曲名＋原曲アーティスト → 暫定曲名の既存優先順位を維持する。表示名や短縮したアーティスト名から別のIDを作らない。
- `singerId`: 新設する公開の編集用台帳`public/singer-profiles.json`に固定IDと正規名・別名を持たせる。自動収集で未登録の歌手には正規名から決定的な暫定参照を作り、後の台帳登録で旧参照を固定IDへ解決できるようにする。チャンネルIDを歌手IDと同一視しない。既存の類似計算には名前を渡すアダプターを残す。
- `originalKey`が確認済みIDへの移行で変化する場合、旧参照の明示的な移行表と代表`videoId`から解決する。名前の似た曲を推測で移行しない。
- `sourceSingerNames`と`resolvedSingerIds`を区別する。ユニット展開による参加者候補と、個別動画で確認された共演を区別できるようにする。
- 時刻は秒、有限の非負数。日付はISO 8601。欠損と0を区別する。共有時刻は整数秒に丸める。

新規型の最小案:

```ts
type EntityRef =
  | { kind: 'video'; videoId: string }
  | { kind: 'original'; originalKey: string; anchorVideoId?: string }
  | { kind: 'singer'; singerId: string };

interface QueueEntry {
  entryId: string;
  videoId: string;
  startSeconds?: number;
  endSeconds?: number;
}

interface PlaybackRequest {
  entries: QueueEntry[];
  startEntryId: string;
  intent: 'replace' | 'append' | 'play-next';
}

interface SingerProfile {
  id: string;
  name: string;
  legacyRefs: string[];
  officialChannelIds: string[];
  description?: string;
  featuredVideoIds?: string[];
  sourceUrls?: string[];
}
```

これらはUIやJSONの全仕様を列挙したものではない。実装時に検証関数、optional項目、schemaVersionを含む実型を確定し、後続計画で再定義しない。

## collectorと画面の追加フィールド契約

公開スナップショットは既存のsnake_caseを維持し、UIへの変換だけをcatalog境界で行う。以下は追加案であり、00で型・04で出力を揃える。既存配列形式を突然別形式に変更せず、manifestは別ファイルで追加する。

| 公開フィールド案 | UI上の名前 | 用途・欠損時 |
|---|---|---|
| `duration` | `durationSeconds` | 秒。現在ApiVideoに定義はあるが公開出力にはない。欠損時は不明 |
| `first_seen_at` | `firstSeenAt` | このcollectorに最初に収録した日時。既存動画の値を投稿日から捏造しない |
| `metadata_updated_at` | `metadataUpdatedAt` | 統計・メタデータの取得日時。欠損時は更新日不明 |
| `source_singer_names` | `sourceSingerNames` | ユニット展開前のクレジット。現在の公開singersだけでは復元できないのでcollectorの確かな記録から出す |
| `participants` | `participants` | `{ name, status, source_url? }[]`。statusは`confirmed`または`unit-expanded`。裏付けがないものはconfirmedにしない |

既存の`singers`は互換用に残す。participantsがない既存動画は共演根拠の確認状態を不明とし、一覧の所属歌手表示を妨げない。source_urlは公開の根拠リンクだけで、privateなgrounding全文は出さない。AI分析の結果・由来は09で別のバージョン付き契約を定義する。

最初の収録日時が不明な既存動画は「今週追加」の対象に自動混入させない。全体manifestのgenerated_atは収録日時の代替ではない。動画公開日は既存published_atをそのまま保持する。

## 状態の所有者

| 状態 | 所有モジュール案 | 保存 |
|---|---|---|
| 動画・原曲・歌手索引 | `src/domain/catalog.ts` | 公開JSONから構築 |
| 検索・絞り込み、画面上の選択、URL | `src/state/browseState.ts`、`src/d3/NavigationController.ts`、`src/state/browseRoute.ts` | URL＋実行中の選択 |
| 再生中動画、キュー、時刻 | `src/player/PlaybackQueue.ts`、`src/d3/ColumnPlaylist.ts` | 実行中。選曲集としての保存は05 |
| お気に入り、履歴、メモ | `src/storage/libraryStore.ts` | 05の端末保存 |
| 編集プロフィール、タグ、特集 | `public/*`の編集ファイル | collectorで上書きしない |

`App.ts`は接続を担当し、新機能の処理をすべて追加しない。状態変更の通知方法は小さな購読APIで十分。フレームワーク移行や汎用イベント基盤を目的にしない。表示の移動だけで動画を再生／停止しない。

## URLと復元

静的ホスティングでも直リンク可能なhash形式を初期採用する。例: `/#/video/<videoId>?t=83`、`/#/song?key=<encodedKey>&video=<anchorVideoId>`、`/#/singer/<singerId>`、`/#/feature/<featureId>`、`/#/library`、`/#/browse?q=...&group=songs`。パスとクエリの組み立て・解析は1モジュールに集約する。

検索文字入力はreplace、明示的な画面遷移はpush。戻る／進むで画面と選択を復元する。文字入力中のフォーカスを奪わない。URL表示だけでは自動再生せずcue状態にする。未知のID、無効時刻、古い参照は空画面にせず理由と検索への入口を表示する。

## 実装手順

1. 現在のテストと公開データを確認し、現状の原曲キー・歌手展開結果を小さなfixtureで固定する。
2. `App.ts`のデータ変換をcatalog生成へ段階的に抽出。`ApiVideo`とUI用型の境界で`originalKey`、duration、参加者参照を保持する。
3. 台帳のバリデーションと参照解決を実装。既存名参照・別名・ユニットとの衝突を検出する。情報不明なら空値にし、公式リンクを推測で埋めない。
4. URLルーターとbrowse状態を実装。現在のトップ画面を既定として動作させ、後続画面用の型を用意する。
5. 既存UIをcatalogと状態へ接続し、表示・絞り込み・類似結果が変わらないことを確認する。

## 受け入れ条件・検証

- [x] 原曲IDがある同名異曲は別、別名対応は同一、原作者不明は暫定として保持される。共通原曲fixtureとフロント・collector双方のテストで確認。
- [x] 複数参加者がいても動画数が重複しない。歌手名の変更後も旧参照が解決できる。ID移行テストと改名・削除fixtureの画面で確認。
- [x] 選択中動画と再生中動画を別々に保持できる。選択はNavigationController、再生はキューとadapterが所有し、再生中の検索・画面移動をブラウザーで確認。
- [x] URLの直読み・戻る・進む・日本語・不正値・欠損IDのテストがある。動画・原曲・歌い手の直リンクと歌い手ページの再読み込みも実ブラウザーで確認。
- [x] 新しい編集JSONが空でも既存カタログを閲覧できる。データ形式の破損は明示する。隔離fixtureで確認。
- [x] `npm test`、`npx tsc --noEmit`、`npm run build`を通す。Node 127件を確認。

公開JSONの変更を伴う場合はcollector側の出力とfixtureも揃える。既存の非公開ストアや本番データの一括書き換えをこの基盤変更に混ぜない。

## 2026-09-23時点の実装状況

`public/singer-profiles.json`に現収録91名の固定IDを作成。`src/domain/catalog.ts`で歌手参照・原曲キー・動画索引、`src/state/browseRoute.ts`で閲覧URLの解析と生成を開始。既存XMBの検索・表示切り替え・動画選択のURL復元と直リンクを追加。IDとルートのオフラインテスト、ローカルブラウザーでの検索再読み込み・歌手直リンク確認済み。

当時の残りは`App.ts`からのカテゴリ生成抽出、閲覧状態モデル、原曲ID移行表、collectorの追加フィールド、時刻つき再生接続だった。これらは後続の実装・検証記録を参照する。

公開ビルドのローカルコピーで、IRIS OUTの動画選択をブラウザーの戻る／進むで復元できること、欠損動画IDは理由を表示すること、旧`#/song?key=`形式から対象曲へ移動できることを確認した。歌い手台帳または原曲公式動画の編集JSONを空配列にしてもカタログを閲覧できた。編集特集JSONの破損時は警告を表示して閲覧を続け、必須の歌い手台帳JSONの破損時はファイル名と再読み込み操作を含むエラー画面を表示する。編集JSONの実データは変更していない。

歌い手プロフィールの改名後は固定IDのまま正規名を画面に表示し、旧名からの参照も解決する。原曲IDを変更する場合は`public/original-songs.json`の対象原曲に`legacyKeys`として旧`originalKey`を明記する。重複や現役IDとの競合は読み込み時に拒否し、保存済み原曲お気に入りは新キーへ移す。旧原曲リンクに代表`videoId`がある場合も、新しい所属先を解決できる。現時点の公開データにID移行対象はなく、改名fixture・同名異曲・削除動画を含むオフラインテストで確認した。画面全体の実ブラウザー確認は引き続き必要。

原曲の共有リンクを直接開いたとき、該当曲の選択に加えて聴き比べ画面を開くようにした。ローカルブラウザーでIRIS OUTの動画・原曲・歌い手を保存し、比較画面から歌い手ページ、ライブラリから原曲、原曲直リンクから比較画面へ復帰できることを確認した。直リンク再読み込み後も原曲と動画のお気に入り状態が保たれた。試験用の3種類の保存は解除し、既存の別の原曲お気に入りが残っていることを確認した。

公開ビルドを複製した一時fixtureで、花譜の固定IDを維持したまま表示名を「花譜（改名検証）」へ変更し、保存済みのIRIS OUTの動画1本を公開snapshotから除いた。元の保存を保持して再読み込みしたところ、ライブラリに削除動画のIDとYouTubeリンク、原曲IRIS OUTと残る4本のカバー、改名後の歌い手名が表示された。原曲から比較一覧、歌い手から47作品のページ、固定ID直リンクへ復帰できた。推薦マップだけ旧名が残る不一致を発見し、類似索引へ渡す歌い手名と確認済み共演者名を台帳の現行名へ統一した。再ビルドした同fixtureでマップの基準・点・理由が新名になり、原本の参加者名と保存IDは変更されないことをテストでも確認した。本番の公開データは変更していない。

2026-09-24に`metadata_updated_at`を追加した。collectorがYouTube動画情報を取得した日時をUTCで保持し、再取得時は更新する。初回収録日時`first_seen_at`は維持する。新しい公開snapshotへ出力し、画面の動画詳細にはブラウザーのローカル日時で「動画情報の取得」として表示する。既存snapshotには値を推測で追加しない。collectorの出力・再取得テスト、Nodeの公開データ検証、型・ビルド、[スマホ幅の画面](../validation-screenshots/2026-09-24-mobile-metadata-updated-at.png)で確認した。

同日、検索・アーティスト・未聴・確認済みリスニングタグの組み合わせによるカテゴリ絞り込みを`src/state/browseState.ts`へ抽出した。`App.ts`はURL・入力と保存履歴を渡し、結果の画面反映を担当する。日本語検索と複数条件、入力元カテゴリを変更しないことをオフラインテストで確認し、Node全126件・型・ビルドが通った。URL復元と画面選択の所有は引き続き`App.ts`にあるため、状態分離の完了とはしない。

閲覧の表示単位、検索、所属・原曲アーティスト、未聴、歌唱タグを`BrowseState`へまとめた。URLからの復元時に存在しないフィルターを除き、比較など別画面から歌い手を開く際は移動先を隠し得る検索・未聴・歌唱タグを解除する。実カタログのChromeで`IRIS OUT`検索の再読み込み復元を確認し、未聴オンの聴き比べから花譜ページを開くとURLの`unseen=1`と画面のチェックがともに解除され、48作品が表示された。Node全127件・型・ビルドを通過。

続けて、アプリ内の歌い手ページ遷移にも固定IDの`#/singer/<id>`を割り当てた。Chromeの実カタログでIRIS OUTの比較から花譜を開くと専用URLになり、再読み込み後も歌い手ページと48作品が表示された。内部遷移から閉じた場合はブラウザー履歴の元の検索に戻り、直リンクを再読み込みした後に閉じた場合は歌い手カテゴリの閲覧URLへ戻る。URL helperのテスト、Node全127件・型・ビルドを確認した。

さらに原曲・歌い手・原曲アーティストのカテゴリ生成を`src/domain/browseCategories.ts`へ抽出した。複数参加者を含む同名異曲fixtureで、原曲IDごとの分離、1動画を複数歌い手の一覧へ載せつつ各一覧で重複させないこと、元の動画データを変更しないことをテストした。実カタログをChromeで読み、曲340件、歌い手93件、原曲アーティスト242件を確認した。Node全128件・型・ビルドが通った。
