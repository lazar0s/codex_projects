import { containsGreek, stripDiacritics } from '../greekText';
import { stripLrcTimestamps } from './toChordPro';
import type { LyricsCandidate } from './types';

interface LrclibTrack {
  id: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

async function queryLrclibEndpoint(
  query: string,
  signal?: AbortSignal,
): Promise<LrclibTrack[]> {
  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    throw new Error(`LRCLIB returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as LrclibTrack[]) : [];
}

export async function searchLrclib(
  rawQuery: string,
  signal?: AbortSignal,
): Promise<LyricsCandidate[]> {
  const q = rawQuery.trim();
  if (!q) return [];

  let tracks = await queryLrclibEndpoint(q, signal);

  // If accented Greek returned 0 hits, retry once without diacritics/tonos
  if (tracks.length === 0 && containsGreek(q)) {
    const stripped = stripDiacritics(q);
    if (stripped !== q) {
      tracks = await queryLrclibEndpoint(stripped, signal);
    }
  }

  const results: LyricsCandidate[] = [];
  for (const t of tracks) {
    if (t.instrumental) continue;
    const synced = t.syncedLyrics?.trim() || undefined;
    const plain =
      t.plainLyrics?.trim() || (synced ? stripLrcTimestamps(synced).trim() : '');
    if (!plain) continue;

    const title = (t.trackName || t.name || 'Untitled').trim();
    const artist = (t.artistName || '').trim();
    const album = t.albumName?.trim() || undefined;
    const durationSec =
      typeof t.duration === 'number' && t.duration > 0
        ? Math.round(t.duration)
        : undefined;

    results.push({
      id: `lrclib:${t.id}`,
      source: 'lrclib',
      title,
      artist,
      album,
      subtitle: [artist, album].filter(Boolean).join(' · '),
      durationSec,
      plainLyrics: plain,
      syncedLyrics: synced,
    });

    if (results.length >= 20) break;
  }

  return results;
}
