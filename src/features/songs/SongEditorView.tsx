import { useDeleteItem } from "../../components/DeleteProvider";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Hash,
  Minus,
  Play,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { ChordSheet } from "../../components/ChordSheet";
import type { LyricsApplyPayload } from "../../components/LyricsFetcherModal";

const LyricsFetcherModal = lazy(() =>
  import("../../components/LyricsFetcherModal").then((m) => ({
    default: m.LyricsFetcherModal,
  })),
);
import { saveSong, updateSettings } from "../../db/repository";
import {
  convertChordsOverLyricsToChordPro,
  detectHeaderAliases,
  exportSongToChordPro,
  chartDuration,
  syncChart,
  headerConflicts,
  rewriteHeaders,
} from "../../lib/chordpro/converter";
import { parseDuration, slugifyFilename } from "../../lib/chordpro/format";
import { ALL_KEYS, computeCapoState } from "../../lib/chordpro/musicTheory";
import {
  parseChordPro,
  transposeChordProText,
} from "../../lib/chordpro/parser";
import type {
  AccidentalPreference,
  AppSettings,
  Band,
  DropMarkerStyle,
  Song,
} from "../../types/models";
import type { Route } from "../../hooks/useHashRoute";

interface SongEditorViewProps {
  song: Song | undefined;
  isNewDraft?: boolean;
  isNewlyCreated?: boolean;
  bands: Band[];
  settings: AppSettings;
  navigate: (route: Route, replace?: boolean) => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

export function SongEditorView({
  song,
  isNewDraft = false,
  isNewlyCreated = false,
  bands,
  settings,
  navigate,
  notify,
  onDirtyChange,
}: SongEditorViewProps) {
  const deleteItem = useDeleteItem();
  const defaultDraftBand =
    settings.activeBandFilter !== "all" &&
    settings.activeBandFilter !== "personal"
      ? settings.activeBandFilter
      : "";

  const [title, setTitle] = useState(song?.title ?? "");
  const [artist, setArtist] = useState(song?.artist ?? "");
  const [key, setKey] = useState(song?.key ?? "G");
  const [capo, setCapo] = useState(song?.capo ?? 0);
  const [tempo, setTempo] = useState(song?.tempo ? String(song.tempo) : "");
  const [timeSignature, setTimeSignature] = useState(
    song?.timeSignature ?? "4/4",
  );
  const [durationText, setDurationText] = useState(
    chartDuration(song?.durationSec ?? 210),
  );
  const [bandId, setBandId] = useState<string>(
    song ? (song.bandId ?? "") : defaultDraftBand,
  );
  const [tagsText, setTagsText] = useState((song?.tags ?? []).join(", "));
  const [notes, setNotes] = useState(song?.notes ?? "");
  const [content, setContent] = useState(song?.content ?? "");
  const [defaultScrollSpeed, setDefaultScrollSpeed] = useState(
    song?.defaultScrollSpeed ?? 1.0,
  );
  const [syncedLyrics, setSyncedLyrics] = useState<string | undefined>(
    song?.syncedLyrics,
  );
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false);
  const [metadataExpanded, setMetadataExpanded] = useState(
    !settings.collapseMetadataByDefault || isNewDraft,
  );

  // Live preview state
  const [previewTranspose, setPreviewTranspose] = useState(0);
  const [previewCapo, setPreviewCapo] = useState(song?.capo ?? 0);
  const [nashvilleMode, setNashvilleMode] = useState(settings.nashvilleMode);
  const [accidentalPreference, setAccidentalPreference] =
    useState<AccidentalPreference>(settings.accidentalPreference);
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const dirtyRef = useRef(false);
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const syncedSongSigRef = useRef<string>(
    song ? `${song.id}:${song.version}:${song.updatedAt}` : "",
  );
  const syncedIdRef = useRef<string | undefined>(song?.id);

  const updateDirty = (next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
    onDirtyChangeRef.current?.(next);
  };

