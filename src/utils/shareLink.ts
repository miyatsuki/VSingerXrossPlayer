export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'manual';

export async function shareWithCopy(url: string, title: string,
  share: ((data: ShareData) => Promise<void>) | undefined,
  copy: (text: string) => Promise<void>,
  onSuccess?: (method: 'shared' | 'copied') => void,
  description?: string): Promise<ShareResult> {
  if (share) {
    try {
      await share(description ? { title, url, text: description } : { title, url });
      try { onSuccess?.('shared'); } catch { /* Sharing already succeeded. */ }
      return 'shared';
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await copy(description ? `${description}\n${url}` : url);
    try { onSuccess?.('copied'); } catch { /* Copying already succeeded. */ }
    return 'copied';
  } catch {
    return 'manual';
  }
}
