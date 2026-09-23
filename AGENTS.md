# Repository Guidelines

VSingerXrossPlayer has a Vite + D3 + TypeScript browser app in `src/`, a FastAPI read API in `backend/`, and an independent Python collector in `collector/`. Keep changes focused and incremental.

## Structure

- `src/main.ts` starts the D3 app. `src/d3/` owns UI and keyboard navigation; `src/utils/` owns data grouping, original-song resolution, similarity, and playlist helpers.
- `public/data/` contains the collector's public snapshots. `public/original-songs.json`, `public/singer-metadata.json`, and `public/channels.json` are curated input data.
- `backend/` reads DynamoDB for API mode. `collector/` writes either local JSON (default) or DynamoDB. Private collector state belongs in the ignored `data/collector-store.json`.
- `tests/`, `backend/tests/`, and `collector/tests/` contain offline tests.

## Commands

- Node.js 20.19+: `npm install`, `npm run dev`, `npm test`, `npm run build`, and `npx tsc --noEmit`.
- Python 3.11+ and uv: `uv sync --project backend --extra dev` and `uv sync --project collector --extra dev`.
- Backend tests: `uv run --project backend --extra dev python -m unittest discover -s backend/tests -v`.
- Collector tests: `uv run --project collector --extra dev python -m unittest discover -s collector/tests -v`. The offline suite does not require API keys.
- Collection setup and commands: see `collector/README.md`.

## Conventions

- Use TypeScript and D3 for UI; match the surrounding 2-space indentation, semicolons, and single quotes. Keep DOM components focused and data transforms testable.
- Keep Python backend and collector storage contracts in sync with `src/api/client.ts`. When changing an original-song ID or curated mapping, preserve identity precedence and test homonymous songs.
- Prefer behavior-preserving simplification. Avoid reformatting unrelated files or removing curated data based on name similarity alone.
- Keep secrets in ignored `.env` or `.env.local` files. Document new variables in the relevant `.env.example` and README.
- Use conventional commit prefixes where practical. UI PRs should include verification steps and screenshots or GIFs.
