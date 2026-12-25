import { searchableLyrics } from "../../lib/chordpro/parser";
import { headerConflicts } from "../../lib/chordpro/converter";
import { useDeleteItem } from "../../components/DeleteProvider";
import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  Clock,
  Copy,
  Download,
  Layers,
  Music2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { LyricsApplyPayload } from "../../components/LyricsFetcherModal";
import {
  exportSongToChordPro,
  parseImportedChordProFile,
} from "../../lib/chordpro/converter";
import { formatDuration, slugifyFilename } from "../../lib/chordpro/format";
import { normalizeForSearch } from "../../lib/greekText";
import { duplicateSong, saveSong } from "../../db/repository";
import type { AppSettings, Band, Song } from "../../types/models";
import type { Route } from "../../hooks/useHashRoute";

const BatchLyricsModal = lazy(() =>
  import("../../components/BatchLyricsModal").then((m) => ({
    default: m.BatchLyricsModal,
  })),
);
const LyricsFetcherModal = lazy(() =>
  import("../../components/LyricsFetcherModal").then((m) => ({
    default: m.LyricsFetcherModal,
  })),
);

interface SongLibraryViewProps {
  songs: Song[];
  bands: Band[];
  settings: AppSettings;
  navigate: (route: Route) => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

type SortKey = "title" | "artist" | "key" | "tempo" | "updatedAt";

export function SongLibraryView({
  songs,
  bands,
  settings,
  navigate,
  notify,
}: SongLibraryViewProps) {
  const deleteItem = useDeleteItem();
  const [query, setQuery] = useState("");
  const [keyFilter, setKeyFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortKey>("title");
  const [dragOver, setDragOver] = useState(false);
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBandFilter = settings.activeBandFilter;
  const bandMap = useMemo(() => new Map(bands.map((b) => [b.id, b])), [bands]);

  const workspaceSongs = useMemo(() => {
    if (activeBandFilter === "all") return songs;
    if (activeBandFilter === "personal") return songs.filter((s) => !s.bandId);
    return songs.filter((s) => s.bandId === activeBandFilter);
  }, [songs, activeBandFilter]);

  const availableKeys = useMemo(
    () =>
      Array.from(
        new Set(workspaceSongs.map((s) => s.key).filter(Boolean)),
      ).sort(),
    [workspaceSongs],
  );

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    workspaceSongs.forEach((s) => s.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [workspaceSongs]);

  const lyricCacheRef = useRef<
    Map<string, { updatedAt: string; text: string }>
  >(new Map());

  const filteredSongs = useMemo(() => {
    const q = normalizeForSearch(query);
    const cache = lyricCacheRef.current;

    if (cache.size > songs.length * 2 + 16) {
      const liveIds = new Set(songs.map((s) => s.id));
      for (const id of cache.keys()) {
        if (!liveIds.has(id)) cache.delete(id);
      }
    }

    const getNormalizedLyrics = (song: Song): string => {
      const cached = cache.get(song.id);
      if (cached && cached.updatedAt === song.updatedAt) {
        return cached.text;
      }
      const text = normalizeForSearch(searchableLyrics(song.content));
      cache.set(song.id, { updatedAt: song.updatedAt, text });
      return text;
    };

    return workspaceSongs
      .filter((song) => {
        if (keyFilter !== "all" && song.key !== keyFilter) return false;
        if (
          settings.showSongTags &&
          tagFilter !== "all" &&
          !song.tags.includes(tagFilter)
        ) {
          return false;
        }
        if (!q) return true;
        return (
          normalizeForSearch(song.title).includes(q) ||
          normalizeForSearch(song.artist).includes(q) ||
          song.tags.some((t) => normalizeForSearch(t).includes(q)) ||
          getNormalizedLyrics(song).includes(q)
        );
      })
      .sort((a, b) => {
        switch (sortBy) {
          case "artist":
            return (
              a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title)
            );
          case "key":
            return a.key.localeCompare(b.key) || a.title.localeCompare(b.title);
          case "tempo":
            return (b.tempo ?? 0) - (a.tempo ?? 0);
          case "updatedAt":
            return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
          default:
            return a.title.localeCompare(b.title);
        }
      });
  }, [
    workspaceSongs,
    songs,
    query,
    keyFilter,
    tagFilter,
    sortBy,
    settings.showSongTags,
  ]);

  const handleCreateSong = () => {
    navigate({ view: "song-new" });
  };

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const defaultBand =
      activeBandFilter !== "all" && activeBandFilter !== "personal"
        ? activeBandFilter
        : null;
    let importedCount = 0;
    let lastId: string | null = null;

    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        const payload = parseImportedChordProFile(file.name, text);
        const saved = await saveSong({
          ...payload,
          bandId: defaultBand,
        });
        importedCount += 1;
        lastId = saved.id;
      } catch {
        notify(`Could not import "${file.name}".`, "error");
      }
    }

    if (importedCount > 0) {
      notify(
        `Imported ${importedCount} song${importedCount > 1 ? "s" : ""}.`,
        "success",
      );
      if (importedCount === 1 && lastId) {
        navigate({ view: "song-edit", songId: lastId, isNew: true });
      }
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    void handleImportFiles(e.dataTransfer.files);
  };

  const handleExportSong = (song: Song) => {
    const conflicting = headerConflicts(song);
    if (
      conflicting.length &&
      !window.confirm(
        "Chart and library differ for " +
          conflicting.join(", ") +
          ". Export the library values?",
      )
    )
      return;
    const text = exportSongToChordPro(song);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyFilename(song.title)}.cho`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(`Exported "${song.title}.cho"`, "success");
  };

  const handleCreateFromFetchedLyrics = async (payload: LyricsApplyPayload) => {
    const defaultBand =
      activeBandFilter !== "all" && activeBandFilter !== "personal"
        ? activeBandFilter
        : null;
    const created = await saveSong({
      bandId: defaultBand,
      title: payload.title || "Untitled Song",
      artist: payload.artist || "",
      key: "Am",
      capo: 0,
      tempo: null,
      timeSignature: "4/4",
      durationSec: payload.durationSec || 210,
      tags: [],
      notes: payload.creditsNote || "",
      defaultScrollSpeed: 1.0,
      syncedLyrics: payload.syncedLyrics,
      content: payload.chordPro,
    });
    notify(`Created "${created.title}" from fetched lyrics.`, "success");
    navigate({ view: "song-edit", songId: created.id, isNew: true });
  };

  const handleDeleteSong = (song: Song) => deleteItem("song", song, song.title);

  return (
    <div
      className="mx-auto max-w-6xl p-4 md:p-8"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Song Library
          </h1>
          {settings.showHelperText && (
            <p className="text-sm text-slate-400 mt-0.5">
              {filteredSongs.length} of {workspaceSongs.length} ChordPro songs •
              Drag &amp; drop <code>.cho</code> / <code>.pro</code> /{" "}
              <code>.txt</code> to import
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".cho,.chopro,.pro,.crd,.txt"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleImportFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            onClick={() => setBatchModalOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 hover:bg-amber-500/22 px-3.5 py-2 text-sm font-semibold text-amber-300 transition-colors cursor-pointer"
            title="Fetch lyrics for multiple song titles at once"
          >
            <Layers className="h-4 w-4" />
            Batch Fetch
          </button>
          <button
            onClick={() => setLyricsModalOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#151c29] hover:bg-[#1b2435] px-3.5 py-2 text-sm font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Fetch Lyrics
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#151c29] hover:bg-[#1b2435] px-3.5 py-2 text-sm font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Import
          </button>
          <button
            onClick={handleCreateSong}
            className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Song
          </button>
        </div>
      </div>

      {/* Drop overlay */}
      {dragOver && (
        <div className="mb-5 rounded-2xl border-2 border-dashed border-amber-400/70 bg-amber-500/10 p-8 text-center">
          <Upload className="h-7 w-7 text-amber-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-amber-200">
            Drop ChordPro or chords-over-lyrics files to import
          </p>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              settings.showHelperText
                ? "Search title, artist, lyrics, or tags..."
                : "Search..."
            }
            className="w-full rounded-xl border border-white/10 bg-[#121722] pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
        </div>
        <select
          value={keyFilter}
          onChange={(e) => setKeyFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#121722] px-3.5 py-2.5 text-sm text-slate-200 focus:border-amber-400/60 focus:outline-none"
        >
          <option value="all">All Keys</option>
          {availableKeys.map((k) => (
            <option key={k} value={k}>
              Key of {k}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-xl border border-white/10 bg-[#121722] px-3.5 py-2.5 text-sm text-slate-200 focus:border-amber-400/60 focus:outline-none"
        >
          <option value="title">Sort: Title</option>
          <option value="artist">Sort: Artist</option>
          <option value="key">Sort: Key</option>
          <option value="tempo">Sort: BPM</option>
          <option value="updatedAt">Sort: Recently Edited</option>
        </select>
      </div>

      {/* Tag Chips */}
      {settings.showSongTags && availableTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <button
            onClick={() => setTagFilter("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
              tagFilter === "all"
                ? "bg-amber-500 text-slate-950"
                : "bg-white/6 text-slate-300 hover:bg-white/10"
            }`}
          >
            All Tags
          </button>
          {availableTags.map((tag) => (
            <button
              key={tag}
              onClick={() => setTagFilter(tagFilter === tag ? "all" : tag)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                tagFilter === tag
                  ? "bg-amber-500 text-slate-950"
                  : "bg-white/6 text-slate-300 hover:bg-white/10"
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Song Grid */}
      {filteredSongs.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#121722] p-10 text-center">
          <Music2 className="h-9 w-9 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-white">No songs found</h3>
          {settings.showHelperText && (
            <p className="text-sm text-slate-400 mt-1 mb-5">
              Create a new ChordPro chart or import your existing chord sheets.
            </p>
          )}
          <button
            onClick={handleCreateSong}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Song
          </button>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 ${
            settings.compactCards ? "gap-2.5" : "gap-4"
          }`}
        >
          {filteredSongs.map((song) => {
            const band = song.bandId ? bandMap.get(song.bandId) : undefined;
            const showMetaRow =
              song.capo > 0 ||
              (settings.showTempoAndTimeSig &&
                (song.tempo || song.timeSignature)) ||
              settings.showDurations;

            return (
              <div
                key={song.id}
                className={`group flex flex-col rounded-2xl border border-white/10 bg-[#121722] hover:border-amber-400/40 transition-all ${
                  settings.compactCards ? "p-3.5" : "p-5"
                }`}
              >
                <button
                  onClick={() =>
                    navigate({ view: "song-edit", songId: song.id })
                  }
                  className="text-left flex-1 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-white truncate group-hover:text-amber-300 transition-colors">
                        {song.title}
                      </h3>
                      {settings.showArtistNames && song.artist && (
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {song.artist}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-lg bg-amber-500/15 border border-amber-400/25 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
                      {song.key || "—"}
                    </span>
                  </div>

                  {showMetaRow && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 mt-2.5">
                      {song.capo > 0 && (
                        <span className="text-sky-300 font-medium">
                          Capo {song.capo}
                        </span>
                      )}
                      {settings.showTempoAndTimeSig && song.tempo && (
                        <span>{song.tempo} BPM</span>
                      )}
                      {settings.showTempoAndTimeSig && song.timeSignature && (
                        <span>{song.timeSignature}</span>
                      )}
                      {settings.showDurations && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDuration(song.durationSec)}
                        </span>
                      )}
                    </div>
                  )}

                  {settings.showSongTags &&
                    song.tags.length > 0 &&
                    !settings.compactCards && (
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {song.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-slate-400"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                  {settings.showWorkspaceSwitcher &&
                    band &&
                    !settings.compactCards && (
                      <div className="text-[11px] text-slate-500 mt-2.5 truncate">
                        {band.name}
                      </div>
                    )}
                </button>

                <div
                  className={`${
                    settings.compactCards ? "mt-2.5 pt-2" : "mt-4 pt-3"
                  } border-t border-white/8 flex items-center justify-between gap-2`}
                >
                  <button
                    onClick={() =>
                      navigate({ view: "stage-song", songId: song.id })
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500 hover:text-slate-950 text-amber-300 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Stage
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleExportSong(song)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white cursor-pointer"
                      title="Export .cho"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      onClick={async () => {
                        await duplicateSong(song.id);
                        notify(`Duplicated "${song.title}".`, "success");
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white cursor-pointer"
                      title="Duplicate song"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => void handleDeleteSong(song)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                      title="Delete song"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Suspense fallback={null}>
        {lyricsModalOpen && (
          <LyricsFetcherModal
            mode="create"
            showHelperText={settings.showHelperText}
            lyricsProxyUrl={settings.lyricsProxyUrl}
            onApply={handleCreateFromFetchedLyrics}
            onSwitchToBatch={() => {
              setLyricsModalOpen(false);
              setBatchModalOpen(true);
            }}
            onClose={() => setLyricsModalOpen(false)}
            notify={notify}
          />
        )}

        {batchModalOpen && (
          <BatchLyricsModal
            existingSongs={songs}
            settings={settings}
            onClose={() => setBatchModalOpen(false)}
            navigate={navigate}
            notify={notify}
          />
        )}
      </Suspense>
    </div>
  );
}