  useEffect(() => {
    return () => {
      dirtyRef.current = false;
      onDirtyChangeRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const headerAliasesRef = useRef<ReturnType<typeof detectHeaderAliases>>(
    detectHeaderAliases(song?.content ?? ""),
  );

  useEffect(() => {
    if (isNewDraft) {
      syncedIdRef.current = undefined;
      syncedSongSigRef.current = "";
      headerAliasesRef.current = {};
      setTitle("");
      setArtist("");
      setKey("G");
      setCapo(0);
      setPreviewCapo(0);
      setTempo("");
      setTimeSignature("4/4");
      setDurationText("3:30");
      setBandId(defaultDraftBand);
      setTagsText("");
      setNotes("");
      setContent("");
      setDefaultScrollSpeed(1.0);
      setSyncedLyrics(undefined);
      setPreviewTranspose(0);
      updateDirty(false);
      return;
    }
    if (!song) return;
    const nextSig = `${song.id}:${song.version}:${song.updatedAt}`;
    const switchedSong = song.id !== syncedIdRef.current;
    if (
      !switchedSong &&
      (dirtyRef.current || nextSig === syncedSongSigRef.current)
    ) {
      return;
    }
    syncedIdRef.current = song.id;
    syncedSongSigRef.current = nextSig;
    headerAliasesRef.current = detectHeaderAliases(song.content);
    setTitle(song.title);
    setArtist(song.artist);
    setKey(song.key);
    setCapo(song.capo);
    setPreviewCapo(song.capo);
    setTempo(song.tempo ? String(song.tempo) : "");
    setTimeSignature(song.timeSignature);
    setDurationText(chartDuration(song.durationSec));
    setBandId(song.bandId ?? "");
    setTagsText(song.tags.join(", "));
    setNotes(song.notes);
    setContent(song.content);
    setDefaultScrollSpeed(song.defaultScrollSpeed);
    setSyncedLyrics(song.syncedLyrics);
    setPreviewTranspose(0);
    updateDirty(false);
  }, [song, isNewDraft]);

  const capoState = useMemo(
    () =>
      computeCapoState(
        key,
        previewTranspose,
        previewCapo,
        accidentalPreference,
      ),
    [key, previewTranspose, previewCapo, accidentalPreference],
  );

  if (!isNewDraft && !song) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center">
        <p className="text-slate-400 mb-4">Song not found.</p>
        <button
          onClick={() => navigate({ view: "songs" })}
          className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
        >
          Back to Song Library
        </button>
      </div>
    );
  }

  const markDirty = () => updateDirty(true);

  const requestNavigate = (next: Route, replace = false) => {
    if (dirtyRef.current) {
      const ok = window.confirm(
        "You have unsaved song changes. Discard them and leave the editor?",
      );
      if (!ok) return;
      updateDirty(false);
    }
    navigate(next, replace);
  };

  const chartFields = {
    title: title.trim() || "Untitled Song",
    artist: artist.trim(),
    key: key.trim() || "C",
    capo: Math.max(0, Math.min(11, capo)),
    tempo: parseInt(tempo, 10) > 0 ? parseInt(tempo, 10) : null,
    timeSignature: timeSignature.trim() || "4/4",
    durationSec: parseDuration(durationText) || (song?.durationSec ?? 210),
    content,
  };
  const syncFormHeader = (patch: Parameters<typeof rewriteHeaders>[1]) => {
    setContent((prev) => {
      const currentAliases = detectHeaderAliases(prev);
      headerAliasesRef.current = {
        ...headerAliasesRef.current,
        ...currentAliases,
      };
      return rewriteHeaders(prev, patch, true, headerAliasesRef.current);
    });
  };
  const confirmHeaders = () => {
    const conflicts = headerConflicts(chartFields);
    return (
      !conflicts.length ||
      window.confirm(
        "Chart and form differ for " +
          conflicts.join(", ") +
          ". Use the form values? Cancel to review the chart.",
      )
    );
  };
  const editSource = (next: string) => {
    headerAliasesRef.current = {
      ...headerAliasesRef.current,
      ...detectHeaderAliases(next),
    };
    const before = parseChordPro(content).metadata;
    const after = parseChordPro(next).metadata;
    if (after.title !== before.title && after.title !== undefined)
      setTitle(after.title);
    if (after.artist !== before.artist) setArtist(after.artist ?? "");
    if (after.key !== before.key && after.key) setKey(after.key);
    if (after.capo !== before.capo) {
      const nextCapo = after.capo ?? 0;
      setCapo(nextCapo);
      setPreviewCapo(nextCapo);
    }
    if (after.tempo !== before.tempo)
      setTempo(after.tempo !== undefined ? String(after.tempo) : "");
    if (after.time !== before.time && after.time) setTimeSignature(after.time);
    if (after.duration !== before.duration && after.duration)
      setDurationText(after.duration);
    setContent(next);
  };
  const persistSongRecord = async (): Promise<Song | undefined> => {
    if (!confirmHeaders()) return;
    try {
      const saved = await saveSong({
        id: isNewDraft ? undefined : song?.id,
        bandId: bandId || null,
        ...chartFields,
        tags: tagsText
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        notes,
        defaultScrollSpeed,
        syncedLyrics,
        content: syncChart(chartFields),
      });
      setContent(saved.content);
      return saved;
    } catch {
      notify("Song save failed. Your draft is still open.", "error");
      return;
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await persistSongRecord();
      if (!saved) return;
      syncedIdRef.current = saved.id;
      syncedSongSigRef.current = `${saved.id}:${saved.version}:${saved.updatedAt}`;
      updateDirty(false);
      notify(`Saved "${saved.title}".`, "success");

      const isNewSongFlow = isNewDraft || isNewlyCreated;
      const shouldGoToDirectory =
        settings.returnToLibraryOnSave === "always" ||
        (isNewSongFlow && settings.returnToLibraryOnSave !== "never");

      if (shouldGoToDirectory) {
        navigate({ view: "songs" });
      } else if (isNewDraft) {
        navigate({ view: "song-edit", songId: saved.id }, true);
      }
    } finally {
      setSaving(false);
    }
  };

  const insertAtCursor = (snippet: string, cursorOffset?: number) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => prev + snippet);
      markDirty();
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = `${content.slice(0, start)}${snippet}${content.slice(end)}`;
    setContent(next);
    markDirty();
    requestAnimationFrame(() => {
      el.focus();
      const pos =
        cursorOffset !== undefined
          ? start + cursorOffset
          : start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleConvertChordsOverLyrics = () => {
    const converted = convertChordsOverLyricsToChordPro(content);
    setContent(converted);
    markDirty();
    notify(
      "Converted chords-over-lyrics lines into inline ChordPro format.",
      "success",
    );
  };

  const handleApplyFetchedLyrics = (payload: LyricsApplyPayload) => {
    if (payload.applyMode === "append") {
      setContent((prev) => `${prev.trimEnd()}\n\n${payload.chordPro}`.trim());
    } else {
      setContent(payload.chordPro);
    }

    if (payload.syncedLyrics) {
      setSyncedLyrics(payload.syncedLyrics);
    }

    if (payload.updateMetadata) {
      if (payload.title) setTitle(payload.title);
      if (payload.artist) setArtist(payload.artist);
      if (payload.durationSec && payload.durationSec > 0) {
        setDurationText(chartDuration(payload.durationSec));
      }
      if (payload.creditsNote && !notes.trim()) {
        setNotes(payload.creditsNote);
      }
    }

    markDirty();
    notify("Inserted formatted lyrics into ChordPro editor.", "success");
  };

  const handleBakeTranspose = () => {
    if (previewTranspose === 0) return;
    const newKey = capoState.soundingKey || key;
    const transposed = transposeChordProText(
      content,
      previewTranspose,
      accidentalPreference,
      key,
    );
    const currentAliases = detectHeaderAliases(transposed);
    headerAliasesRef.current = {
      ...headerAliasesRef.current,
      ...currentAliases,
    };
    const nextContent = rewriteHeaders(
      transposed,
      { key: newKey },
      true,
      headerAliasesRef.current,
    );
    setContent(nextContent);
    setKey(newKey);
    setPreviewTranspose(0);
    markDirty();
    notify(`Transposed song permanently to key ${newKey}.`, "success");
  };

  const handleExport = () => {
    if (!confirmHeaders()) return;
    const text = exportSongToChordPro(chartFields);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyFilename(title || "untitled-song")}.cho`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify("Exported .cho file.", "success");
  };

  return (
    <div className="flex flex-col h-full">
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3.5 border-b border-white/8 bg-[#0e131d]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => requestNavigate({ view: "songs" })}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#151c29] text-slate-300 hover:text-white cursor-pointer"
            title="Back to Songs"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-white truncate">
                {title || (isNewDraft ? "New Song" : "Untitled Song")}
              </h1>
              {(dirty || isNewDraft) && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  {isNewDraft ? "New" : "Unsaved"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 truncate">
              {settings.showArtistNames && (artist || "No artist")}{" "}
              {settings.showArtistNames ? "• " : ""}Key {key}
              {capo > 0 ? ` • Capo ${capo}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMetadataExpanded((v) => !v)}
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-2.5 py-2 text-xs font-medium text-slate-300 cursor-pointer"
            title={
              metadataExpanded
                ? "Hide song details panel"
                : "Show song details panel"
            }
          >
            {metadataExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Details</span>
          </button>
          <button
            onClick={() => window.print()}
            className="hidden sm:flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
            title="Print chord sheet"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            onClick={handleExport}
            className="hidden sm:flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            .cho
          </button>
          <button
            onClick={async () => {
              const saved =
                dirty || isNewDraft ? await persistSongRecord() : song;
              if (saved) {
                syncedIdRef.current = saved.id;
                syncedSongSigRef.current = `${saved.id}:${saved.version}:${saved.updatedAt}`;
                updateDirty(false);
                navigate({ view: "stage-song", songId: saved.id });
              }
            }}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 hover:bg-amber-500/25 px-3 py-2 text-xs font-semibold text-amber-300 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Stage
          </button>
          <button
            onClick={() => void handleSave()}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save"}
          </button>
          {!isNewDraft && song && (
            <button
              onClick={async () => {
                if (!(await deleteItem("song", song, song.title))) return;
                updateDirty(false);
                navigate({ view: "songs" });
              }}
              className="rounded-xl border border-white/10 p-2 text-slate-400 hover:border-rose-500/40 hover:text-rose-400 cursor-pointer"
              title="Delete song"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Metadata Drawer Row */}
      {metadataExpanded && (
        <div className="no-print border-b border-white/8 bg-[#101520] px-4 md:px-6 py-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <div className="col-span-2">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Title
              </label>
              <input
                autoFocus={isNewDraft}
                value={title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setTitle(nextTitle);
                  syncFormHeader({ title: nextTitle.trim() });
                  markDirty();
                }}
                placeholder="Song title"
                className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Artist
              </label>
              <input
                value={artist}
                onChange={(e) => {
                  const nextArtist = e.target.value;
                  setArtist(nextArtist);
                  syncFormHeader({ artist: nextArtist.trim() });
                  markDirty();
                }}
                placeholder="Artist / Composer"
                className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Key
              </label>
              <select
                value={
                  ALL_KEYS.includes(key as (typeof ALL_KEYS)[number])
                    ? key
                    : "C"
                }
                onChange={(e) => {
                  const nextKey = e.target.value;
                  setKey(nextKey);
                  syncFormHeader({ key: nextKey });
                  markDirty();
                }}
                className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2 py-1.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              >
                {ALL_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Capo
              </label>
              <input
                type="number"
                min={0}
                max={11}
                value={capo}
                onChange={(e) => {
                  const v = Math.max(
                    0,
                    Math.min(11, parseInt(e.target.value, 10) || 0),
                  );
                  setCapo(v);
                  syncFormHeader({ capo: v > 0 ? String(v) : "" });
                  setPreviewCapo(v);
                  markDirty();
                }}
                className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            {settings.showTempoAndTimeSig && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  BPM
                </label>
                <input
                  type="number"
                  min={30}
                  max={300}
                  value={tempo}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setTempo(raw);
                    const parsed = parseInt(raw, 10);
                    syncFormHeader({ tempo: parsed > 0 ? String(parsed) : "" });
                    markDirty();
                  }}
                  placeholder="120"
                  className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            )}
            {settings.showDurations && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Duration
                </label>
                <input
                  value={durationText}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const trimmed = raw.trim();
                    setDurationText(raw);
                    if (trimmed === "") {
                      syncFormHeader({ duration: "" });
                    } else if (
                      /^\d+:\d{2}(?::\d{2})?$/.test(trimmed) &&
                      parseDuration(trimmed) > 0
                    ) {
                      syncFormHeader({ duration: trimmed });
                    }
                    markDirty();
                  }}
                  onBlur={() => {
                    const secs = parseDuration(durationText);
                    if (secs > 0) {
                      const formatted = chartDuration(secs);
                      setDurationText(formatted);
                      syncFormHeader({ duration: formatted });
                    }
                  }}
                  placeholder="3:30"
                  className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-sm text-white focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 mt-2.5">
            {settings.showWorkspaceSwitcher && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Band / Workspace
                </label>
                <select
                  value={bandId}
                  onChange={(e) => {
                    setBandId(e.target.value);
                    markDirty();
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-400/60 focus:outline-none"
                >
                  <option value="">Personal</option>
                  {bands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                {settings.showTempoAndTimeSig ? "Time Sig / " : ""}Scroll (
                {defaultScrollSpeed.toFixed(1)}x)
              </label>
              <div className="flex items-center gap-2">
                {settings.showTempoAndTimeSig && (
                  <input
                    value={timeSignature}
                    onChange={(e) => {
                      const nextTime = e.target.value;
                      setTimeSignature(nextTime);
                      syncFormHeader({ time: nextTime.trim() });
                      markDirty();
                    }}
                    className="w-16 rounded-lg border border-white/10 bg-[#151c29] px-2 py-1.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                  />
                )}
                <input
                  type="range"
                  min={0.4}
                  max={2.4}
                  step={0.1}
                  value={defaultScrollSpeed}
                  onChange={(e) => {
                    setDefaultScrollSpeed(parseFloat(e.target.value));
                    markDirty();
                  }}
                  className="flex-1 accent-amber-500"
                />
              </div>
            </div>
            {settings.showSongTags && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Tags
                </label>
                <input
                  value={tagsText}
                  onChange={(e) => {
                    setTagsText(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    settings.showHelperText ? "folk, ballad, opener" : ""
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            )}
            {settings.showGigAndSongNotes && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Performance Notes
                </label>
                <input
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    settings.showHelperText ? "Count-in, harmony cue..." : ""
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Edit / Preview Tabs */}
      <div className="no-print lg:hidden flex border-b border-white/8 bg-[#0e131d]">
        <button
          onClick={() => setMobileTab("edit")}
          className={`flex-1 py-2.5 text-xs font-semibold border-b-2 ${
            mobileTab === "edit"
              ? "border-amber-400 text-amber-300"
              : "border-transparent text-slate-400"
          }`}
        >
          ChordPro Editor
        </button>
        <button
          onClick={() => setMobileTab("preview")}
          className={`flex-1 py-2.5 text-xs font-semibold border-b-2 ${
            mobileTab === "preview"
              ? "border-amber-400 text-amber-300"
              : "border-transparent text-slate-400"
          }`}
        >
          Live Preview
        </button>
      </div>

      {/* Split Pane */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 overflow-hidden">
        {/* Editor Pane */}
        <div
          className={`no-print flex flex-col min-h-0 border-r border-white/8 ${
            mobileTab === "edit" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-white/8 bg-[#0e131d]">
            <button
              onClick={() => insertAtCursor("[G]", 1)}
              className="rounded-lg bg-white/6 hover:bg-white/12 px-2.5 py-1 text-xs font-mono text-amber-300 cursor-pointer"
            >
              [Chord]
            </button>
            <button
              onClick={() =>
                insertAtCursor(
                  "\n{start_of_verse: Verse}\n\n{end_of_verse}\n",
                  25,
                )
              }
              className="rounded-lg bg-white/6 hover:bg-white/12 px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
            >
              + Verse
            </button>
            <button
              onClick={() =>
                insertAtCursor(
                  "\n{start_of_chorus: Chorus}\n\n{end_of_chorus}\n",
                  27,
                )
              }
              className="rounded-lg bg-white/6 hover:bg-white/12 px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
            >
              + Chorus
            </button>
            {settings.showSongComments && (
              <button
                onClick={() => insertAtCursor("\n{comment: }\n", 11)}
                className="rounded-lg bg-white/6 hover:bg-white/12 px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
              >
                + Note
              </button>
            )}
            <button
              onClick={() => insertAtCursor("\n{drop}\n", 8)}
              className="flex items-center gap-1 rounded-lg bg-sky-500/15 border border-sky-400/30 hover:bg-sky-500/25 px-2.5 py-1 text-xs font-semibold text-sky-300 cursor-pointer"
              title="Insert a manual 'Drop To Here' scroll point for Bluetooth footswitch jumping (optional label: {drop: Chorus})"
            >
              <ArrowDownToLine className="h-3 w-3" />+ Drop Point
            </button>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                onClick={() => setLyricsModalOpen(true)}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-400/30 hover:bg-amber-500/25 px-2.5 py-1 text-xs font-semibold text-amber-300 cursor-pointer"
                title="Fetch lyrics from stixoi.info, greeklyrics.gr, LRCLIB, or Smart Paste"
              >
                <Sparkles className="h-3 w-3" />
                Fetch Lyrics
              </button>
              <button
                onClick={handleConvertChordsOverLyrics}
                className="flex items-center gap-1.5 rounded-lg bg-sky-500/15 border border-sky-400/25 hover:bg-sky-500/25 px-2.5 py-1 text-xs font-medium text-sky-300 cursor-pointer"
                title="Convert plain-text chords above lyrics into inline [Chord] format"
              >
                <Wand2 className="h-3 w-3" />
                Convert Chords
              </button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => {
              editSource(e.target.value);
              markDirty();
            }}
            spellCheck={false}
            style={{ fontSize: `${settings.editorFontSize}px` }}
            placeholder={
              settings.showHelperText
                ? "Paste chords-over-lyrics and click Convert Chords, or type ChordPro directly..."
                : ""
            }
            className="flex-1 w-full resize-none bg-[#0b0e14] p-4 md:p-5 font-mono leading-relaxed text-slate-200 focus:outline-none"
          />
        </div>

        {/* Live Preview Pane */}
        <div
          className={`flex flex-col min-h-0 bg-[#0d111a] ${
            mobileTab === "preview" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-white/8 bg-[#0e131d]">
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border border-white/10 bg-[#151c29]">
                <button
                  onClick={() => setPreviewTranspose((t) => t - 1)}
                  className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                  title="Transpose down 1 semitone"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 text-xs font-mono font-bold text-amber-300">
                  {capoState.soundingKey || key}
                  {previewTranspose !== 0 && (
                    <span className="text-slate-400 font-normal ml-1">
                      (
                      {previewTranspose > 0
                        ? `+${previewTranspose}`
                        : previewTranspose}
                      )
                    </span>
                  )}
                </span>
                <button
                  onClick={() => setPreviewTranspose((t) => t + 1)}
                  className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                  title="Transpose up 1 semitone"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {previewTranspose !== 0 && (
                <button
                  onClick={handleBakeTranspose}
                  className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-400/30 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                  title="Permanently rewrite ChordPro source in this key"
                >
                  <Sparkles className="h-3 w-3" />
                  Apply Key
                </button>
              )}

              <select
                value={previewCapo}
                onChange={(e) =>
                  setPreviewCapo(parseInt(e.target.value, 10) || 0)
                }
                className="rounded-lg border border-white/10 bg-[#151c29] px-2 py-1 text-xs text-slate-200 focus:outline-none"
                title="Preview guitar capo shapes"
              >
                <option value={0}>No Capo</option>
                {Array.from({ length: 11 }, (_, i) => i + 1).map((f) => (
                  <option key={f} value={f}>
                    Capo {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={settings.dropMarkerStyle}
                onChange={(e) =>
                  void updateSettings({
                    dropMarkerStyle: e.target.value as DropMarkerStyle,
                  })
                }
                className="rounded-lg border border-sky-400/25 bg-[#151c29] px-2 py-1 text-xs text-sky-300 focus:outline-none"
                title="Drop-to-here marker visibility (scroll stopping stays active even when hidden)"
              >
                <option value="visible">Drops: Visible</option>
                <option value="transparent">Drops: Transparent</option>
                <option value="hidden">Drops: Hidden</option>
              </select>
              <button
                onClick={() => setNashvilleMode((v) => !v)}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium border cursor-pointer ${
                  nashvilleMode
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                    : "border-white/10 bg-[#151c29] text-slate-300 hover:text-white"
                }`}
                title="Toggle Nashville Numbers"
              >
                <Hash className="h-3 w-3" />
                Nashville
              </button>
              <select
                value={accidentalPreference}
                onChange={(e) =>
                  setAccidentalPreference(
                    e.target.value as AccidentalPreference,
                  )
                }
                className="rounded-lg border border-white/10 bg-[#151c29] px-2 py-1 text-xs text-slate-300 focus:outline-none"
              >
                <option value="auto">Auto ♯/♭</option>
                <option value="sharps">Sharps ♯</option>
                <option value="flats">Flats ♭</option>
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 md:p-7">
            <div className="print-only mb-4 pb-2 border-b border-slate-300">
              <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
              <p className="text-sm text-slate-600">
                {artist} • Key: {capoState.soundingKey}
                {previewCapo > 0
                  ? ` (Capo ${previewCapo}, play ${capoState.playedKey})`
                  : ""}
                {tempo ? ` • ${tempo} BPM` : ""}
              </p>
            </div>
            {previewCapo > 0 && settings.showHelperText && (
              <div className="no-print mb-4 inline-flex items-center gap-2 rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
                <span>
                  Sounding: <strong>{capoState.soundingKey}</strong>
                </span>
                <span>•</span>
                <span>
                  Capo {previewCapo}: play{" "}
                  <strong>{capoState.playedKey}</strong> shapes
                </span>
              </div>
            )}
            <ChordSheet
              content={content}
              originalKey={key}
              transposeSteps={previewTranspose}
              capo={previewCapo}
              showChords={settings.showChords}
              showSectionLabels={settings.showSectionLabels}
              showChorusHighlight={settings.showChorusHighlight}
              showSongComments={settings.showSongComments}
              showTabs={settings.showTabs}
              showHelperText={settings.showHelperText}
              dropMarkerStyle={settings.dropMarkerStyle}
              nashvilleMode={nashvilleMode}
              accidentalPreference={accidentalPreference}
              fontSize={settings.previewFontSize}
              chordColor={settings.chordColor}
              chorusBorderColor={settings.chorusBorderColor}
              theme="studio"
            />
          </div>
        </div>
      </div>

      {lyricsModalOpen && (
        <Suspense fallback={null}>
          <LyricsFetcherModal
            mode="editor"
            initialTitle={title}
            initialArtist={artist}
            currentKey={key}
            showHelperText={settings.showHelperText}
            lyricsProxyUrl={settings.lyricsProxyUrl}
            onApply={handleApplyFetchedLyrics}
            onClose={() => setLyricsModalOpen(false)}
            notify={notify}
          />
        </Suspense>
      )}
    </div>
  );
}
