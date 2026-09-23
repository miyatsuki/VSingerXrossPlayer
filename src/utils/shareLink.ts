export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'manual';

export async function shareWithCopy(url: string, title: string,
  share: ((data: ShareData) => Promise<void>) | undefined,
  copy: (text: string) => Promise<void>): Promise<ShareResult> {
  if (share) {
    try {
      await share({ title, url });
      return 'shared';
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await copy(url);
    return 'copied';
  } catch {
    return 'manual';
  }
}
