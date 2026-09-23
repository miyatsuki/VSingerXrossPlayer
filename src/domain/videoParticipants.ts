export interface VideoParticipant {
  name: string;
  status: 'confirmed' | 'unverified' | 'unit-expanded';
  sourceUrl?: string;
  reviewedAt?: string;
}

export interface VideoParticipantRecord {
  videoId: string;
  participants: VideoParticipant[];
}

export function parseVideoParticipants(value: unknown, videoIds: ReadonlySet<string>): VideoParticipantRecord[] {
  if (!Array.isArray(value)) throw new Error('参加者の編集ファイルは配列です');
  const seenVideos = new Set<string>();
  return value.map(raw => {
    if (!raw || typeof raw !== 'object') throw new Error('参加者の形式が不正です');
    const record = raw as Record<string, unknown>;
    if (typeof record.videoId !== 'string' || !videoIds.has(record.videoId)
      || seenVideos.has(record.videoId) || !Array.isArray(record.participants)) {
      throw new Error(`参加者の動画IDが不正です: ${String(record.videoId)}`);
    }
    seenVideos.add(record.videoId);
    const seenNames = new Set<string>();
    const participants = record.participants.map(rawParticipant => {
      if (!rawParticipant || typeof rawParticipant !== 'object') throw new Error('参加者の形式が不正です');
      const participant = rawParticipant as Record<string, unknown>;
      const name = typeof participant.name === 'string' ? participant.name.trim() : '';
      if (!name || name.length > 150 || seenNames.has(name)
        || !['confirmed', 'unverified', 'unit-expanded'].includes(String(participant.status))) {
        throw new Error(`参加者の名前または確認状態が不正です: ${record.videoId}`);
      }
      seenNames.add(name);
      let validSourceUrl = participant.sourceUrl === undefined;
      if (typeof participant.sourceUrl === 'string') {
        try { validSourceUrl = new URL(participant.sourceUrl).protocol === 'https:'; }
        catch { validSourceUrl = false; }
      }
      if (!validSourceUrl) {
        throw new Error(`参加者の出典URLが不正です: ${record.videoId}`);
      }
      if (participant.reviewedAt !== undefined && (typeof participant.reviewedAt !== 'string'
        || !Number.isFinite(Date.parse(participant.reviewedAt)))) {
        throw new Error(`参加者の確認日時が不正です: ${record.videoId}`);
      }
      if (participant.status === 'confirmed' && (!participant.sourceUrl || !participant.reviewedAt)) {
        throw new Error(`確認済み参加者には出典URLと確認日時が必要です: ${record.videoId}`);
      }
      return { ...participant, name, status: participant.status } as VideoParticipant;
    });
    return { videoId: record.videoId, participants };
  });
}
