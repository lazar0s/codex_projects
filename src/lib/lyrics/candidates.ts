import { formatDuration } from "../chordpro/format";
import type { LyricsCandidate } from "./types";

const SOURCE_SHORT_LABELS: Record<LyricsCandidate["source"], string> = {
  "stixoi.info": "stixoi.info",
  "greeklyrics.gr": "greeklyrics.gr",
  lrclib: "LRCLIB",
  paste: "Paste",
};

const SKIP_SNIPPET_LINE_RE =
  /^(?:\{[^}]+\}|\[[^\]]+\]|(?:στίχοι|στιχοι|μουσική|μουσικη|ερμηνεία|ερμηνεια|πρώτη εκτέλεση|πρωτη εκτελεση|έτος|ετος|lyrics?|music|artist|title|album)\s*:)/i;

/**
 * Removes duplicate candidate entries by ID while preserving their ranked order.
 */
export function dedupeLyricsCandidates(
  candidates: LyricsCandidate[],
): LyricsCandidate[] {
  const seen = new Set<string>();
  const unique: LyricsCandidate[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    unique.push(candidate);
  }
  return unique;
}

/**
 * Extracts a short opening lyric preview and non-empty lyric line count so
 * multiple candidates with identical titles/artists can be distinguished.
 */
export function extractCandidateSnippet(
  plainLyrics?: string,
  maxLength = 64,
): { firstLine: string; lineCount: number } | null {
  if (!plainLyrics || !plainLyrics.trim()) return null;

  const nonEmptyLines = plainLyrics
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (nonEmptyLines.length === 0) return null;

  const lyricLines = nonEmptyLines.filter(
    (line) => !SKIP_SNIPPET_LINE_RE.test(line),
  );
  const rawFirst = (lyricLines[0] ?? nonEmptyLines[0])
    .replace(/\[[^\]]+\]/g, "")
    .trim();
  if (!rawFirst) return null;

  const firstLine =
    rawFirst.length > maxLength
      ? `${rawFirst.slice(0, maxLength - 1).trimEnd()}…`
      : rawFirst;

  return {
    firstLine,
    lineCount: lyricLines.length || nonEmptyLines.length,
  };
}

/**
 * Builds a rich, disambiguated single-line label for candidate dropdowns.
 */
export function formatCandidateOptionLabel(
  candidate: LyricsCandidate,
  index: number,
): string {
  const source = SOURCE_SHORT_LABELS[candidate.source] ?? candidate.source;
  const detail =
    candidate.subtitle ||
    [candidate.artist, candidate.album].filter(Boolean).join(" · ");

  const metaParts: string[] = [];
  if (candidate.durationSec && candidate.durationSec > 0) {
    metaParts.push(formatDuration(candidate.durationSec));
  }
  if (candidate.syncedLyrics) {
    metaParts.push("LRC");
  }
  const snippet = extractCandidateSnippet(candidate.plainLyrics, 36);
  if (snippet) {
    metaParts.push(`${snippet.lineCount} lines`);
  }

  const base = `#${index + 1} [${source}] ${candidate.title}${detail ? ` — ${detail}` : ""}`;
  return metaParts.length > 0 ? `${base} (${metaParts.join(" · ")})` : base;
}
