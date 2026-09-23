export function validateMomentRange(startSeconds: number, endSeconds?: number, duration?: number): boolean {
  if (!Number.isFinite(startSeconds) || startSeconds < 0) throw new Error('開始秒を正しく入力してください');
  if (endSeconds !== undefined && (!Number.isFinite(endSeconds) || endSeconds <= startSeconds)) {
    throw new Error('終了秒は開始秒より後にしてください');
  }
  if (duration === undefined || !Number.isFinite(duration) || duration <= 0) return false;
  if (startSeconds >= duration || endSeconds !== undefined && endSeconds > duration) {
    throw new Error('指定した時刻が動画の長さを超えています');
  }
  return true;
}
