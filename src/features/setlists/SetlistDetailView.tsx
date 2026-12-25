import { useRef, useEffect, useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  GripVertical,
  Minus,
  Play,
  Plus,
  Printer,
  Search,
  Share2,
  SlidersHorizontal,
  SplitSquareVertical,
  Trash2,
  X,
} from "lucide-react";
import { generateId, saveSetlist } from "../../db/repository";
import { formatDuration, slugifyFilename } from "../../lib/chordpro/format";
import { gigKey } from "../../lib/performance";
import {
  normalizeForSearch,
  stripGreekCapitalAccents,
  toGreekUppercase,
} from "../../lib/greekText";
import {
  buildBundle,
  downloadJsonFile,
  encodeShareLink,
} from "../../sync/bundleSync";
import type {
  AppSettings,
  Band,
  Setlist,
  SetlistItem,
  SetlistSectionItem,
  SetlistSongItem,
  Song,
} from "../../types/models";
import type { Route } from "../../hooks/useHashRoute";

interface SetlistDetailViewProps {
  setlist: Setlist | undefined;
  songs: Song[];
  bands: Band[];
  settings: AppSettings;
  navigate: (route: Route) => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

interface SortableRowProps {
  item: SetlistItem;
  songIndex: number;
  song: Song | undefined;
  settings: AppSettings;
  expanded: boolean;
  onToggleExpand: () => void;
  onLaunchSong: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isFirst: boolean;
  isLast: boolean;
  onRemove: () => void;
  onUpdateSongItem: (
    patch:
      | Partial<SetlistSongItem>
      | ((current: SetlistSongItem) => Partial<SetlistSongItem>),
  ) => void;
  onUpdateSection: (patch: Partial<SetlistSectionItem>) => void;
}

function SortableSetlistRow({
  item,
  songIndex,
  song,
  settings,
  expanded,
  onToggleExpand,
  onLaunchSong,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
  onRemove,
  onUpdateSongItem,
  onUpdateSection,
}: SortableRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  };

