import { afterEach, expect, it, vi } from 'vitest';
import { fetchSingleBatchItem, parseBatchSongLines } from '../batchFetcher';
import { searchLrclib } from '../lrclibProvider';
import { searchGreekLyrics } from '../greekProxyProvider';
vi.mock('../lrclibProvider', () => ({ searchLrclib: vi.fn() }));
vi.mock('../greekProxyProvider', () => ({
  searchGreekLyrics: vi.fn(),
  isSupportedGreekSongUrl: () => false,
}));
const row = parseBatchSongLines('Example')[0];
const lookup = (signal?: AbortSignal) =>
  fetchSingleBatchItem(
    row,
    { strategy: 'auto', defaultKey: 'G', existingLibraryTitlesNormalized: new Set() },
    () => {},
    signal,
  );
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it('only reports not found when the providers answered', async () => {
  vi.mocked(searchLrclib).mockResolvedValue([]);
  vi.mocked(searchGreekLyrics).mockResolvedValue({
    results: [],
    warnings: [],
    proxyAvailable: true,
  });
  expect((await lookup()).status).toBe('not-found');
  vi.mocked(searchLrclib).mockRejectedValue(new Error('down'));
  expect((await lookup()).status).toBe('error');
});
it('distinguishes cancellation from offline access without requests', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(lookup(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  vi.stubGlobal('navigator', { onLine: false });
  expect((await lookup()).errorMessage).toContain('Offline');
  expect(searchLrclib).not.toHaveBeenCalled();
});
