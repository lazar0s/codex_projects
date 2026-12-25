import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Code2,
  ExternalLink,
  Eye,
  Layers,
  ListMusic,
  Loader2,
  RefreshCw,
  Search,
  Square,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { ChordSheet } from "./ChordSheet";
import { rewriteHeaders } from "../lib/chordpro/converter";
import { formatDuration } from "../lib/chordpro/format";
import { saveBatch } from "../db/repository";
import { ALL_KEYS } from "../lib/chordpro/musicTheory";
import { normalizeForSearch } from "../lib/greekText";
import {
  fetchSingleBatchItem,
  parseBatchSongLines,
  resolveCandidateToBatchFields,
  runBatchLyricsQueue,
  type BatchSongResult,
  type BatchSourceStrategy,
  type MultiCandidateMode,
} from "../lib/lyrics/batchFetcher";
import {
  extractCandidateSnippet,
  formatCandidateOptionLabel,
} from "../lib/lyrics/candidates";
import {
  buildExternalGreekSearchUrls,
  resolveGreekProxyBaseUrl,
} from "../lib/lyrics/greekProxyProvider";
import type { LyricsCandidate } from "../lib/lyrics/types";
import type { Route } from "../hooks/useHashRoute";
import type { AppSettings, Song } from "../types/models";

interface BatchLyricsModalProps {
  existingSongs: Song[];
  settings: AppSettings;
  onClose: () => void;
  navigate: (route: Route) => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

const SOURCE_PILLS: Record<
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
    label: "Paste",
    className: "bg-purple-500/15 text-purple-300 border-purple-400/30",
  },
};

