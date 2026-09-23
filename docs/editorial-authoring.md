# 編集特集の作業手順

固定特集の公開データは `public/editorial-collections.json` に置く。現在は `[]` で、確認済みの選曲・評言はまだない。タイトルや動画メタデータだけから声質・アレンジ・気分を決めず、各動画の実際の音声と映像を確認してから記入する。

1. 対象動画を聴き、動画ID、紹介文、確認日時を記録する。聴きどころを指定する場合は開始秒と任意の終了秒を実動画上で確かめる。
2. 必要なら `public/singer-profiles.json` の歌い手ID、`public/original-songs.json` の原曲IDを調べる。曖昧な場合は `singerId` と `originalSongId` を省略する。
3. IDを変えずに編集し、公開する特集は `status` を `published` にして `publishedAt` を入れる。更新時は `updatedAt` を変える。公開済み特集の項目には、紹介文と `reviewedAt` が必須。
4. `npm run editorial:check`、`npm test`、`npm run build` を通し、ローカル画面で順番・紹介文・再生・聴きどころ・保存・共有を確認する。
5. 参照動画が公開データから消えたら、代替動画を実際に確認して差し替えるか項目を削る。画面側は欠損項目を除いて表示するが、公開前チェックでは欠損をエラーにする。

1件の形式は次の通り。値は構造を示す例であり、そのまま公開しない。

```json
{
  "schemaVersion": 1,
  "id": "stable-collection-id",
  "title": "特集名",
  "description": "選曲全体の説明",
  "theme": "テーマ",
  "status": "published",
  "publishedAt": "2026-09-23T00:00:00+09:00",
  "updatedAt": "2026-09-23T00:00:00+09:00",
  "items": [
    {
      "videoId": "実在する11文字の動画ID",
      "introduction": "聴いて確認した紹介文",
      "reviewedAt": "2026-09-23T00:00:00+09:00",
      "moment": {
        "startSeconds": 30,
        "endSeconds": 50,
        "label": "聴きどころ"
      }
    }
  ]
}
```

`moment` は省略できる。公開ファイルに `draft` を置いても画面には表示されないが、JSON自体は配信されるため、非公開の草稿や個人情報はこのファイルに入れない。編集特集には`#/editorial/<id>`のページ直リンクと、保存時の動画順を固定する曲順共有リンクがある。過去の特集ページを開けるよう、公開済みidと項目は更新時に削除せず残す。削除した動画はページ上で欠損表示になり、残りを再生できる。後で編集した紹介文は既に共有・保存した選曲集へ自動反映されない。
