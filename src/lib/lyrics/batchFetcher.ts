import { containsGreek, normalizeForSearch } from "../greekText";
import { dedupeLyricsCandidates } from "./candidates";
import {
  fetchGreekLyricsDetail,
  isSupportedGreekSongUrl,
  searchGreekLyrics,
} from "./greekProxyProvider";
import { searchLrclib } from "./lrclibProvider";
import { formatLyricsToChordPro } from "./toChordPro";
import type { LyricsCandidate } from "./types";

export type BatchSourceStrategy =
  "auto" | "all" | "stixoi.info" | "greeklyrics.gr" | "lrclib";
export type MultiCandidateMode = "auto-best" | "manual-pick";

export interface ParsedBatchLine {
  id: string;
  rawLine: string;
  query: string;
  titleHint: string;
  artistHint: string;
}

export type BatchItemStatus =
  | "queued"
  | "searching"
  | "fetching-detail"
  | "matched"
  | "not-found"
  | "error";

export interface BatchSongResult {
  id: string;
  parsed: ParsedBatchLine;
  status: BatchItemStatus;
  selected: boolean;
  alreadyInLibrary: boolean;
  candidates: LyricsCandidate[];
  selectedCandidateId: string | null;
  needsCandidateChoice?: boolean;
  resolvedTitle: string;
  resolvedArtist: string;
  resolvedDurationSec?: number;
  resolvedCreditsNote?: string;
  resolvedSyncedLyrics?: string;
  chordPro: string;
  errorMessage?: string;
}