export function BatchLyricsModal({
  existingSongs,
  settings,
  onClose,
  navigate,
  notify,
}: BatchLyricsModalProps) {
  const [rawTitlesText, setRawTitlesText] = useState("");
  const [strategy, setStrategy] = useState<BatchSourceStrategy>("auto");
  const [multiCandidateMode, setMultiCandidateMode] =
    useState<MultiCandidateMode>("auto-best");
  const [defaultKey, setDefaultKey] = useState("Am");
  const [sharedTagsText, setSharedTagsText] = useState("");

  const [items, setItems] = useState<BatchSongResult[]>([]);
  const [queueFilter, setQueueFilter] = useState<"all" | "multiple">("all");
  const [candidateTrayOpen, setCandidateTrayOpen] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"rendered" | "source">(
    "rendered",
  );
  const [switchingCandidateId, setSwitchingCandidateId] = useState<
    string | null
  >(null);
  const [proxyOnline, setProxyOnline] = useState<boolean | null>(null);

  // Optional instant setlist creation from batch
  const [alsoCreateSetlist, setAlsoCreateSetlist] = useState(false);
  const [newSetlistName, setNewSetlistName] = useState("");
  const [savingBatch, setSavingBatch] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const txtFileInputRef = useRef<HTMLInputElement | null>(null);

  const existingNormalizedTitles = useMemo(
    () => new Set(existingSongs.map((s) => normalizeForSearch(s.title))),
    [existingSongs],
  );

  const parsedInputLines = useMemo(
    () => parseBatchSongLines(rawTitlesText),
    [rawTitlesText],
  );

  useEffect(() => {
    let active = true;
    resolveGreekProxyBaseUrl(settings.lyricsProxyUrl).then((base) => {
      if (active) setProxyOnline(Boolean(base));
    });
    return () => {
      active = false;
    };
  }, [settings.lyricsProxyUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const updateItemById = (id: string, patch: Partial<BatchSongResult>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleStartBatch = async (retry = false) => {
    const lines = retry
      ? items
          .filter((row) => row.status === "error" || row.status === "not-found")
          .map((row) => row.parsed)
      : parsedInputLines;
    if (!lines.length) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const initialQueue: BatchSongResult[] = lines.map((p) => ({
      id: p.id,
      parsed: p,
      status: "queued",
      selected: false,
      alreadyInLibrary: existingNormalizedTitles.has(
        normalizeForSearch(p.titleHint),
      ),
      candidates: [],
      selectedCandidateId: null,
      resolvedTitle: p.titleHint,
      resolvedArtist: p.artistHint,
      chordPro: "",
    }));

    if (retry) {
      const queued = new Map(initialQueue.map((row) => [row.id, row]));
      setItems((prev) => prev.map((row) => queued.get(row.id) ?? row));
    } else {
      setItems(initialQueue);
      setActivePreviewId(initialQueue[0]?.id ?? null);
    }
    setIsRunning(true);

    try {
      const completed = await runBatchLyricsQueue(
        lines,
        {
          strategy,
          defaultKey,
          lyricsProxyUrl: settings.lyricsProxyUrl,
          existingLibraryTitlesNormalized: existingNormalizedTitles,
          concurrency: 3,
          multiCandidateMode,
        },
        (id, patch) => {
          if (!controller.signal.aborted) updateItemById(id, patch);
        },
        controller.signal,
      );

      if (!controller.signal.aborted && !retry) {
        const firstPendingChoice = completed.find(
          (r) => r?.needsCandidateChoice,
        );
        const firstMatched =
          firstPendingChoice ?? completed.find((r) => r?.status === "matched");
        if (firstMatched) {
          setActivePreviewId((curr) => {
            if (firstPendingChoice) return firstPendingChoice.id;
            const currentItem = completed.find((c) => c?.id === curr);
            return currentItem?.status === "matched" ? curr : firstMatched.id;
          });
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        notify(
          err instanceof Error ? err.message : "Batch lyrics fetch stopped.",
          "error",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsRunning(false);
      }
    }
  };

  const handleStopBatch = () => {
    abortRef.current?.abort();
    setItems((rows) =>
      rows.map((row) =>
        ["queued", "searching", "fetching-detail"].includes(row.status)
          ? {
              ...row,
              status: "error",
              errorMessage: "Stopped. Retry when ready.",
              selected: false,
            }
          : row,
      ),
    );
    setIsRunning(false);
  };

  const handleRetrySingleRow = async (item: BatchSongResult) => {
    const updatedQuery = window.prompt(
      "Refine search title / artist for this song:",
      item.parsed.query,
    );
    if (updatedQuery === null || !updatedQuery.trim()) return;

    const reparsed = parseBatchSongLines(updatedQuery.trim())[0] ?? {
      ...item.parsed,
      query: updatedQuery.trim(),
      titleHint: updatedQuery.trim(),
    };
    const nextParsed = { ...reparsed, id: item.id };
    updateItemById(item.id, { parsed: nextParsed, status: "searching" });

    setSwitchingCandidateId(item.id);
    try {
      await fetchSingleBatchItem(
        nextParsed,
        {
          strategy,
          defaultKey,
          lyricsProxyUrl: settings.lyricsProxyUrl,
          existingLibraryTitlesNormalized: existingNormalizedTitles,
          multiCandidateMode,
        },
        (patch) => updateItemById(item.id, patch),
      );
      setActivePreviewId(item.id);
    } finally {
      setSwitchingCandidateId(null);
    }
  };

  const handleSwitchCandidate = async (
    item: BatchSongResult,
    candidateId: string,
  ) => {
    const candidate = item.candidates.find((c) => c.id === candidateId);
    if (!candidate) return;

    setSwitchingCandidateId(item.id);
    setActivePreviewId(item.id);
    try {
      const { resolvedCandidate, chordPro, creditsNote } =
        await resolveCandidateToBatchFields(
          candidate,
          defaultKey,
          settings.lyricsProxyUrl,
        );
      const alreadyExists = existingNormalizedTitles.has(
        normalizeForSearch(resolvedCandidate.title),
      );
      updateItemById(item.id, {
        status: "matched",
        selectedCandidateId: resolvedCandidate.id,
        needsCandidateChoice: false,
        resolvedTitle: resolvedCandidate.title || item.parsed.titleHint,
        resolvedArtist: resolvedCandidate.artist || item.parsed.artistHint,
        resolvedDurationSec: resolvedCandidate.durationSec,
        resolvedCreditsNote: creditsNote,
        resolvedSyncedLyrics: resolvedCandidate.syncedLyrics,
        alreadyInLibrary: alreadyExists,
        selected: !alreadyExists,
        chordPro,
        candidates: item.candidates.map((c) =>
          c.id === resolvedCandidate.id ? resolvedCandidate : c,
        ),
      });
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : "Could not load alternative lyrics match.",
        "error",
      );
    } finally {
      setSwitchingCandidateId(null);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        notify("Clipboard is empty.", "info");
        return;
      }
      setRawTitlesText((prev) =>
        prev.trim() ? `${prev.trimEnd()}\n${clip.trim()}` : clip.trim(),
      );
    } catch {
      notify("Press Ctrl+V / Cmd+V inside the titles box.", "info");
    }
  };

  const handleImportTxtList = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setRawTitlesText((prev) =>
      prev.trim() ? `${prev.trimEnd()}\n${text.trim()}` : text.trim(),
    );
  };

  const stats = useMemo(() => {
    const total = items.length;
    const finished = items.filter(
      (i) =>
        i.status === "matched" ||
        i.status === "not-found" ||
        i.status === "error",
    ).length;
    const matched = items.filter((i) => i.status === "matched").length;
    const selected = items.filter(
      (i) =>
        i.selected && i.status === "matched" && i.chordPro.trim().length > 0,
    );
    const multiCount = items.filter((i) => i.candidates.length > 1).length;
    const pendingChoiceCount = items.filter(
      (i) => i.needsCandidateChoice,
    ).length;
    return {
      total,
      finished,
      matched,
      selected,
      multiCount,
      pendingChoiceCount,
    };
  }, [items]);

  const visibleItems = useMemo(
    () =>
      queueFilter === "multiple"
        ? items.filter((i) => i.candidates.length > 1)
        : items,
    [items, queueFilter],
  );

  const activeItem = useMemo(
    () => items.find((i) => i.id === activePreviewId) ?? null,
    [items, activePreviewId],
  );

  const activeCandidateIndex = useMemo(() => {
    if (!activeItem || !activeItem.selectedCandidateId) return 0;
    const idx = activeItem.candidates.findIndex(
      (c) => c.id === activeItem.selectedCandidateId,
    );
    return idx >= 0 ? idx : 0;
  }, [activeItem]);

  const stepActiveItemCandidate = (delta: number) => {
    if (!activeItem || activeItem.candidates.length <= 1) return;
    const nextIdx =
      (activeCandidateIndex + delta + activeItem.candidates.length) %
      activeItem.candidates.length;
    const target = activeItem.candidates[nextIdx];
    if (target) void handleSwitchCandidate(activeItem, target.id);
  };

  const confirmActiveCandidateChoice = (item: BatchSongResult) => {
    updateItemById(item.id, {
      needsCandidateChoice: false,
      selected: !item.alreadyInLibrary ? true : item.selected,
    });
  };

  const handleSaveSelectedBatch = async () => {
    if (stats.selected.length === 0) return;
    setSavingBatch(true);

    try {
      const defaultBand =
        settings.activeBandFilter !== "all" &&
        settings.activeBandFilter !== "personal"
          ? settings.activeBandFilter
          : null;
      const sharedTags = sharedTagsText
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const selected = stats.selected.map((item) => ({
        bandId: defaultBand,
        title: item.resolvedTitle.trim() || "Untitled Song",
        artist: item.resolvedArtist.trim(),
        key: defaultKey,
        capo: 0,
        tempo: null,
        timeSignature: "4/4",
        durationSec: item.resolvedDurationSec || 210,
        tags: sharedTags,
        notes: item.resolvedCreditsNote || "",
        defaultScrollSpeed: 1.0,
        syncedLyrics: item.resolvedSyncedLyrics,
        content: rewriteHeaders(item.chordPro, { key: defaultKey }),
      }));
      const createdSetlist = await saveBatch(
        selected,
        alsoCreateSetlist
          ? {
              bandId: defaultBand,
              name:
                newSetlistName.trim() ||
                `Imported Setlist (${new Date().toLocaleDateString()})`,
              venue: "",
              gigDate: "",
              notes: "",
            }
          : undefined,
      );
      if (createdSetlist) {
        notify(
          `Saved ${selected.length} songs and created "${createdSetlist.name}".`,
          "success",
        );
        onClose();
        navigate({ view: "setlist-detail", setlistId: createdSetlist.id });
        return;
      }

      notify(
        `Added ${selected.length} song${selected.length === 1 ? "" : "s"} to Song Library.`,
        "success",
      );
      onClose();
      navigate({ view: "songs" });
    } catch {
      notify(
        "Batch save failed. No songs or setlist were added. Your selection is ready to retry.",
        "error",
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const toggleAllMatched = () => {
    const allMatchedSelected = items
      .filter((i) => i.status === "matched")
      .every((i) => i.selected);
    setItems((prev) =>
      prev.map((i) =>
        i.status === "matched"
          ? { ...i, selected: !allMatchedSelected, needsCandidateChoice: false }
          : i,
      ),
    );
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 md:p-6 backdrop-blur-sm">
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col rounded-2xl border border-white/12 bg-[#111622] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-[#0e131d]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30">
              <Layers className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Batch Fetch Multiple Song Lyrics
              </h2>
              {settings.showHelperText && (
                <p className="text-xs text-slate-400">
                  Enter one title per line (<code>Title</code> or{" "}
                  <code>Title - Artist</code>) to fetch &amp; format an entire
                  repertoire at once.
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
              >
                {proxyOnline ? (
                  <>
                    <Wifi className="h-3 w-3" />
                    Greek Proxy Online
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" />
                    LRCLIB Only (Run npm run proxy for GR)
                  </>
                )}
              </span>
            )}
            <button
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Close batch lyrics fetcher"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main Three-Zone Layout: Input (Left) | Results Queue (Middle) | Preview (Right) */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
          {/* Column 1: Multi-Title Input & Options */}
          <div className="lg:col-span-4 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-white/8 bg-[#101521] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Song Titles ({parsedInputLines.length})
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  ref={txtFileInputRef}
                  type="file"
                  accept=".txt"
                  className="hidden"
                  onChange={(e) => {
                    void handleImportTxtList(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => txtFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151c29] hover:bg-white/10 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                  title="Load titles from a .txt file"
                >
                  <Upload className="h-3 w-3" />
                  .txt
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteClipboard()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151c29] hover:bg-white/10 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                >
                  <ClipboardPaste className="h-3 w-3" />
                  Paste
                </button>
              </div>
            </div>

            <textarea
              value={rawTitlesText}
              onChange={(e) => setRawTitlesText(e.target.value)}
              placeholder={
                settings.showHelperText
                  ? `One song per line, e.g.:\nΣυννεφιασμένη Κυριακή - Βασίλης Τσιτσάνης\nΦραγκοσυριανή - Μάρκος Βαμβακάρης\nΤο δίχτυ\nLosing My Religion - R.E.M.`
                  : "One song title per line..."
              }
              className="flex-1 min-h-[120px] w-full resize-none rounded-xl border border-white/10 bg-[#0b0e14] p-3 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-amber-400/60 focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Lyrics Source Strategy
                </label>
                <select
                  aria-label="Lyrics source strategy"
                  value={strategy}
                  onChange={(e) =>
                    setStrategy(e.target.value as BatchSourceStrategy)
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="auto">
                    Smart Auto (Greek → stixoi/greeklyrics, Intl → LRCLIB)
                  </option>
                  <option value="all">Search All Sources</option>
                  <option value="stixoi.info">stixoi.info Only</option>
                  <option value="greeklyrics.gr">greeklyrics.gr Only</option>
                  <option value="lrclib">LRCLIB Only</option>
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  When Multiple Candidates Exist
                </label>
                <select
                  aria-label="Multiple candidates behavior"
                  value={multiCandidateMode}
                  disabled={isRunning}
                  onChange={(e) =>
                    setMultiCandidateMode(e.target.value as MultiCandidateMode)
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="auto-best">
                    Auto-pick best match (can still switch any row)
                  </option>
                  <option value="manual-pick">
                    Ask me to pick manually before selecting
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Default Key
                </label>
                <select
                  disabled={isRunning || !!switchingCandidateId}
                  value={defaultKey}
                  onChange={(e) => setDefaultKey(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {ALL_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Shared Tags
                </label>
                <input
                  value={sharedTagsText}
                  onChange={(e) => setSharedTagsText(e.target.value)}
                  placeholder="λαϊκά, gig"
                  className="w-full rounded-xl border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
            </div>

            {!isRunning &&
              items.some(
                (row) => row.status === "error" || row.status === "not-found",
              ) && (
                <button
                  type="button"
                  className="w-full rounded-xl border border-amber-400/40 text-amber-300 p-2 text-sm"
                  disabled={savingBatch || !!switchingCandidateId}
                  onClick={() => void handleStartBatch(true)}
                >
                  Retry unresolved rows
                </button>
              )}
            {isRunning ? (
              <button
                type="button"
                onClick={handleStopBatch}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/20 hover:bg-rose-500/30 py-2.5 text-xs font-bold text-rose-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
                Stop Fetching ({stats.finished}/{stats.total})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (
                    !stats.matched ||
                    window.confirm(
                      "Start a new search and replace all reviewed matches?",
                    )
                  )
                    void handleStartBatch();
                }}
                disabled={
                  !parsedInputLines.length ||
                  savingBatch ||
                  !!switchingCandidateId
                }
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 py-2.5 text-xs font-bold text-slate-950 cursor-pointer"
              >
                <Search className="h-4 w-4" />
                Fetch {parsedInputLines.length || ""} Song Lyrics
              </button>
            )}
          </div>

          {/* Column 2: Batch Queue & Match Selector */}
          <div className="lg:col-span-4 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-white/8 bg-[#121722]">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8 bg-[#0e131d]">
              <span className="text-xs font-semibold text-white">
                Matches ({stats.matched}/{stats.total})
              </span>
              {stats.matched > 0 && (
                <button
                  type="button"
                  onClick={toggleAllMatched}
                  className="text-[11px] font-medium text-amber-300 hover:underline cursor-pointer"
                >
                  Toggle Select All
                </button>
              )}
            </div>

            {/* Progress Strip */}
            {stats.total > 0 && (
              <div className="h-1 w-full bg-white/6 shrink-0">
                <div
                  className="h-full bg-amber-400 transition-all duration-200"
                  style={{
                    width: `${Math.round((stats.finished / stats.total) * 100)}%`,
                  }}
                />
              </div>
            )}

            {stats.multiCount > 0 && (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/8 bg-[#101521] text-[11px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQueueFilter("all")}
                    className={`rounded-full px-2.5 py-0.5 font-medium cursor-pointer ${
                      queueFilter === "all"
                        ? "bg-amber-500 text-slate-950"
                        : "bg-white/6 text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    All ({items.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setQueueFilter("multiple")}
                    className={`rounded-full px-2.5 py-0.5 font-medium cursor-pointer ${
                      queueFilter === "multiple"
                        ? "bg-amber-500 text-slate-950"
                        : "bg-white/6 text-slate-300 hover:bg-white/12"
                    }`}
                  >
                    Multiple Matches ({stats.multiCount})
                  </button>
                </div>
                {stats.pendingChoiceCount > 0 && (
                  <span className="text-amber-300 font-semibold">
                    {stats.pendingChoiceCount} to pick
                  </span>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {visibleItems.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-slate-500">
                  {items.length === 0 ? (
                    <>
                      Enter multiple song titles on the left and click{" "}
                      <strong>Fetch Song Lyrics</strong>.
                    </>
                  ) : (
                    "No songs with multiple candidates."
                  )}
                </div>
              ) : (
                visibleItems.map((item) => {
                  const active = item.id === activePreviewId;
                  const activeCandidate = item.candidates.find(
                    (c) => c.id === item.selectedCandidateId,
                  );
                  const badge = activeCandidate
                    ? SOURCE_PILLS[activeCandidate.source]
                    : null;
                  const extUrls = buildExternalGreekSearchUrls(
                    item.parsed.query,
                  );

                  return (
                    <div
                      key={item.id}
                      onClick={() => setActivePreviewId(item.id)}
                      className={`rounded-xl border p-3 transition-colors cursor-pointer ${
                        active
                          ? "border-amber-400/50 bg-amber-500/10"
                          : "border-white/8 bg-[#151c29] hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {/* Selection Checkbox */}
                        <button
                          type="button"
                          disabled={item.status !== "matched"}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateItemById(item.id, {
                              selected: !item.selected,
                              needsCandidateChoice: false,
                            });
                          }}
                          className="mt-0.5 text-amber-400 disabled:opacity-25 cursor-pointer"
                        >
                          {item.selected ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-500" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {item.resolvedTitle}
                            </span>

                            {item.status === "queued" && (
                              <span className="text-[10px] text-slate-500">
                                Queued
                              </span>
                            )}
                            {(item.status === "searching" ||
                              item.status === "fetching-detail") && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400 shrink-0" />
                            )}
                            {item.status === "matched" && badge && (
                              <span
                                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            )}
                            {(item.status === "not-found" ||
                              item.status === "error") && (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 shrink-0">
                                <AlertCircle className="h-3 w-3" />
                                {item.status === "not-found"
                                  ? "Not Found"
                                  : "Error"}
                              </span>
                            )}
                          </div>

                          {item.resolvedArtist && (
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {item.resolvedArtist}
                            </div>
                          )}

                          {item.alreadyInLibrary &&
                            item.status === "matched" && (
                              <div className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                Already in Library (unchecked to avoid
                                duplicate)
                              </div>
                            )}

                          {item.candidates.length > 1 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  item.needsCandidateChoice
                                    ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
                                    : "border-sky-400/30 bg-sky-500/12 text-sky-300"
                                }`}
                              >
                                {item.needsCandidateChoice
                                  ? `Pick 1 of ${item.candidates.length} candidates`
                                  : `${item.candidates.length} candidates`}
                              </span>
                              {item.needsCandidateChoice && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    confirmActiveCandidateChoice(item);
                                  }}
                                  className="rounded border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                                >
                                  Use #1
                                </button>
                              )}
                            </div>
                          )}

                          {/* Alternative candidate switcher */}
                          {item.candidates.length > 1 && (
                            <div
                              className="mt-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                aria-label={`Pick candidate for ${item.resolvedTitle}`}
                                disabled={
                                  !!switchingCandidateId ||
                                  savingBatch ||
                                  item.status === "fetching-detail"
                                }
                                value={item.selectedCandidateId ?? ""}
                                onChange={(e) =>
                                  void handleSwitchCandidate(
                                    item,
                                    e.target.value,
                                  )
                                }
                                className="w-full rounded-lg border border-white/10 bg-[#111622] px-2 py-1 text-[11px] text-slate-300 focus:outline-none"
                              >
                                {item.candidates.map((c, idx) => (
                                  <option key={c.id} value={c.id}>
                                    {formatCandidateOptionLabel(c, idx)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {item.errorMessage && (
                            <p className="mt-1 text-xs text-rose-300">
                              {item.errorMessage}
                            </p>
                          )}
                          {(item.status === "not-found" ||
                            item.status === "error") && (
                            <div
                              className="mt-2 flex items-center gap-2 text-[11px]"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                disabled={
                                  isRunning ||
                                  savingBatch ||
                                  !!switchingCandidateId
                                }
                                onClick={() => void handleRetrySingleRow(item)}
                                className="inline-flex items-center gap-1 rounded bg-white/8 hover:bg-white/15 px-2 py-0.5 text-slate-200 cursor-pointer"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Edit &amp; Retry
                              </button>
                              <a
                                href={extUrls.stixoiUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-amber-300 hover:underline"
                              >
                                stixoi.info
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 3: Live ChordPro Preview of Selected Item */}
          <div className="lg:col-span-4 flex flex-col min-h-0 bg-[#0d111a]">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8 bg-[#0e131d]">
              <span className="text-xs font-semibold text-white truncate">
                {activeItem ? activeItem.resolvedTitle : "Preview"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewMode("rendered")}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    previewMode === "rendered"
                      ? "bg-white/12 text-white"
                      : "text-slate-400"
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("source")}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    previewMode === "source"
                      ? "bg-white/12 text-white"
                      : "text-slate-400"
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  ChordPro
                </button>
              </div>
            </div>

            {activeItem && activeItem.candidates.length > 1 && (
              <div className="border-b border-amber-400/20 bg-[#111726]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                  <button
                    type="button"
                    onClick={() => setCandidateTrayOpen((v) => !v)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 cursor-pointer"
                  >
                    {candidateTrayOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    <span>
                      Pick Candidate ({activeCandidateIndex + 1} of{" "}
                      {activeItem.candidates.length})
                    </span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    {activeItem.needsCandidateChoice && (
                      <button
                        type="button"
                        onClick={() => confirmActiveCandidateChoice(activeItem)}
                        className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                      >
                        Confirm Match
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Previous batch candidate"
                      disabled={!!switchingCandidateId}
                      onClick={() => stepActiveItemCandidate(-1)}
                      className="rounded-lg border border-white/12 bg-[#161d2c] hover:bg-white/10 disabled:opacity-40 p-1 text-slate-200 cursor-pointer"
                      title="Previous candidate"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next batch candidate"
                      disabled={!!switchingCandidateId}
                      onClick={() => stepActiveItemCandidate(1)}
                      className="rounded-lg border border-white/12 bg-[#161d2c] hover:bg-white/10 disabled:opacity-40 p-1 text-slate-200 cursor-pointer"
                      title="Next candidate"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {candidateTrayOpen && (
                  <div className="max-h-44 overflow-y-auto px-3 pb-2.5 space-y-1.5">
                    {activeItem.candidates.map((candidate, idx) => {
                      const isChosen =
                        candidate.id === activeItem.selectedCandidateId;
                      const pill = SOURCE_PILLS[candidate.source];
                      const snippet = extractCandidateSnippet(
                        candidate.plainLyrics,
                        52,
                      );
                      const detailLine =
                        candidate.subtitle ||
                        [candidate.artist, candidate.album]
                          .filter(Boolean)
                          .join(" · ") ||
                        "Unknown artist";

                      return (
                        <button
                          key={candidate.id}
                          type="button"
                          disabled={!!switchingCandidateId}
                          onClick={() => {
                            if (isChosen && activeItem.needsCandidateChoice) {
                              confirmActiveCandidateChoice(activeItem);
                            } else if (!isChosen) {
                              void handleSwitchCandidate(
                                activeItem,
                                candidate.id,
                              );
                            }
                          }}
                          className={`w-full rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                            isChosen
                              ? "border-amber-400/55 bg-amber-500/15"
                              : "border-white/8 bg-[#151c2a] hover:border-white/20"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                #{idx + 1}
                              </span>
                              <span className="text-xs font-semibold text-white truncate">
                                {candidate.title}
                              </span>
                              {idx === 0 && (
                                <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                                  Best
                                </span>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${pill.className}`}
                            >
                              {pill.label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-slate-400">
                            <span className="truncate">{detailLine}</span>
                            <span className="shrink-0 flex items-center gap-1.5 text-[10px] text-slate-400">
                              {candidate.durationSec && (
                                <span>
                                  {formatDuration(candidate.durationSec)}
                                </span>
                              )}
                              {candidate.syncedLyrics && (
                                <span className="text-emerald-300 font-semibold">
                                  LRC
                                </span>
                              )}
                              {isChosen && (
                                <Check className="h-3 w-3 text-amber-300" />
                              )}
                            </span>
                          </div>
                          {snippet && (
                            <div className="text-[10px] italic text-slate-400/85 truncate mt-0.5">
                              “{snippet.firstLine}” · {snippet.lineCount} lines
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4">
              {switchingCandidateId &&
              activeItem?.id === switchingCandidateId ? (
                <div className="flex flex-col items-center justify-center h-full py-10 text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin text-amber-400 mb-2" />
                  <span className="text-xs">Loading selected match...</span>
                </div>
              ) : activeItem?.chordPro ? (
                previewMode === "rendered" ? (
                  <ChordSheet
                    content={activeItem.chordPro}
                    originalKey={defaultKey}
                    showChords={settings.showChords}
                    showSectionLabels={settings.showSectionLabels}
                    showChorusHighlight={settings.showChorusHighlight}
                    showSongComments={settings.showSongComments}
                    showHelperText={settings.showHelperText}
                    fontSize={14}
                    chordColor={settings.chordColor}
                    chorusBorderColor={settings.chorusBorderColor}
                    theme="studio"
                  />
                ) : (
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                    {activeItem.chordPro}
                  </pre>
                )
              ) : (
                <div className="flex items-center justify-center h-full py-10 text-center text-xs text-slate-500">
                  Select a matched song in the middle column to inspect its
                  formatted lyrics.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer: Optional Instant Setlist Creation + Save Selected */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-[#0e131d]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoCreateSetlist}
                onChange={(e) => setAlsoCreateSetlist(e.target.checked)}
                className="accent-amber-500"
              />
              <ListMusic className="h-3.5 w-3.5 text-amber-400" />
              Also create a Setlist from these songs
            </label>
            {alsoCreateSetlist && (
              <input
                value={newSetlistName}
                onChange={(e) => setNewSetlistName(e.target.value)}
                placeholder="Setlist name (e.g. Friday Gig)"
                className="rounded-lg border border-white/12 bg-[#151c29] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/12 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/6 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveSelectedBatch()}
              disabled={
                stats.selected.length === 0 ||
                savingBatch ||
                isRunning ||
                !!switchingCandidateId
              }
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              {savingBatch
                ? "Saving..."
                : `Save ${stats.selected.length} Song${stats.selected.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
