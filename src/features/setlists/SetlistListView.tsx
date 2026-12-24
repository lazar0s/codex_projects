import { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Copy,
  Download,
  ListMusic,
  MapPin,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  duplicateSetlist,
  saveSetlist,
  softDeleteSetlist,
} from '../../db/repository';
import {
  formatDuration,
  formatShortDate,
  slugifyFilename,
} from '../../lib/chordpro/format';
import { buildBundle, downloadJsonFile } from '../../sync/bundleSync';
import type { AppSettings, Band, Setlist, Song } from '../../types/models';
import type { Route } from '../../hooks/useHashRoute';

interface SetlistListViewProps {
  setlists: Setlist[];
  songs: Song[];
  bands: Band[];
  settings: AppSettings;
  navigate: (route: Route) => void;
  notify: (text: string, tone?: 'success' | 'info' | 'error') => void;
}

export function SetlistListView({
  setlists,
  songs,
  bands,
  settings,
  navigate,
  notify,
}: SetlistListViewProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [gigDate, setGigDate] = useState('');

  const activeBandFilter = settings.activeBandFilter;
  const songMap = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const bandMap = useMemo(() => new Map(bands.map((b) => [b.id, b])), [bands]);

  const filteredSetlists = useMemo(() => {
    const list =
      activeBandFilter === 'all'
        ? setlists
        : activeBandFilter === 'personal'
          ? setlists.filter((sl) => !sl.bandId)
          : setlists.filter((sl) => sl.bandId === activeBandFilter);

    return [...list].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [setlists, activeBandFilter]);

  const computeStats = (setlist: Setlist) => {
    let songCount = 0;
    let totalSec = 0;
    for (const item of setlist.items) {
      if (item.type === 'song') {
        songCount += 1;
        const song = songMap.get(item.songId);
        if (song) totalSec += song.durationSec;
      } else if (item.durationSec) {
        totalSec += item.durationSec;
      }
    }
    return { songCount, totalSec };
  };

  const handleCreate = async () => {
    const defaultBand =
      activeBandFilter !== 'all' && activeBandFilter !== 'personal'
        ? activeBandFilter
        : null;
    const created = await saveSetlist({
      bandId: defaultBand,
      name: name.trim() || 'New Setlist',
      venue: venue.trim(),
      gigDate,
      notes: '',
      items: [{ id: `item-${Date.now()}`, type: 'section', label: 'Set 1' }],
    });
    setCreating(false);
    setName('');
    setVenue('');
    setGigDate('');
    notify(`Created "${created.name}".`, 'success');
    navigate({ view: 'setlist-detail', setlistId: created.id });
  };

  const handleExportSetlist = (setlist: Setlist) => {
    const ids = new Set(
      setlist.items.filter((i) => i.type === 'song').map((i) => i.songId),
    );
    const includedSongs = songs.filter((s) => ids.has(s.id));
    const includedBand = setlist.bandId ? bandMap.get(setlist.bandId) : undefined;
    const bundle = buildBundle({
      label: setlist.name,
      bands: includedBand ? [includedBand] : [],
      songs: includedSongs,
      setlists: [setlist],
    });
    downloadJsonFile(`${slugifyFilename(setlist.name)}.setlist.json`, bundle);
    notify(`Exported "${setlist.name}" bundle.`, 'success');
  };

  const handleDeleteSetlist = async (setlist: Setlist) => {
    if (
      settings.confirmBeforeDelete &&
      !window.confirm(`Delete "${setlist.name}"?`)
    ) {
      return;
    }
    await softDeleteSetlist(setlist.id);
    notify(`Deleted "${setlist.name}".`, 'info');
  };

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Setlists</h1>
          {settings.showHelperText && (
            <p className="text-sm text-slate-400 mt-0.5">
              Organize gig orders, set breaks, per-gig key overrides, and launch straight into Stage Mode.
            </p>
          )}
        </div>
        <button
          onClick={() => setCreating((v) => !v)}
          className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Setlist
        </button>
      </div>

      {/* Inline Create Form */}
      {creating && (
        <div className="mb-6 rounded-2xl border border-amber-400/30 bg-[#121722] p-5">
          <h2 className="text-sm font-bold text-white mb-3">Create New Setlist</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                settings.showHelperText
                  ? 'Setlist name (e.g. Saturday Acoustic Gig)'
                  : 'Setlist name'
              }
              className="rounded-xl border border-white/10 bg-[#181f2e] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
            <input
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Venue"
              className="rounded-xl border border-white/10 bg-[#181f2e] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
            <input
              type="date"
              value={gigDate}
              onChange={(e) => setGigDate(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#181f2e] px-3.5 py-2 text-sm text-white focus:border-amber-400/60 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setCreating(false)}
              className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleCreate()}
              className="rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
            >
              Create &amp; Open
            </button>
          </div>
        </div>
      )}

      {filteredSetlists.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#121722] p-10 text-center">
          <ListMusic className="h-9 w-9 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-white">No setlists yet</h3>
          {settings.showHelperText && (
            <p className="text-sm text-slate-400 mt-1 mb-5">
              Create your first gig setlist and start dragging songs into order.
            </p>
          )}
          <button
            onClick={() => setCreating(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Setlist
          </button>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 md:grid-cols-2 ${
            settings.compactCards ? 'gap-2.5' : 'gap-4'
          }`}
        >
          {filteredSetlists.map((setlist) => {
            const { songCount, totalSec } = computeStats(setlist);
            const band = setlist.bandId ? bandMap.get(setlist.bandId) : undefined;
            const showMeta =
              Boolean(setlist.venue) ||
              Boolean(setlist.gigDate) ||
              settings.showDurations;

            return (
              <div
                key={setlist.id}
                className={`group flex flex-col rounded-2xl border border-white/10 bg-[#121722] hover:border-amber-400/40 transition-all ${
                  settings.compactCards ? 'p-3.5' : 'p-5'
                }`}
              >
                <button
                  onClick={() =>
                    navigate({ view: 'setlist-detail', setlistId: setlist.id })
                  }
                  className="text-left flex-1 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold text-white group-hover:text-amber-300 transition-colors truncate">
                        {setlist.name}
                      </h2>
                      {settings.showWorkspaceSwitcher && band && !settings.compactCards && (
                        <span className="inline-block mt-1 rounded-md bg-white/6 px-2 py-0.5 text-[11px] text-slate-300">
                          {band.name}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 rounded-xl bg-amber-500/12 border border-amber-400/25 px-3 py-1 text-xs font-semibold text-amber-300">
                      {songCount} {songCount === 1 ? 'song' : 'songs'}
                    </span>
                  </div>

                  {showMeta && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mt-2.5">
                      {setlist.venue && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-500" />
                          {setlist.venue}
                        </span>
                      )}
                      {setlist.gigDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-500" />
                          {formatShortDate(setlist.gigDate)}
                        </span>
                      )}
                      {settings.showDurations && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-slate-500" />
                          {formatDuration(totalSec)}
                        </span>
                      )}
                    </div>
                  )}

                  {settings.showGigAndSongNotes && setlist.notes && !settings.compactCards && (
                    <p className="text-xs text-slate-400 mt-3 line-clamp-2">
                      {setlist.notes}
                    </p>
                  )}
                </button>

                <div
                  className={`${
                    settings.compactCards ? 'mt-3 pt-2.5' : 'mt-5 pt-3'
                  } border-t border-white/8 flex items-center justify-between gap-2`}
                >
                  <button
                    onClick={() =>
                      navigate({
                        view: 'stage-setlist',
                        setlistId: setlist.id,
                        index: 0,
                      })
                    }
                    disabled={songCount === 0}
                    className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 px-4 py-2 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Stage Mode
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleExportSetlist(setlist)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white/8 hover:text-white cursor-pointer"
                      title="Export .setlist.json bundle"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      onClick={async () => {
                        await duplicateSetlist(setlist.id);
                        notify(`Duplicated "${setlist.name}".`, 'success');
                      }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white/8 hover:text-white cursor-pointer"
                      title="Duplicate setlist"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => void handleDeleteSetlist(setlist)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                      title="Delete setlist"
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
    </div>
  );
}
