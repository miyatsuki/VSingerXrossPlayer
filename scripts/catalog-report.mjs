import { readFileSync } from 'node:fs';
import { moduleUrl } from '../tests/loadTypeScript.mjs';

const resolverUrl = moduleUrl(new URL('../src/utils/singerSimilarity.ts', import.meta.url));
const coverageUrl = moduleUrl(new URL('../src/utils/catalogCoverage.ts', import.meta.url), {
  './singerSimilarity': resolverUrl,
});
const { summarizeCatalog } = await import(coverageUrl);
const videos = JSON.parse(readFileSync(new URL('../public/data/videos.json', import.meta.url), 'utf8'));
const originals = JSON.parse(readFileSync(new URL('../public/original-songs.json', import.meta.url), 'utf8'));
const annotations = JSON.parse(readFileSync(new URL('../public/video-annotations.json', import.meta.url), 'utf8'));
const report = summarizeCatalog(videos, originals, annotations);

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
    `5軸解析: 成功 ${report.analysis.characteristicsSuccess} / 失敗 ${report.analysis.characteristicsError} / 未分析・履歴不明 ${report.analysis.notAnalyzed}（前回成功値を保持 ${report.analysis.retainedCharacteristics}）`,
    `サビ解析: 成功 ${report.analysis.chorusSuccess} / 失敗 ${report.analysis.chorusError}`,
    `歌唱注釈: 確認済み ${report.annotations.verifiedVideos}本 / 下書き ${report.annotations.draftVideos}本`,
    `タグ別の確認済み動画: ${report.annotations.tagCounts.map(item => `${item.id} ${item.count}`).join('、') || 'なし'}`,
    '収録の少ない歌い手（先頭20人）:',
    ...report.singerVideos.slice(0, 20).map(item => `  ${item.name}: ${item.videoCount}本`),
  ].join('\n') + '\n');
}