const SECTION_HEADER_LINE_RE =
  /^(?:set\s*\d+|encore|intermission|break|μέρος\s*[αβγ123]'?|διάλειμμα|ρεπερτόριο)\s*:?\s*$/i;

/**
 * Parses a multi-line list of song titles (supporting numbered tracklists, bullets,
 * `Title - Artist` or `Title — Artist`, trailing durations like `3:45`, or direct song URLs).
 */
export function parseBatchSongLines(rawInput: string): ParsedBatchLine[] {
  const lines = rawInput
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");

  const parsed: ParsedBatchLine[] = [];
  let index = 0;

  for (const rawLine of lines) {
    let cleaned = rawLine.trim();
    if (!cleaned) continue;
    if (/^[-=_*]{3,}$/.test(cleaned)) continue;
    if (SECTION_HEADER_LINE_RE.test(cleaned)) continue;

    // Direct URL line
    if (isSupportedGreekSongUrl(cleaned)) {
      parsed.push({
        id: `batch-${index++}`,
        rawLine,
        query: cleaned,
        titleHint: cleaned,
        artistHint: "",
      });
      continue;
    }

    // Strip leading numbering or bullets: "01. ", "2) ", "- ", "• ", "* ", "#3 "
    cleaned = cleaned
      .replace(/^(?:#?\d{1,3}\s*[.):\-–—]\s*|[-•*+]\s+)/, "")
      .trim();

    // Strip trailing track duration e.g. "(03:45)" or " - 3:45" or " 4:12"
    cleaned = cleaned
      .replace(/\s*(?:\(\s*\d{1,2}:\d{2}\s*\)|[-–—]?\s+\d{1,2}:\d{2})\s*$/, "")
      .trim();

    if (!cleaned) continue;

    let titleHint = cleaned;
    let artistHint = "";

    // Check "Title - Artist" / "Title – Artist" / "Title — Artist"
    const dashParts = cleaned.split(/\s+[-–—]\s+/);
    if (dashParts.length >= 2) {
      titleHint = dashParts[0].trim();
      artistHint = dashParts.slice(1).join(" - ").trim();
    } else {
      // Check "Title (Artist)" when parenthetical is at the end and isn't "(Live)" / "(Remix)" / "(x2)"
      const parenMatch = cleaned.match(/^(.+?)\s*\(([^)]{2,50})\)\s*$/);
      if (
        parenMatch &&
        !/^(?:live|acoustic|remix|remaster|intro|outro|x\d+|instrumental)$/i.test(
          parenMatch[2].trim(),
        )
      ) {
        titleHint = parenMatch[1].trim();
        artistHint = parenMatch[2].trim();
      }
    }

    const query = [titleHint, artistHint].filter(Boolean).join(" ").trim();

    parsed.push({
      id: `batch-${index++}`,
      rawLine,
      query,
      titleHint: titleHint || query,
      artistHint,
    });
  }

  return parsed;
}

/**
 * Scores how closely a search hit matches the user's requested title & optional artist hint.
 */
export function rankLyricsCandidates(
  candidates: LyricsCandidate[],
  parsed: ParsedBatchLine,
): LyricsCandidate[] {
  const targetTitle = normalizeForSearch(parsed.titleHint);
  const targetArtist = normalizeForSearch(parsed.artistHint);
  const fullNorm = normalizeForSearch(parsed.query);

  const scored = candidates.map((c, idx) => {
    const cTitle = normalizeForSearch(c.title);
    const cArtist = normalizeForSearch(`${c.artist} ${c.subtitle ?? ""}`);
    let score = 0;

    if (targetTitle && cTitle === targetTitle) {
      score += 100;
    } else if (targetTitle && cTitle.startsWith(targetTitle)) {
      score += 75;
    } else if (targetTitle && cTitle.includes(targetTitle)) {
      score += 55;
    } else if (fullNorm && cTitle === fullNorm) {
      score += 90;
    } else if (
      targetArtist &&
      cTitle === targetArtist &&
      cArtist.includes(targetTitle)
    ) {
      // Handles "Artist - Title" reversed order gracefully!
      score += 92;
    }

    if (targetArtist && cArtist.includes(targetArtist)) {
      score += 45;
    }

    // Slight tie-breaker for original upstream ranking
    score -= idx * 1.5;
    return { candidate: c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.candidate);
}

export async function resolveCandidateToBatchFields(
  candidate: LyricsCandidate,
  defaultKey: string,
  lyricsProxyUrl?: string,
  signal?: AbortSignal,
): Promise<{
  resolvedCandidate: LyricsCandidate;
  chordPro: string;
  creditsNote?: string;
}> {
  let full = candidate;
  if (!full.plainLyrics && full.detailUrl) {
    full = {
      ...candidate,
      ...(await fetchGreekLyricsDetail(full.detailUrl, lyricsProxyUrl, signal)),
    };
  }

  const formatted = formatLyricsToChordPro({
    rawText: full.plainLyrics || "",
    title: full.title,
    artist: full.artist,
    key: defaultKey,
    durationSec: full.durationSec,
    creditsNote: full.creditsNote,
    includeDirectives: true,
  });

  return {
    resolvedCandidate: full,
    chordPro: formatted.chordPro,
    creditsNote: full.creditsNote || formatted.detectedCreditsNote,
  };
}

export interface BatchFetchOptions {
  strategy: BatchSourceStrategy;
  defaultKey: string;
  lyricsProxyUrl?: string;
  existingLibraryTitlesNormalized: Set<string>;
  concurrency?: number;
  multiCandidateMode?: MultiCandidateMode;
}

export async function fetchSingleBatchItem(
  parsed: ParsedBatchLine,
  options: BatchFetchOptions,
  onProgress: (patch: Partial<BatchSongResult>) => void,
  signal?: AbortSignal,
): Promise<BatchSongResult> {
  const baseResult: BatchSongResult = {
    id: parsed.id,
    parsed,
    status: "searching",
    selected: false,
    alreadyInLibrary: options.existingLibraryTitlesNormalized.has(
      normalizeForSearch(parsed.titleHint),
    ),
    candidates: [],
    selectedCandidateId: null,
    resolvedTitle: parsed.titleHint,
    resolvedArtist: parsed.artistHint,
    chordPro: "",
  };

  onProgress({ status: "searching", errorMessage: undefined });

  try {
    signal?.throwIfAborted();
    if (typeof navigator !== "undefined" && navigator.onLine === false)
      throw new Error("Offline. Reconnect and retry.");
    // Direct Greek URL line
    if (isSupportedGreekSongUrl(parsed.query)) {
      onProgress({ status: "fetching-detail" });
      const detail = await fetchGreekLyricsDetail(
        parsed.query,
        options.lyricsProxyUrl,
        signal,
      );
      const { chordPro, creditsNote } = await resolveCandidateToBatchFields(
        detail,
        options.defaultKey,
        options.lyricsProxyUrl,
        signal,
      );
      const alreadyExists = options.existingLibraryTitlesNormalized.has(
        normalizeForSearch(detail.title),
      );
      const done: BatchSongResult = {
        ...baseResult,
        status: "matched",
        selected: !alreadyExists,
        alreadyInLibrary: alreadyExists,
        candidates: [detail],
        selectedCandidateId: detail.id,
        resolvedTitle: detail.title,
        resolvedArtist: detail.artist,
        resolvedCreditsNote: creditsNote,
        chordPro,
      };
      onProgress(done);
      return done;
    }

    const isGreekQuery = containsGreek(parsed.query);
    let rawCandidates: LyricsCandidate[] = [];

    const failures: string[] = [];
    const search = async (
      provider: "greek" | "lrclib",
    ): Promise<LyricsCandidate[]> => {
      signal?.throwIfAborted();
      try {
        if (provider === "lrclib")
          return await searchLrclib(parsed.query, signal);
        const source =
          options.strategy === "stixoi.info" ||
          options.strategy === "greeklyrics.gr"
            ? options.strategy
            : "all";
        const response = await searchGreekLyrics(
          parsed.query,
          source,
          options.lyricsProxyUrl,
          signal,
        );
        if (
          !response.proxyAvailable ||
          (!response.results.length && response.warnings.length)
        ) {
          failures.push("Greek source unavailable");
        }
        return response.results;
      } catch {
        signal?.throwIfAborted();
        failures.push(
          provider === "greek"
            ? "Greek source unavailable"
            : "LRCLIB unavailable",
        );
        return [];
      }
    };
    const first = isGreekQuery ? "greek" : "lrclib";
    const second = isGreekQuery ? "lrclib" : "greek";
    if (options.strategy === "all")
      rawCandidates = (
        await Promise.all([search(first), search(second)])
      ).flat();
    else if (options.strategy === "auto") {
      rawCandidates = await search(first);
      if (!rawCandidates.length) rawCandidates = await search(second);
    } else
      rawCandidates = await search(
        options.strategy === "lrclib" ? "lrclib" : "greek",
      );
    signal?.throwIfAborted();
    if (!rawCandidates.length && failures.length)
      throw new Error(failures.join(" · ") + ". Retry later.");
    if (rawCandidates.length === 0) {
      const miss: BatchSongResult = {
        ...baseResult,
        status: "not-found",
        selected: false,
      };
      onProgress(miss);
      return miss;
    }

    const ranked = dedupeLyricsCandidates(
      rankLyricsCandidates(rawCandidates, parsed),
    ).slice(0, 10);
    const best = ranked[0];

    onProgress({
      status: "fetching-detail",
      candidates: ranked,
      selectedCandidateId: best.id,
    });

    // Try best candidate; if detail extraction fails, try runner-up once
    let chosenResult: {
      resolvedCandidate: LyricsCandidate;
      chordPro: string;
      creditsNote?: string;
    } | null = null;

    for (const candidate of ranked.slice(0, 2)) {
      try {
        chosenResult = await resolveCandidateToBatchFields(
          candidate,
          options.defaultKey,
          options.lyricsProxyUrl,
          signal,
        );
        break;
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }

    if (!chosenResult) {
      const fail: BatchSongResult = {
        ...baseResult,
        status: "error",
        candidates: ranked,
        errorMessage: "Could not extract lyrics from search match.",
      };
      onProgress(fail);
      return fail;
    }

    const { resolvedCandidate, chordPro, creditsNote } = chosenResult;
    const alreadyExists = options.existingLibraryTitlesNormalized.has(
      normalizeForSearch(resolvedCandidate.title),
    );

    const updatedCandidates = ranked.map((c) =>
      c.id === resolvedCandidate.id ? resolvedCandidate : c,
    );
    const requiresManualPick =
      options.multiCandidateMode === "manual-pick" &&
      updatedCandidates.length > 1;

    const matched: BatchSongResult = {
      ...baseResult,
      status: "matched",
      selected: !alreadyExists && !requiresManualPick,
      needsCandidateChoice: requiresManualPick,
      alreadyInLibrary: alreadyExists,
      candidates: updatedCandidates,
      selectedCandidateId: resolvedCandidate.id,
      resolvedTitle: resolvedCandidate.title || parsed.titleHint,
      resolvedArtist: resolvedCandidate.artist || parsed.artistHint,
      resolvedDurationSec: resolvedCandidate.durationSec,
      resolvedCreditsNote: creditsNote,
      resolvedSyncedLyrics: resolvedCandidate.syncedLyrics,
      chordPro,
    };

    onProgress(matched);
    return matched;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const errored: BatchSongResult = {
      ...baseResult,
      status: "error",
      selected: false,
      errorMessage: err instanceof Error ? err.message : "Lookup failed.",
    };
    onProgress(errored);
    return errored;
  }
}

export async function runBatchLyricsQueue(
  parsedLines: ParsedBatchLine[],
  options: BatchFetchOptions,
  onItemUpdate: (id: string, patch: Partial<BatchSongResult>) => void,
  signal?: AbortSignal,
): Promise<BatchSongResult[]> {
  const concurrency = Math.max(1, Math.min(4, options.concurrency ?? 3));
  const results: BatchSongResult[] = new Array(parsedLines.length);
  let cursor = 0;

  const worker = async () => {
    while (!signal?.aborted) {
      const idx = cursor++;
      if (idx >= parsedLines.length) break;
      const item = parsedLines[idx];
      results[idx] = await fetchSingleBatchItem(
        item,
        options,
        (patch) => onItemUpdate(item.id, patch),
        signal,
      );
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, parsedLines.length) }, () =>
      worker(),
    ),
  );

  return results;
}
