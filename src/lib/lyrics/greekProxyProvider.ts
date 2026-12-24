import type { LyricsCandidate } from './types';

const DEFAULT_SAME_ORIGIN_BASE = '/api/lyrics';
const DEFAULT_STANDALONE_BASE = 'http://localhost:3001/api/lyrics';

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.endsWith('/api/lyrics') ? trimmed : `${trimmed}/api/lyrics`;
}

let cachedResolvedBase: string | null = null;

export async function resolveGreekProxyBaseUrl(
  customProxyUrl?: string,
): Promise<string | null> {
  const explicit = normalizeBaseUrl(customProxyUrl);
  const candidates = explicit
    ? [explicit]
    : cachedResolvedBase
      ? [cachedResolvedBase, DEFAULT_SAME_ORIGIN_BASE, DEFAULT_STANDALONE_BASE]
      : [DEFAULT_SAME_ORIGIN_BASE, DEFAULT_STANDALONE_BASE];

  const unique = [...new Set(candidates)];

  for (const base of unique) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${base}/health`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const data = (await res.json()) as { ok?: boolean };
      if (data?.ok) {
        cachedResolvedBase = base;
        return base;
      }
    } catch {
      // Try next candidate
    }
  }

  return null;
}

export interface GreekProxySearchResponse {
  results: LyricsCandidate[];
  warnings: string[];
  proxyAvailable: boolean;
}

export async function searchGreekLyrics(
  query: string,
  source: 'all' | 'stixoi.info' | 'greeklyrics.gr' = 'all',
  customProxyUrl?: string,
  signal?: AbortSignal,
): Promise<GreekProxySearchResponse> {
  const q = query.trim();
  if (!q) return { results: [], warnings: [], proxyAvailable: true };

  const base = await resolveGreekProxyBaseUrl(customProxyUrl);
  if (!base) {
    return {
      results: [],
      warnings: [
        'Local Greek lyrics proxy is offline. Run "npm run proxy" (or "npm run dev"), or use the browser links + Smart Paste tab.',
      ],
      proxyAvailable: false,
    };
  }

  const url = `${base}/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(source)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!res.ok) {
    throw new Error(`Greek proxy search failed (HTTP ${res.status})`);
  }

  const payload = (await res.json()) as {
    results?: LyricsCandidate[];
    warnings?: string[];
  };

  return {
    results: Array.isArray(payload.results) ? payload.results : [],
    warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
    proxyAvailable: true,
  };
}

export async function fetchGreekLyricsDetail(
  detailUrl: string,
  customProxyUrl?: string,
  signal?: AbortSignal,
): Promise<LyricsCandidate> {
  const base = await resolveGreekProxyBaseUrl(customProxyUrl);
  if (!base) {
    throw new Error(
      'Local Greek proxy is not running. Start it with "npm run proxy" or open the link in your browser and use Smart Paste.',
    );
  }

  const res = await fetch(`${base}/song?url=${encodeURIComponent(detailUrl)}`, {
    headers: { Accept: 'application/json' },
    signal,
  });

  const payload = (await res.json()) as {
    song?: LyricsCandidate;
    error?: string;
  };

  if (!res.ok || !payload.song) {
    throw new Error(payload.error || `Failed to load lyrics (HTTP ${res.status})`);
  }

  return payload.song;
}

export function isSupportedGreekSongUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'stixoi.info' ||
      host === 'www.stixoi.info' ||
      host === 'greeklyrics.gr' ||
      host === 'www.greeklyrics.gr'
    );
  } catch {
    return false;
  }
}

export function buildExternalGreekSearchUrls(query: string): {
  stixoiUrl: string;
  greekLyricsUrl: string;
} {
  const encoded = encodeURIComponent(query.trim());
  return {
    stixoiUrl: encoded
      ? `https://www.stixoi.info/search?q=${encoded}`
      : 'https://www.stixoi.info/',
    greekLyricsUrl: encoded
      ? `https://www.greeklyrics.gr/search?q=${encoded}`
      : 'https://www.greeklyrics.gr/',
  };
}
