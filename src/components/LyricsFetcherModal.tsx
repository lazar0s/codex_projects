import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Code2,
  ExternalLink,
  Eye,
  Globe,
  Layers,
  Loader2,
  Music2,
  Search,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { ChordSheet } from "./ChordSheet";
import { formatDuration } from "../lib/chordpro/format";
import {
  parseBatchSongLines,
  rankLyricsCandidates,
  type MultiCandidateMode,
} from "../lib/lyrics/batchFetcher";
import {
  dedupeLyricsCandidates,
  extractCandidateSnippet,
  formatCandidateOptionLabel,
} from "../lib/lyrics/candidates";
import {
  buildExternalGreekSearchUrls,
  fetchGreekLyricsDetail,
  isSupportedGreekSongUrl,
  resolveGreekProxyBaseUrl,
  searchGreekLyrics,
} from "../lib/lyrics/greekProxyProvider";
import { searchLrclib } from "../lib/lyrics/lrclibProvider";
import { formatLyricsToChordPro } from "../lib/lyrics/toChordPro";
import type { LyricsCandidate, LyricsSearchFilter } from "../lib/lyrics/types";

export interface LyricsApplyPayload {
  title: string;
  artist: string;
  chordPro: string;
  durationSec?: number;
  creditsNote?: string;
  syncedLyrics?: string;
  applyMode: "create" | "replace" | "append";
  updateMetadata: boolean;
}

interface LyricsFetcherModalProps {
  mode: "create" | "editor";
  initialTitle?: string;
  initialArtist?: string;
  currentKey?: string;
  showHelperText?: boolean;
  lyricsProxyUrl?: string;
  onApply: (payload: LyricsApplyPayload) => Promise<void> | void;
  onSwitchToBatch?: () => void;
  onClose: () => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

const SOURCE_BADGES: Record<
  LyricsCandidate["source"],
  { label: string; className: string }
> = {
  "stixoi.info": {
    label: "stixoi.info",
    className: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  },
  "greeklyrics.gr": {
    label: "greeklyrics.gr",
    className: "bg-sky-500/15 text-sky-300 border-sky-400/30",
  },
  lrclib: {
    label: "LRCLIB",
    className: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  },
  paste: {
    label: "Smart Paste",
    className: "bg-purple-500/15 text-purple-300 border-purple-400/30",
  },
};

export function LyricsFetcherModal({
  mode,
  initialTitle = "",
  initialArtist = "",
  currentKey = "Am",
  showHelperText = true,
  lyricsProxyUrl,
  onApply,
  onSwitchToBatch,
  onClose,
  notify,
}: LyricsFetcherModalProps) {
  const cleanInitialTitle =
    initialTitle.trim().toLowerCase() === "untitled song"
      ? ""
      : initialTitle.trim();
  const defaultQuery = [cleanInitialTitle, initialArtist.trim()]
    .filter(Boolean)
    .join(" ")
    .trim();

  const [activeTab, setActiveTab] = useState<"search" | "paste">("search");
  const [query, setQuery] = useState(defaultQuery);
  const [sourceFilter, setSourceFilter] = useState<LyricsSearchFilter>("all");
  const [multiCandidateMode, setMultiCandidateMode] =
    useState<MultiCandidateMode>("auto-best");
  const multiCandidateModeRef = useRef<MultiCandidateMode>("auto-best");
  const [results, setResults] = useState<LyricsCandidate[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [proxyOnline, setProxyOnline] = useState<boolean | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [resolvedDetails, setResolvedDetails] = useState<
    Record<string, LyricsCandidate>
  >({});
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Smart Paste tab state
  const [pastedText, setPastedText] = useState("");
  const [pasteTitle, setPasteTitle] = useState(cleanInitialTitle);
  const [pasteArtist, setPasteArtist] = useState(initialArtist.trim());

  // Preview & apply options
  const [previewMode, setPreviewMode] = useState<"rendered" | "source">(
    "rendered",
  );
  const [updateMetadata, setUpdateMetadata] = useState(
    mode === "create" || !cleanInitialTitle,
  );
  const [applying, setApplying] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    resolveGreekProxyBaseUrl(lyricsProxyUrl).then((base) => {
      if (active) setProxyOnline(Boolean(base));
    });
    return () => {
      active = false;
    };
  }, [lyricsProxyUrl]);

