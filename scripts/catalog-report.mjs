import { readFileSync } from 'node:fs';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const coverageUrl = moduleUrl(new URL('../src/utils/catalogCoverage.ts', import.meta.url), {
  './singerSimilarity': resolverUrl,
});
const { summarizeCatalog } = await import(coverageUrl);
const videos = JSON.parse(readFileSync(new URL('../public/data/videos.json', import.meta.url), 'utf8'));
const originals = JSON.parse(readFileSync(new URL('../public/original-songs.json', import.meta.url), 'utf8'));
const report = summarizeCatalog(videos, originals);

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  process.stdout.write([
    `動画: ${report.videos}本`,
    `原曲グループ: ${report.originalGroups}曲（複数の独立動画: ${report.multiCoverOriginals}曲）`,
    `暫定照合: ${report.provisionalOriginals}本 / 未解決: ${report.unresolvedVideos}本`,
    `歌い手: ${report.singerCount}人（3動画未満: ${report.singersUnderThreeVideos}人）`,
    `同一動画の共演だけでつながる歌い手ペア: ${report.collaborationOnlyPairs}組`,
    ...Object.entries(report.metadata).map(([name, count]) => `${name}: ${count}/${report.videos}`),
    '収録の少ない歌い手（先頭20人）:',
    ...report.singerVideos.slice(0, 20).map(item => `  ${item.name}: ${item.videoCount}本`),
  ].join('\n') + '\n');
}