  if (item.type === "section") {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/8 px-3 py-2.5 ${
          isDragging ? "shadow-2xl ring-2 ring-amber-400/60" : ""
        }`}
      >
        <button
          {...attributes}
          {...listeners}
          className="no-print cursor-grab active:cursor-grabbing p-1 text-amber-400/70 hover:text-amber-300 touch-none"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <input
          value={toGreekUppercase(item.label)}
          onChange={(e) =>
            onUpdateSection({ label: stripGreekCapitalAccents(e.target.value) })
          }
          className="flex-1 bg-transparent text-xs font-bold uppercase tracking-wider text-amber-300 focus:outline-none"
        />
        <div className="no-print flex items-center gap-1.5 text-xs text-slate-400">
          {settings.showDurations && (
            <>
              <Clock className="h-3.5 w-3.5" />
              <input
                type="number"
                min={0}
                max={120}
                placeholder="0"
                value={
                  item.durationSec ? Math.round(item.durationSec / 60) : ""
                }
                onChange={(e) => {
                  const mins = parseInt(e.target.value, 10);
                  onUpdateSection({
                    durationSec:
                      Number.isNaN(mins) || mins <= 0 ? undefined : mins * 60,
                  });
                }}
                className="w-12 rounded-md border border-white/10 bg-[#121722] px-1.5 py-0.5 text-center text-xs text-white focus:outline-none"
                title="Break duration in minutes"
              />
              <span>min</span>
            </>
          )}
          <button
            onClick={onRemove}
            className="ml-1 rounded-lg p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
            title="Remove section break"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  const effectiveTranspose = item.transposeOverride ?? 0;
  const effectiveCapo =
    item.capoOverride !== undefined && item.capoOverride !== null
      ? item.capoOverride
      : (song?.capo ?? 0);
  const capoState = song
    ? gigKey({ song, item }, settings.accidentalPreference)
    : null;

  const showSubtitleRow =
    (settings.showArtistNames && Boolean(song?.artist)) ||
    (settings.showTempoAndTimeSig && Boolean(song?.tempo)) ||
    (settings.showGigAndSongNotes && Boolean(item.stageNote));

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border border-white/10 bg-[#121722] transition-colors ${
        isDragging ? "shadow-2xl ring-2 ring-amber-400/60 bg-[#182032]" : ""
      }`}
    >
      <div
        className={`flex items-center gap-2 px-3 ${settings.compactCards ? "py-2" : "py-3"}`}
      >
        <button
          {...attributes}
          {...listeners}
          className="no-print cursor-grab active:cursor-grabbing p-1 text-slate-500 hover:text-slate-200 touch-none"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        <span className="w-6 text-center font-mono text-xs font-semibold text-slate-500">
          {songIndex + 1}
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-white truncate">
              {song?.title ?? "Missing Song"}
            </span>
            {effectiveTranspose !== 0 && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                {effectiveTranspose > 0
                  ? `+${effectiveTranspose}`
                  : effectiveTranspose}{" "}
                st
              </span>
            )}
            {effectiveCapo > 0 && (
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                Capo {effectiveCapo}
              </span>
            )}
          </div>
          {showSubtitleRow && (
            <div className="flex flex-wrap items-center gap-x-2.5 text-xs text-slate-400 mt-0.5">
              {settings.showArtistNames && song?.artist && (
                <span>{song.artist}</span>
              )}
              {settings.showTempoAndTimeSig && song?.tempo && (
                <span>
                  {settings.showArtistNames && song?.artist ? "• " : ""}
                  {song.tempo} BPM
                </span>
              )}
              {settings.showGigAndSongNotes && item.stageNote && (
                <span className="text-amber-300/90 italic truncate max-w-xs">
                  “{item.stageNote}”
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {capoState?.soundingKey && (
            <span className="rounded-lg bg-amber-500/12 border border-amber-400/25 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
              {capoState.soundingKey}
            </span>
          )}
          {settings.showDurations && (
            <span className="hidden sm:inline-block w-11 text-right font-mono text-xs text-slate-400">
              {song ? formatDuration(song.durationSec) : "—"}
            </span>
          )}

          <div className="no-print flex items-center gap-0.5">
            <button
              onClick={onMoveUp}
              disabled={isFirst}
              className="hidden md:inline-flex rounded p-1 text-slate-500 hover:text-white disabled:opacity-25 cursor-pointer"
              title="Move up"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onMoveDown}
              disabled={isLast}
              className="hidden md:inline-flex rounded p-1 text-slate-500 hover:text-white disabled:opacity-25 cursor-pointer"
              title="Move down"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onToggleExpand}
              className={`rounded-lg p-1.5 cursor-pointer ${
                expanded
                  ? "bg-amber-500/20 text-amber-300"
                  : "text-slate-400 hover:bg-white/8 hover:text-white"
              }`}
              title="Per-setlist key, capo & stage note overrides"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onLaunchSong}
              disabled={!song}
              className="rounded-lg p-1.5 text-amber-300 hover:bg-amber-500/20 disabled:opacity-30 cursor-pointer"
              title="Start Stage Mode from this song"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
            <button
              onClick={onRemove}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
              title="Remove from setlist"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Expandable per-setlist override editor */}
      {expanded && song && (
        <div className="no-print border-t border-white/8 bg-[#0f141e] px-4 py-3 rounded-b-xl grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Transpose Override
            </label>
            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  onUpdateSongItem((curr) => ({
                    transposeOverride: (curr.transposeOverride ?? 0) - 1,
                  }))
                }
                aria-label="Lower setlist song key"
                className="rounded-lg border border-white/10 bg-[#151c29] p-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="flex-1 text-center font-mono text-xs text-amber-300">
                {effectiveTranspose > 0
                  ? `+${effectiveTranspose}`
                  : effectiveTranspose}{" "}
                st → <strong>{capoState?.soundingKey}</strong>
              </span>
              <button
                onClick={() =>
                  onUpdateSongItem((curr) => ({
                    transposeOverride: (curr.transposeOverride ?? 0) + 1,
                  }))
                }
                aria-label="Raise setlist song key"
                className="rounded-lg border border-white/10 bg-[#151c29] p-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Capo Override
            </label>
            <select
              value={item.capoOverride ?? "default"}
              onChange={(e) =>
                onUpdateSongItem({
                  capoOverride:
                    e.target.value === "default"
                      ? null
                      : parseInt(e.target.value, 10),
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
            >
              <option value="default">Song default (Capo {song.capo})</option>
              <option value={0}>No Capo</option>
              {Array.from({ length: 11 }, (_, i) => i + 1).map((f) => (
                <option key={f} value={f}>
                  Capo {f}
                </option>
              ))}
            </select>
          </div>

          {settings.showGigAndSongNotes && (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Gig Stage Note
              </label>
              <input
                value={item.stageNote ?? ""}
                onChange={(e) =>
                  onUpdateSongItem({ stageNote: e.target.value })
                }
                placeholder={
                  settings.showHelperText ? "e.g. A cappella intro..." : ""
                }
                className="w-full rounded-lg border border-white/10 bg-[#151c29] px-2.5 py-1.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SetlistDetailView({
  setlist,
  songs,
  bands,
  settings,
  navigate,
  notify,
}: SetlistDetailViewProps) {
  const [name, setName] = useState(setlist?.name ?? "");
  const [venue, setVenue] = useState(setlist?.venue ?? "");
  const [gigDate, setGigDate] = useState(setlist?.gigDate ?? "");
  const [bandId, setBandId] = useState(setlist?.bandId ?? "");
  const [notes, setNotes] = useState(setlist?.notes ?? "");
  const [items, setItems] = useState<SetlistItem[]>(setlist?.items ?? []);

  const draftRef = useRef({
    name: setlist?.name ?? "",
    venue: setlist?.venue ?? "",
    gigDate: setlist?.gigDate ?? "",
    bandId: setlist?.bandId ?? "",
    notes: setlist?.notes ?? "",
    items: setlist?.items ?? ([] as SetlistItem[]),
  });
  const syncedIdRef = useRef<string | undefined>(setlist?.id);
  const knownSignatureRef = useRef<string>(
    setlist ? `${setlist.id}:${setlist.version}:${setlist.updatedAt}` : "",
  );
  const pendingWritesRef = useRef(0);
  const hasUnpersistedTextRef = useRef(false);
  const writeFailedRef = useRef(false);
  const writeQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [metadataExpanded, setMetadataExpanded] = useState(
    !settings.collapseMetadataByDefault,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    if (!setlist) return;
    const incomingSig = `${setlist.id}:${setlist.version}:${setlist.updatedAt}`;
    const switchedSetlist = setlist.id !== syncedIdRef.current;

    if (!switchedSetlist) {
      if (incomingSig === knownSignatureRef.current) return;
      if (pendingWritesRef.current > 0) return;
    }

    syncedIdRef.current = setlist.id;
    knownSignatureRef.current = incomingSig;
    writeFailedRef.current = false;

    if (switchedSetlist || !hasUnpersistedTextRef.current) {
      hasUnpersistedTextRef.current = false;
      draftRef.current = {
        name: setlist.name,
        venue: setlist.venue,
        gigDate: setlist.gigDate,
        bandId: setlist.bandId ?? "",
        notes: setlist.notes,
        items: setlist.items,
      };
      setName(setlist.name);
      setVenue(setlist.venue);
      setGigDate(setlist.gigDate);
      setBandId(setlist.bandId ?? "");
      setNotes(setlist.notes);
      setItems(setlist.items);
    } else {
      draftRef.current = {
        ...draftRef.current,
        gigDate: setlist.gigDate,
        bandId: setlist.bandId ?? "",
        items: setlist.items,
      };
      setGigDate(setlist.gigDate);
      setBandId(setlist.bandId ?? "");
      setItems(setlist.items);
    }
  }, [setlist]);

  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);

  // Track songs already added to this setlist so they are removed from the picker pool
  const usedSongIds = useMemo(
    () =>
      new Set(
        items
          .filter((i): i is SetlistSongItem => i.type === "song")
          .map((i) => i.songId),
      ),
    [items],
  );

  const availablePoolSongs = useMemo(
    () => songs.filter((s) => !usedSongIds.has(s.id)),
    [songs, usedSongIds],
  );

  const persist = (next?: {
    name?: string;
    venue?: string;
    gigDate?: string;
    bandId?: string;
    notes?: string;
    items?: SetlistItem[];
  }): Promise<boolean> => {
    if (!setlist) return Promise.resolve(false);
    const targetId = setlist.id;
    const snapshot = {
      name: next?.name ?? draftRef.current.name,
      venue: next?.venue ?? draftRef.current.venue,
      gigDate: next?.gigDate ?? draftRef.current.gigDate,
      bandId: next?.bandId ?? draftRef.current.bandId,
      notes: next?.notes ?? draftRef.current.notes,
      items: next?.items ?? draftRef.current.items,
    };
    draftRef.current = snapshot;
    hasUnpersistedTextRef.current = false;
    pendingWritesRef.current += 1;

    const queued = writeQueueRef.current
      .catch(() => false)
      .then(async () => {
        try {
          const saved = await saveSetlist({
            id: targetId,
            name: snapshot.name.trim() || "Untitled Setlist",
            venue: snapshot.venue,
            gigDate: snapshot.gigDate,
            bandId: snapshot.bandId || null,
            notes: snapshot.notes,
            items: snapshot.items,
          });
          knownSignatureRef.current = `${saved.id}:${saved.version}:${saved.updatedAt}`;
          writeFailedRef.current = false;
          return true;
        } catch {
          writeFailedRef.current = true;
          notify(
            "Setlist save failed. Retry before entering Stage Mode.",
            "error",
          );
          return false;
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        }
      });

    writeQueueRef.current = queued;
    return queued;
  };

  const totals = useMemo(() => {
    let totalSongs = 0;
    let totalSec = 0;
    const setSubtotals: Array<{
      label: string;
      durationSec: number;
      count: number;
    }> = [];
    let current = { label: "Set 1", durationSec: 0, count: 0 };

    for (const item of items) {
      if (item.type === "section") {
        if (current.count > 0 || current.durationSec > 0) {
          setSubtotals.push(current);
        }
        current = {
          label: item.label,
          durationSec: item.durationSec ?? 0,
          count: 0,
        };
        totalSec += item.durationSec ?? 0;
      } else {
        totalSongs += 1;
        const dur = songMap.get(item.songId)?.durationSec ?? 0;
        totalSec += dur;
        current.durationSec += dur;
        current.count += 1;
      }
    }
    if (current.count > 0 || current.durationSec > 0) {
      setSubtotals.push(current);
    }

    return { totalSongs, totalSec, setSubtotals };
  }, [items, songMap]);

  if (!setlist) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center">
        <p className="text-slate-400 mb-4">Setlist not found.</p>
        <button
          onClick={() => navigate({ view: "setlists" })}
          className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
        >
          Back to Setlists
        </button>
      </div>
    );
  }

  const mutateItems = (updater: (current: SetlistItem[]) => SetlistItem[]) => {
    const nextItems = updater(draftRef.current.items);
    if (nextItems === draftRef.current.items) return;
    draftRef.current = { ...draftRef.current, items: nextItems };
    setItems(nextItems);
    void persist({ items: nextItems });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    mutateItems((curr) => {
      const oldIndex = curr.findIndex((i) => i.id === active.id);
      const newIndex = curr.findIndex((i) => i.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return curr;
      return arrayMove(curr, oldIndex, newIndex);
    });
  };

  const handleAddSong = (songId: string) => {
    let added = false;
    mutateItems((curr) => {
      if (curr.some((i) => i.type === "song" && i.songId === songId))
        return curr;
      added = true;
      return [
        ...curr,
        {
          id: generateId("item"),
          type: "song",
          songId,
        },
      ];
    });
    if (added) {
      notify(`Added "${songMap.get(songId)?.title ?? "Song"}"`, "success");
    }
  };

  const handleAddSection = () => {
    mutateItems((curr) => {
      const secCount = curr.filter((i) => i.type === "section").length;
      const nextItem: SetlistSectionItem = {
        id: generateId("sec"),
        type: "section",
        label: secCount === 0 ? "Set 1" : secCount === 1 ? "Set 2" : "Encore",
      };
      return [...curr, nextItem];
    });
  };

  const handleExportBundle = () => {
    const ids = new Set(
      items.filter((i) => i.type === "song").map((i) => i.songId),
    );
    const bundleSongs = songs.filter((s) => ids.has(s.id));
    const bundleBand = bandId ? bands.find((b) => b.id === bandId) : undefined;
    if (
      !window.confirm(
        bundleBand
          ? "Export this setlist and charts with the band roster, emails and invite code?"
          : "Export this setlist with its charts and notes?",
      )
    )
      return;
    const bundle = buildBundle({
      label: name,
      bands: bundleBand ? [bundleBand] : [],
      songs: bundleSongs,
      setlists: [
        {
          ...setlist,
          name,
          venue,
          gigDate,
          bandId: bandId || null,
          notes,
          items,
        },
      ],
    });
    downloadJsonFile(`${slugifyFilename(name)}.setlist.json`, bundle);
    notify("Exported .setlist.json bundle.", "success");
  };

  const handleCopyShareLink = async () => {
    if (
      !window.confirm(
        "Copy a link containing the setlist, charts and notes? Anyone with the link can read them. Band roster and preferences are excluded.",
      )
    )
      return;
    const ids = new Set(
      items.filter((i) => i.type === "song").map((i) => i.songId),
    );
    const bundleSongs = songs.filter((s) => ids.has(s.id));
    const bundle = buildBundle({
      label: name,
      songs: bundleSongs,
      setlists: [
        {
          ...setlist,
          name,
          venue,
          gigDate,
          bandId: bandId || null,
          notes,
          items,
        },
      ],
    });
    const url = encodeShareLink(bundle);
    if (url.length > 24000) {
      notify(
        "This setlist is too large for a URL link — use Export .setlist.json instead.",
        "info",
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      notify("Share link copied to clipboard!", "success");
    } catch {
      window.prompt("Copy this share link:", url);
    }
  };

  const pickerSongs = availablePoolSongs.filter((s) => {
    const q = normalizeForSearch(pickerQuery);
    if (!q) return true;
    return (
      normalizeForSearch(s.title).includes(q) ||
      normalizeForSearch(s.artist).includes(q) ||
      s.key.toLowerCase().includes(pickerQuery.trim().toLowerCase()) ||
      s.tags.some((t) => normalizeForSearch(t).includes(q))
    );
  });

  const launch = async (itemId?: string) => {
    if (
      pendingWritesRef.current === 0 &&
      !writeFailedRef.current &&
      !hasUnpersistedTextRef.current
    ) {
      navigate({ view: "stage-setlist", setlistId: setlist.id, itemId });
      return;
    }
    if (hasUnpersistedTextRef.current || writeFailedRef.current) {
      const ok = await persist();
      if (!ok) return;
    } else if (!(await writeQueueRef.current)) {
      const ok = await persist();
      if (!ok) return;
    }
    navigate({ view: "stage-setlist", setlistId: setlist.id, itemId });
  };
  const missingCount = items.filter(
    (row) => row.type === "song" && !songMap.has(row.songId),
  ).length;
  let runningSongIdx = 0;

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      {/* Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate({ view: "setlists" })}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#151c29] text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-white">
              {name || "Untitled Setlist"}
            </h1>
            <p className="text-xs text-slate-400">
              {totals.totalSongs} {totals.totalSongs === 1 ? "song" : "songs"}
              {settings.showDurations
                ? ` • ${formatDuration(totals.totalSec)}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMetadataExpanded((v) => !v)}
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-2.5 py-2 text-xs font-medium text-slate-300 cursor-pointer"
            title={metadataExpanded ? "Hide gig details" : "Show gig details"}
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
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          <button
            onClick={handleExportBundle}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          <button
            onClick={() => void handleCopyShareLink()}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </button>
          <button
            onClick={() => void launch()}
            disabled={totals.totalSongs === missingCount}
            className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-4 py-2 text-xs font-bold text-slate-950 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Stage Mode
          </button>
        </div>
      </div>

      {!!missingCount && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-300"
        >
          {missingCount} missing chart(s). Restore them from a backup or remove
          these rows before the show. Stage Mode skips unavailable charts.
        </p>
      )}

      {/* Print Header */}
      <div className="print-only mb-4 pb-3 border-b-2 border-slate-900">
        <h1 className="text-3xl font-bold text-slate-900">{name}</h1>
        <p className="text-sm text-slate-700 mt-1">
          {[
            venue,
            gigDate,
            `${totals.totalSongs} songs`,
            formatDuration(totals.totalSec),
          ]
            .filter(Boolean)
            .join(" • ")}
        </p>
        {notes && <p className="text-xs text-slate-600 mt-2 italic">{notes}</p>}
      </div>

      {/* Collapsible Gig Metadata Card */}
      {metadataExpanded && (
        <div className="no-print rounded-2xl border border-white/10 bg-[#121722] p-4 md:p-5 mb-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Setlist Name
              </label>
              <input
                value={name}
                onChange={(e) => {
                  const v = e.target.value;
                  setName(v);
                  draftRef.current = { ...draftRef.current, name: v };
                  hasUnpersistedTextRef.current = true;
                }}
                onBlur={() => void persist({ name: draftRef.current.name })}
                className="w-full rounded-lg border border-white/10 bg-[#181f2e] px-3 py-2 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Venue
              </label>
              <input
                value={venue}
                onChange={(e) => {
                  const v = e.target.value;
                  setVenue(v);
                  draftRef.current = { ...draftRef.current, venue: v };
                  hasUnpersistedTextRef.current = true;
                }}
                onBlur={() => void persist({ venue: draftRef.current.venue })}
                placeholder={settings.showHelperText ? "Venue name" : ""}
                className="w-full rounded-lg border border-white/10 bg-[#181f2e] px-3 py-2 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Gig Date
              </label>
              <input
                type="date"
                value={gigDate}
                onChange={(e) => {
                  const v = e.target.value;
                  setGigDate(v);
                  draftRef.current = { ...draftRef.current, gigDate: v };
                  void persist({ gigDate: v });
                }}
                className="w-full rounded-lg border border-white/10 bg-[#181f2e] px-3 py-2 text-sm text-white focus:border-amber-400/60 focus:outline-none"
              />
            </div>
            {settings.showWorkspaceSwitcher && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Band / Workspace
                </label>
                <select
                  value={bandId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setBandId(v);
                    draftRef.current = { ...draftRef.current, bandId: v };
                    void persist({ bandId: v });
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#181f2e] px-3 py-2 text-sm text-slate-200 focus:border-amber-400/60 focus:outline-none"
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
          </div>

          {settings.showGigAndSongNotes && (
            <textarea
              value={notes}
              onChange={(e) => {
                const v = e.target.value;
                setNotes(v);
                draftRef.current = { ...draftRef.current, notes: v };
                hasUnpersistedTextRef.current = true;
              }}
              onBlur={() => void persist({ notes: draftRef.current.notes })}
              rows={2}
              placeholder={
                settings.showHelperText
                  ? "Gig notes (load-in time, PA details, special cues...)"
                  : "Notes"
              }
              className="mt-3 w-full rounded-lg border border-white/10 bg-[#181f2e] px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none resize-none"
            />
          )}

          {/* Set subtotals bar */}
          {settings.showDurations && totals.setSubtotals.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/8 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Runtime:</span>
              {totals.setSubtotals.map((sub, i) => (
                <span
                  key={i}
                  className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300"
                >
                  {sub.label}:{" "}
                  <strong className="text-white">
                    {formatDuration(sub.durationSec)}
                  </strong>{" "}
                  <span className="text-slate-500">({sub.count})</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Controls */}
      <div className="no-print flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {settings.showHelperText
            ? "Running Order (drag to reorder)"
            : "Setlist"}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={handleAddSection}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151c29] hover:bg-[#1c2536] px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <SplitSquareVertical className="h-3.5 w-3.5" />
            Add Break
          </button>
          <button
            onClick={() => setPickerOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Song ({availablePoolSongs.length})
          </button>
        </div>
      </div>

      {/* Sortable Items */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={items.map((i) => i.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-2">
            {items.map((item, idx) => {
              const currentSongIndex = runningSongIdx;
              if (item.type === "song") runningSongIdx += 1;
              return (
                <SortableSetlistRow
                  key={item.id}
                  item={item}
                  songIndex={currentSongIndex}
                  song={
                    item.type === "song" ? songMap.get(item.songId) : undefined
                  }
                  settings={settings}
                  expanded={expandedId === item.id}
                  onToggleExpand={() =>
                    setExpandedId((prev) => (prev === item.id ? null : item.id))
                  }
                  onLaunchSong={() => void launch(item.id)}
                  isFirst={idx === 0}
                  isLast={idx === items.length - 1}
                  onMoveUp={() =>
                    mutateItems((curr) => {
                      const pos = curr.findIndex((i) => i.id === item.id);
                      return pos > 0 ? arrayMove(curr, pos, pos - 1) : curr;
                    })
                  }
                  onMoveDown={() =>
                    mutateItems((curr) => {
                      const pos = curr.findIndex((i) => i.id === item.id);
                      return pos >= 0 && pos < curr.length - 1
                        ? arrayMove(curr, pos, pos + 1)
                        : curr;
                    })
                  }
                  onRemove={() =>
                    mutateItems((curr) => curr.filter((i) => i.id !== item.id))
                  }
                  onUpdateSongItem={(patchOrUpdater) =>
                    mutateItems((curr) =>
                      curr.map((i) => {
                        if (i.id !== item.id || i.type !== "song") return i;
                        const patch =
                          typeof patchOrUpdater === "function"
                            ? patchOrUpdater(i)
                            : patchOrUpdater;
                        return { ...i, ...patch };
                      }),
                    )
                  }
                  onUpdateSection={(patch) =>
                    mutateItems((curr) =>
                      curr.map((i) =>
                        i.id === item.id && i.type === "section"
                          ? { ...i, ...patch }
                          : i,
                      ),
                    )
                  }
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>

      {items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm text-slate-400">
          {settings.showHelperText
            ? "This setlist is empty. Click Add Song to build your show order."
            : "No songs in setlist."}
        </div>
      )}

      {/* Song Picker Modal (Excludes Already-Added Songs!) */}
      {pickerOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-white/12 bg-[#121722] shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
              <div>
                <h2 className="text-base font-bold text-white">
                  Add Songs to Setlist
                </h2>
                <p className="text-xs text-slate-400">
                  {availablePoolSongs.length} remaining in pool
                </p>
              </div>
              <button
                onClick={() => setPickerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 border-b border-white/8">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder={
                    settings.showHelperText
                      ? "Search available songs by title, artist, key, or tag..."
                      : "Search..."
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#181f2e] pl-9 pr-3 py-2 text-sm text-white focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {availablePoolSongs.length === 0 ? (
                <div className="py-10 px-4 text-center text-sm text-slate-400">
                  All songs from your library have already been added to this
                  setlist.
                </div>
              ) : pickerSongs.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No remaining songs match your search.
                </div>
              ) : (
                pickerSongs.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleAddSong(s.id)}
                    className="w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left hover:bg-white/6 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">
                        {s.title}
                      </div>
                      {(settings.showArtistNames || settings.showDurations) && (
                        <div className="text-xs text-slate-400 truncate">
                          {[
                            settings.showArtistNames
                              ? s.artist || "Unknown"
                              : "",
                            settings.showDurations
                              ? formatDuration(s.durationSec)
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-3">
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                        {s.key}
                      </span>
                      <Plus className="h-4 w-4 text-amber-400" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