  const selectCandidate = useCallback(
    async (candidate: LyricsCandidate) => {
      setSelectedId(candidate.id);
      setDetailError(null);

      if (candidate.plainLyrics || resolvedDetails[candidate.id]?.plainLyrics) {
        return;
      }
      if (!candidate.detailUrl) return;

      setLoadingDetailId(candidate.id);
      try {
        const detail = await fetchGreekLyricsDetail(
          candidate.detailUrl,
          lyricsProxyUrl,
        );
        setResolvedDetails((prev) => ({
          ...prev,
          [candidate.id]: {
            ...candidate,
            ...detail,
            artist: detail.artist || candidate.artist,
            title: detail.title || candidate.title,
          },
        }));
      } catch (err) {
        setDetailError(
          err instanceof Error
            ? err.message
            : "Failed to load full song lyrics.",
        );
      } finally {
        setLoadingDetailId((curr) => (curr === candidate.id ? null : curr));
      }
    },
    [lyricsProxyUrl, resolvedDetails],
  );

  const runSearch = useCallback(
    async (rawInput: string, filter: LyricsSearchFilter) => {
      const q = rawInput.trim();
      if (!q) return;

      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setSearching(true);
      setHasSearched(true);
      setWarnings([]);
      setDetailError(null);

      try {
        // Direct stixoi.info / greeklyrics.gr song URL paste support!
        if (isSupportedGreekSongUrl(q)) {
          const song = await fetchGreekLyricsDetail(
            q,
            lyricsProxyUrl,
            controller.signal,
          );
          setResults([song]);
          setResolvedDetails((prev) => ({ ...prev, [song.id]: song }));
          setSelectedId(song.id);
          setProxyOnline(true);
          return;
        }

        const tasks: Array<
          Promise<{ items: LyricsCandidate[]; warns: string[] }>
        > = [];

        if (
          filter === "all" ||
          filter === "stixoi.info" ||
          filter === "greeklyrics.gr"
        ) {
          const greekSource = filter === "all" ? "all" : filter;
          tasks.push(
            searchGreekLyrics(
              q,
              greekSource,
              lyricsProxyUrl,
              controller.signal,
            ).then(
              (res) => {
                setProxyOnline(res.proxyAvailable);
                return { items: res.results, warns: res.warnings };
              },
              () => ({
                items: [],
                warns: [
                  navigator.onLine
                    ? "Greek lyrics source unavailable. Retry later."
                    : "Offline. Use Smart Paste or try again when connected.",
                ],
              }),
            ),
          );
        }

        if (filter === "all" || filter === "lrclib") {
          tasks.push(
            searchLrclib(q, controller.signal)
              .then((items) => ({ items, warns: [] }))
              .catch((err) => {
                if (err instanceof DOMException && err.name === "AbortError") {
                  throw err;
                }
                return {
                  items: [],
                  warns: [
                    !navigator.onLine
                      ? "Offline — LRCLIB search unavailable."
                      : "LRCLIB search request failed.",
                  ],
                };
              }),
          );
        }

        const settled = await Promise.all(tasks);
        if (controller.signal.aborted) return;

        const combined: LyricsCandidate[] = [];
        const allWarns: string[] = [];
        for (const group of settled) {
          combined.push(...group.items);
          allWarns.push(...group.warns);
        }

        const parsedQuery = parseBatchSongLines(q)[0] ?? {
          id: "single-query",
          rawLine: q,
          query: q,
          titleHint: q,
          artistHint: "",
        };
        const ranked = dedupeLyricsCandidates(
          rankLyricsCandidates(combined, parsedQuery),
        );

        setResults(ranked);
        setWarnings(allWarns);

        if (ranked.length === 1) {
          void selectCandidate(ranked[0]);
        } else if (ranked.length > 1) {
          if (multiCandidateModeRef.current === "manual-pick") {
            setSelectedId(null);
          } else {
            void selectCandidate(ranked[0]);
          }
        } else {
          setSelectedId(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setWarnings([
          err instanceof Error ? err.message : "Lyrics search failed.",
        ]);
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    },
    [lyricsProxyUrl, selectCandidate],
  );

  // Auto-run initial search once if editor opened with an existing song title
  const didInitialSearchRef = useRef(false);
  useEffect(() => {
    if (!didInitialSearchRef.current && defaultQuery.length >= 2) {
      didInitialSearchRef.current = true;
      void runSearch(defaultQuery, "all");
    }
  }, [defaultQuery, runSearch]);

  const activeCandidateIndex = useMemo(
    () => (selectedId ? results.findIndex((r) => r.id === selectedId) : -1),
    [results, selectedId],
  );

  const activeCandidate = useMemo(() => {
    if (!selectedId) return null;
    const base = results.find((r) => r.id === selectedId);
    if (!base) return null;
    return resolvedDetails[selectedId] ?? base;
  }, [results, selectedId, resolvedDetails]);

  const stepCandidate = (delta: number) => {
    if (results.length <= 1) return;
    const currentIdx = activeCandidateIndex >= 0 ? activeCandidateIndex : 0;
    const nextIdx = (currentIdx + delta + results.length) % results.length;
    void selectCandidate(results[nextIdx]);
  };

  const formattedPreview = useMemo(() => {
    if (activeTab === "paste") {
      if (!pastedText.trim()) return null;
      return formatLyricsToChordPro({
        rawText: pastedText,
        title: pasteTitle || undefined,
        artist: pasteArtist || undefined,
        key: currentKey,
        includeDirectives: mode === "create",
      });
    }

    if (!activeCandidate?.plainLyrics) return null;
    return formatLyricsToChordPro({
      rawText: activeCandidate.plainLyrics,
      title: activeCandidate.title,
      artist: activeCandidate.artist,
      key: currentKey,
      durationSec: activeCandidate.durationSec,
      creditsNote: activeCandidate.creditsNote,
      includeDirectives: mode === "create",
    });
  }, [
    activeTab,
    pastedText,
    pasteTitle,
    pasteArtist,
    currentKey,
    mode,
    activeCandidate,
  ]);

  const externalUrls = useMemo(
    () => buildExternalGreekSearchUrls(query || pasteTitle),
    [query, pasteTitle],
  );

  const handleClipboardRead = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        notify("Clipboard is empty.", "info");
        return;
      }
      setPastedText(clip);
      notify(
        "Pasted lyrics from clipboard & formatted to ChordPro.",
        "success",
      );
    } catch {
      notify(
        "Browser blocked direct clipboard access — press Ctrl+V / Cmd+V in the box below.",
        "info",
      );
    }
  };

