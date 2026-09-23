# VSingerXrossPlayer development notes

Follow [AGENTS.md](AGENTS.md) for repository layout, commands, and conventions. The browser app uses D3 and TypeScript; `src/main.ts` starts `src/d3/App.ts`.

## Data flow

The collector in `collector/` stores video metadata in local JSON by default and publishes `public/data/videos.json` and `singers.json`. The browser reads those files by default. Set `VITE_DATA_SOURCE=api` and `VITE_API_BASE_URL` to use the FastAPI `/video-pages` and `/singers` endpoints backed by DynamoDB.

`src/utils/singerSimilarity.ts` resolves original songs using an explicit API ID first, then the curated `public/original-songs.json` video mapping and title/artist aliases, then a normalized title/artist pair. It keeps an artist-unknown title provisional. `src/utils/browseGroups.ts` uses the same resolver for song columns. Preserve this priority and avoid grouping homonymous originals by title alone.

`src/d3/NavigationController.ts` manages cyclic arrow-key navigation. `src/d3/App.ts` builds song, artist, and singer columns and filters them. `src/d3/SingerDiscovery.ts` renders the singer/song/artist similarity views. `src/d3/ColumnPlaylist.ts` handles embedded playback and optional YouTube playlist saving.

`public/singer-metadata.json` contains curated singer aliases, units, and tags. `public/channels.json` is the collector's channel registry. Keep manually curated records when refreshing collected data.

## Checks

Run `npm test`, `npx tsc --noEmit`, and `npm run build` for browser changes. Run the offline backend and collector unittest commands in `AGENTS.md` when changing Python or shared data contracts. The collector's real YouTube/Gemini quality requires a separate, small integration run with configured keys.