  const handleConfirmApply = async (
    applyMode: "create" | "replace" | "append",
  ) => {
    if (!formattedPreview) return;
    setApplying(true);
    try {
      if (activeTab === "paste") {
        const finalTitle =
          pasteTitle.trim() ||
          formattedPreview.detectedTitle ||
          cleanInitialTitle ||
          "Untitled Song";
        const finalArtist =
          pasteArtist.trim() ||
          formattedPreview.detectedArtist ||
          initialArtist.trim();

        await onApply({
          title: finalTitle,
          artist: finalArtist,
          chordPro: formattedPreview.chordPro,
          creditsNote: formattedPreview.detectedCreditsNote,
          applyMode,
          updateMetadata,
        });
      } else if (activeCandidate) {
        await onApply({
          title: activeCandidate.title || cleanInitialTitle || "Untitled Song",
          artist: activeCandidate.artist || initialArtist.trim(),
          chordPro: formattedPreview.chordPro,
          durationSec: activeCandidate.durationSec,
          creditsNote:
            activeCandidate.creditsNote || formattedPreview.detectedCreditsNote,
          syncedLyrics: activeCandidate.syncedLyrics,
          applyMode,
          updateMetadata,
        });
      }
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 md:p-6 backdrop-blur-sm">
      <div className="flex h-[90dvh] w-full max-w-5xl flex-col rounded-2xl border border-white/12 bg-[#111622] shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#0e131d]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30">
              <Sparkles className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {mode === "create"
                  ? "Fetch Lyrics & Create Song"
                  : "Fetch & Format Lyrics"}
              </h2>
              {showHelperText && (
                <p className="text-xs text-slate-400">
                  Greek (<code>stixoi.info</code>, <code>greeklyrics.gr</code>)
                  + International (<code>LRCLIB</code>) + Greek-aware Smart
                  Paste
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {proxyOnline !== null && (
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  proxyOnline
                    ? "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                    : "border-amber-400/30 bg-amber-500/12 text-amber-300"
                }`}
                title={
                  proxyOnline
                    ? "Greek lyrics proxy is active for 1-click stixoi.info & greeklyrics.gr fetching"
                    : 'Run "npm run proxy" (or deploy on Cloudflare Pages) for direct 1-click Greek fetch, or use Open in Browser + Smart Paste'
                }
              >
                {proxyOnline ? (
                  <>
                    <Wifi className="h-3 w-3" />
                    Greek Proxy Online
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" />
                    Browser + Paste Mode
                  </>
                )}
              </span>
            )}
            <button
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Mode Tabs + External Browser Launchers */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-white/8 bg-[#121826]">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setActiveTab("search")}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "search"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/8"
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              Search Lyrics
            </button>
            <button
              onClick={() => setActiveTab("paste")}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "paste"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-white/8"
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Smart Paste
            </button>
            {onSwitchToBatch && (
              <button
                onClick={onSwitchToBatch}
                className="flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/12 hover:bg-amber-500/22 px-3.5 py-1.5 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" />
                Batch Multiple Titles
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="hidden md:inline text-slate-500">
              Open in browser:
            </span>
            <a
              href={externalUrls.stixoiUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-300"
            >
              stixoi.info
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={externalUrls.greekLyricsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/25 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1 text-[11px] font-medium text-sky-300"
            >
              greeklyrics.gr
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Body */}
        {activeTab === "search" ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Search Bar + Filter Pills */}
            <div className="p-4 border-b border-white/8 bg-[#101521] space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch(query, sourceFilter);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search Greek or English song, artist, or paste a stixoi.info / greeklyrics.gr URL..."
                    className="w-full rounded-xl border border-white/12 bg-[#161d2c] pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 px-5 py-2.5 text-sm font-bold text-slate-950 cursor-pointer"
                >
                  {searching ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  Search
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "All Sources" },
                      { id: "stixoi.info", label: "stixoi.info (GR)" },
                      { id: "greeklyrics.gr", label: "greeklyrics.gr (GR)" },
                      { id: "lrclib", label: "LRCLIB (Synced / Intl)" },
                    ] as Array<{ id: LyricsSearchFilter; label: string }>
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => {
                        setSourceFilter(pill.id);
                        if (query.trim()) {
                          void runSearch(query, pill.id);
                        }
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        sourceFilter === pill.id
                          ? "bg-amber-500/20 border border-amber-400/40 text-amber-300"
                          : "border border-white/8 bg-white/4 text-slate-400 hover:text-white"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-400">Multiple matches:</span>
                  <select
                    aria-label="When multiple candidates exist"
                    value={multiCandidateMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as MultiCandidateMode;
                      multiCandidateModeRef.current = nextMode;
                      setMultiCandidateMode(nextMode);
                      if (nextMode === "manual-pick" && results.length > 1) {
                        setSelectedId(null);
                      } else if (
                        nextMode === "auto-best" &&
                        results.length > 0 &&
                        !selectedId
                      ) {
                        void selectCandidate(results[0]);
                      }
                    }}
                    className="rounded-lg border border-white/12 bg-[#161d2c] px-2.5 py-1 text-xs text-slate-200 focus:border-amber-400/60 focus:outline-none"
                  >
                    <option value="auto-best">Auto-preview best match</option>
                    <option value="manual-pick">Ask me to pick</option>
                  </select>
                </div>
              </div>

              {warnings.length > 0 && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 space-y-0.5">
                  {warnings.map((w, idx) => (
                    <div key={idx}>{w}</div>
                  ))}
                </div>
              )}
            </div>

            {/* Split Results + Preview */}
            <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
              {/* Left Results List */}
              <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-white/8 flex flex-col min-h-0 max-h-60 md:max-h-none">
                {results.length > 0 && (
                  <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/8 bg-[#0e131d] text-[11px]">
                    <span className="font-semibold text-white">
                      Candidates ({results.length}{" "}
                      {results.length === 1 ? "match" : "matches"})
                    </span>
                    {results.length > 1 && (
                      <span className="text-amber-300/90">
                        {selectedId
                          ? "Click another to compare"
                          : "Pick a candidate"}
                      </span>
                    )}
                  </div>
                )}
                <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                  {searching && results.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                      <Loader2 className="h-6 w-6 animate-spin text-amber-400 mb-2" />
                      <span className="text-xs">
                        Searching Greek &amp; international databases...
                      </span>
                    </div>
                  ) : results.length === 0 ? (
                    <div className="py-10 px-4 text-center">
                      <Globe className="h-8 w-8 text-slate-600 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-300">
                        {hasSearched
                          ? "No direct matches found"
                          : "Search by title, artist, or song URL"}
                      </p>
                      {showHelperText && (
                        <p className="text-xs text-slate-500 mt-1">
                          Tip: Works with Greek script (e.g.{" "}
                          <em>Συννεφιασμένη Κυριακή</em>), tonos-free Greek, or
                          direct song URLs. You can also open{" "}
                          <code>stixoi.info</code> above and use{" "}
                          <strong>Smart Paste</strong>.
                        </p>
                      )}
                    </div>
                  ) : (
                    results.map((rawItem, idx) => {
                      const item = resolvedDetails[rawItem.id] ?? rawItem;
                      const active = item.id === selectedId;
                      const badge = SOURCE_BADGES[item.source];
                      const snippet = extractCandidateSnippet(item.plainLyrics);
                      const detailLine =
                        item.subtitle ||
                        [item.artist, item.album].filter(Boolean).join(" · ") ||
                        "Unknown artist";

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void selectCandidate(item)}
                          className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                            active
                              ? "border-amber-400/55 bg-amber-500/12"
                              : "border-white/6 bg-[#151c2a] hover:border-white/15"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                #{idx + 1}
                              </span>
                              <div className="font-semibold text-sm text-white truncate">
                                {item.title}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 line-clamp-1 mt-1">
                            {detailLine}
                          </div>
                          {snippet && (
                            <div className="text-[11px] italic text-slate-400/85 line-clamp-1 mt-1">
                              “{snippet.firstLine}”
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-500">
                            {idx === 0 && results.length > 1 && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                Best match
                              </span>
                            )}
                            {item.durationSec && (
                              <span>{formatDuration(item.durationSec)}</span>
                            )}
                            {snippet && <span>{snippet.lineCount} lines</span>}
                            {item.syncedLyrics && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                Synced LRC
                              </span>
                            )}
                            {active && (
                              <span className="ml-auto inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-300">
                                <Check className="h-3 w-3" />
                                Selected
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Preview Pane */}
              <div className="md:col-span-7 flex flex-col min-h-0 bg-[#0d111a]">
                {results.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-amber-400/20 bg-amber-500/8">
                    <span className="text-[11px] font-semibold text-amber-300">
                      {activeCandidateIndex >= 0
                        ? `Candidate ${activeCandidateIndex + 1} of ${results.length}`
                        : `${results.length} candidates available`}
                    </span>
                    <div className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-md ml-auto">
                      <button
                        type="button"
                        aria-label="Previous candidate"
                        onClick={() => stepCandidate(-1)}
                        className="rounded-lg border border-white/12 bg-[#141a28] hover:bg-white/10 p-1 text-slate-200 cursor-pointer"
                        title="Previous candidate"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <select
                        aria-label="Pick lyrics candidate"
                        value={selectedId ?? ""}
                        onChange={(e) => {
                          const picked = results.find(
                            (r) => r.id === e.target.value,
                          );
                          if (picked) void selectCandidate(picked);
                        }}
                        className="flex-1 min-w-0 rounded-lg border border-white/12 bg-[#141a28] px-2.5 py-1 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                      >
                        {!selectedId && (
                          <option value="" disabled>
                            Pick from {results.length} candidates...
                          </option>
                        )}
                        {results.map((rawCandidate, idx) => (
                          <option key={rawCandidate.id} value={rawCandidate.id}>
                            {formatCandidateOptionLabel(
                              resolvedDetails[rawCandidate.id] ?? rawCandidate,
                              idx,
                            )}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Next candidate"
                        onClick={() => stepCandidate(1)}
                        className="rounded-lg border border-white/12 bg-[#141a28] hover:bg-white/10 p-1 text-slate-200 cursor-pointer"
                        title="Next candidate"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between px-4 py-2 border-b border-white/8 bg-[#101521]">
                  <div className="text-xs text-slate-400 truncate">
                    {activeCandidate ? (
                      <>
                        <strong className="text-white">
                          {activeCandidate.title}
                        </strong>
                        {activeCandidate.artist
                          ? ` — ${activeCandidate.artist}`
                          : ""}
                      </>
                    ) : (
                      "ChordPro Auto-Formatted Preview"
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setPreviewMode("rendered")}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        previewMode === "rendered"
                          ? "bg-white/12 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      Sheet
                    </button>
                    <button
                      onClick={() => setPreviewMode("source")}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        previewMode === "source"
                          ? "bg-white/12 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Code2 className="h-3 w-3" />
                      ChordPro
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 md:p-6">
                  {loadingDetailId ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-400 py-12">
                      <Loader2 className="h-6 w-6 animate-spin text-amber-400 mb-2" />
                      <span className="text-xs">
                        Fetching full Greek lyrics &amp; credits...
                      </span>
                    </div>
                  ) : detailError ? (
                    <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200 space-y-2">
                      <p>{detailError}</p>
                      {activeCandidate?.detailUrl && (
                        <a
                          href={activeCandidate.detailUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-amber-300 underline"
                        >
                          Open song page in browser &amp; use Smart Paste
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ) : formattedPreview ? (
                    previewMode === "rendered" ? (
                      <ChordSheet
                        content={formattedPreview.chordPro}
                        originalKey={currentKey}
                        fontSize={15}
                        theme="studio"
                      />
                    ) : (
                      <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                        {formattedPreview.chordPro}
                      </pre>
                    )
                  ) : results.length > 1 && !selectedId ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                        <strong>
                          {results.length} lyrics candidates found.
                        </strong>{" "}
                        Pick the exact version you want below (or from the
                        dropdown above) to preview its formatted ChordPro sheet.
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        {results.map((rawCandidate, idx) => {
                          const item =
                            resolvedDetails[rawCandidate.id] ?? rawCandidate;
                          const badge = SOURCE_BADGES[item.source];
                          const snippet = extractCandidateSnippet(
                            item.plainLyrics,
                          );
                          const detailLine =
                            item.subtitle ||
                            [item.artist, item.album]
                              .filter(Boolean)
                              .join(" · ") ||
                            "Unknown artist";
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => void selectCandidate(item)}
                              className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#141a28] hover:border-amber-400/50 hover:bg-amber-500/10 p-3 text-left transition-colors cursor-pointer"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                    #{idx + 1}
                                  </span>
                                  <span className="text-sm font-semibold text-white truncate">
                                    {item.title}
                                  </span>
                                  {idx === 0 && (
                                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                      Best match
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-400 truncate mt-1">
                                  {detailLine}
                                </div>
                                {snippet && (
                                  <div className="text-[11px] italic text-slate-400/85 truncate mt-1">
                                    “{snippet.firstLine}” · {snippet.lineCount}{" "}
                                    lines
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                {item.durationSec && (
                                  <span className="text-[11px] text-slate-400">
                                    {formatDuration(item.durationSec)}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-slate-500 py-12">
                      <Music2 className="h-8 w-8 mb-2 opacity-40" />
                      <span className="text-xs">
                        Select a search result to preview its structured
                        ChordPro chart.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Smart Paste Tab */
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
            <div className="md:col-span-6 flex flex-col min-h-0 border-b md:border-b-0 md:border-r border-white/8 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400">
                  Paste lyrics or chords-over-lyrics (extracts{" "}
                  <code>Στίχοι / Μουσική / Ερμηνεία</code> &amp;{" "}
                  <code>Ρεφρέν</code>)
                </span>
                <button
                  type="button"
                  onClick={() => void handleClipboardRead()}
                  className="shrink-0 flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-400/35 hover:bg-amber-500/30 px-3 py-1.5 text-xs font-semibold text-amber-300 cursor-pointer"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste Clipboard
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="Song title (optional)"
                  className="rounded-xl border border-white/10 bg-[#161d2c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                />
                <input
                  value={pasteArtist}
                  onChange={(e) => setPasteArtist(e.target.value)}
                  placeholder="Artist (or auto-detected)"
                  className="rounded-xl border border-white/10 bg-[#161d2c] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                />
              </div>

              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={`Paste text copied from stixoi.info, greeklyrics.gr, or chord sheets...\n\nExample:\nΣτίχοι: Αλέκος Γκούβερης\nΜουσική: Βασίλης Τσιτσάνης\n\nΣυννεφιασμένη Κυριακή,\nμοιάζεις με την καρδιά μου...`}
                className="flex-1 w-full resize-none rounded-xl border border-white/10 bg-[#0b0e14] p-3.5 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div className="md:col-span-6 flex flex-col min-h-0 bg-[#0d111a]">
              <div className="flex items-center justify-between px-4 py-2 border-b border-white/8 bg-[#101521]">
                <span className="text-xs font-medium text-slate-300">
                  Auto-Formatted ChordPro Preview
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPreviewMode("rendered")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      previewMode === "rendered"
                        ? "bg-white/12 text-white"
                        : "text-slate-400"
                    }`}
                  >
                    Sheet
                  </button>
                  <button
                    onClick={() => setPreviewMode("source")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      previewMode === "source"
                        ? "bg-white/12 text-white"
                        : "text-slate-400"
                    }`}
                  >
                    ChordPro
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 md:p-6">
                {formattedPreview ? (
                  <>
                    {(formattedPreview.detectedArtist ||
                      formattedPreview.detectedCreditsNote) && (
                      <div className="mb-4 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        {formattedPreview.detectedCreditsNote ||
                          `Detected artist: ${formattedPreview.detectedArtist}`}
                      </div>
                    )}
                    {previewMode === "rendered" ? (
                      <ChordSheet
                        content={formattedPreview.chordPro}
                        originalKey={currentKey}
                        fontSize={15}
                        theme="studio"
                      />
                    ) : (
                      <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                        {formattedPreview.chordPro}
                      </pre>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-slate-500 py-12 text-center">
                    <ClipboardPaste className="h-8 w-8 mb-2 opacity-40" />
                    <span className="text-xs">
                      Paste Greek or English lyrics on the left to auto-detect
                      verses, repeated refrains (<code>Ρεφρέν</code>), credits,
                      and chords.
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-[#0e131d]">
          <div>
            {mode === "editor" && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateMetadata}
                  onChange={(e) => setUpdateMetadata(e.target.checked)}
                  className="accent-amber-500"
                />
                Also fill title, artist, duration &amp; credits
              </label>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={onClose}
              className="rounded-xl border border-white/12 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/6 cursor-pointer"
            >
              Cancel
            </button>

            {mode === "create" ? (
              <button
                onClick={() => void handleConfirmApply("create")}
                disabled={
                  !formattedPreview || applying || Boolean(loadingDetailId)
                }
                className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                {applying ? "Creating..." : "Create Song & Open Editor"}
              </button>
            ) : (
              <>
                <button
                  onClick={() => void handleConfirmApply("append")}
                  disabled={
                    !formattedPreview || applying || Boolean(loadingDetailId)
                  }
                  className="rounded-xl border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 px-4 py-2 text-xs font-semibold text-amber-300 cursor-pointer"
                >
                  Append to End
                </button>
                <button
                  onClick={() => void handleConfirmApply("replace")}
                  disabled={
                    !formattedPreview || applying || Boolean(loadingDetailId)
                  }
                  className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  Replace Lyrics
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
