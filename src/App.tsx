import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/database';
import { seedDatabaseIfEmpty } from './db/seed';
import { updateSettings } from './db/repository';
import { Layout } from './components/Layout';
import { ShareImportModal } from './components/ShareImportModal';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { useHashRoute } from './hooks/useHashRoute';
import { SongLibraryView } from './features/songs/SongLibraryView';
import { SongEditorView } from './features/songs/SongEditorView';
import { SetlistListView } from './features/setlists/SetlistListView';
import { SetlistDetailView } from './features/setlists/SetlistDetailView';
import { StageView } from './features/stage/StageView';
import { BandSyncView } from './features/sync/BandSyncView';
import { SettingsView } from './features/settings/SettingsView';
import { applyThemeToDocument } from './lib/theme';
import { decodeShareLink, importBundleIntoDb } from './sync/bundleSync';
import type { BandShareBundle } from './sync/types';
import {
  DEFAULT_PEDAL_MAPPING,
  DEFAULT_SETTINGS,
  type AppSettings,
} from './types/models';

export default function App() {
  const [ready, setReady] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingImportBundle, setPendingImportBundle] = useState<BandShareBundle | null>(
    null,
  );

  const { route, sharePayload, navigate, clearSharePayload } = useHashRoute();

  const rawSongs = useLiveQuery(() => db.songs.toArray(), [], []);
  const rawSetlists = useLiveQuery(() => db.setlists.toArray(), [], []);
  const rawBands = useLiveQuery(() => db.bands.toArray(), [], []);
  const outbox = useLiveQuery(() => db.syncOutbox.toArray(), [], []);
  const settingsRecord = useLiveQuery(() => db.settings.get('singleton'), []);

  // Safely merge with DEFAULT_SETTINGS so upgraded IndexedDB records get all new fields
  const settings = useMemo<AppSettings>(
    () => ({
      ...DEFAULT_SETTINGS,
      ...settingsRecord,
      pedalMapping: {
        ...DEFAULT_PEDAL_MAPPING,
        ...settingsRecord?.pedalMapping,
      },
    }),
    [settingsRecord],
  );

  const showToastPopupsRef = useRef(settings.showToastPopups);
  useEffect(() => {
    showToastPopupsRef.current = settings.showToastPopups;
    if (!settings.showToastPopups) {
      setToasts([]);
    }
  }, [settings.showToastPopups]);

  useEffect(() => {
    applyThemeToDocument(settings);
  }, [settings]);

  const notify = useCallback(
    (text: string, tone: 'success' | 'info' | 'error' = 'info') => {
      if (!showToastPopupsRef.current) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    seedDatabaseIfEmpty()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((err) => {
        console.error('Failed to initialize IndexedDB:', err);
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!sharePayload) return;
    try {
      const bundle = decodeShareLink(sharePayload);
      setPendingImportBundle(bundle);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid share link.', 'error');
      clearSharePayload();
    }
  }, [sharePayload, notify, clearSharePayload]);

  const songs = useMemo(() => rawSongs.filter((s) => s.deletedAt === null), [rawSongs]);
  const setlists = useMemo(
    () => rawSetlists.filter((sl) => sl.deletedAt === null),
    [rawSetlists],
  );
  const bands = useMemo(() => rawBands.filter((b) => b.deletedAt === null), [rawBands]);

  const quickStageSetlistId = useMemo(() => {
    const withSongs = setlists.find((sl) =>
      sl.items.some((item) => item.type === 'song'),
    );
    return withSongs?.id ?? null;
  }, [setlists]);

  const handleImportBundle = async (mode: 'merge' | 'copy') => {
    if (!pendingImportBundle) return;
    try {
      const summary = await importBundleIntoDb(pendingImportBundle, mode);
      notify(
        `Imported: ${summary.songsAdded + summary.songsUpdated} song(s), ${
          summary.setlistsAdded + summary.setlistsUpdated
        } setlist(s).`,
        'success',
      );
      setPendingImportBundle(null);
      clearSharePayload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to import bundle.', 'error');
    }
  };

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0b0e14] text-slate-300">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
          {settings.showHelperText && (
            <p className="text-sm">Loading Setlist Studio...</p>
          )}
        </div>
      </div>
    );
  }

  // Fullscreen Stage Mode bypasses app shell
  if (route.view === 'stage-setlist') {
    const setlist = setlists.find((sl) => sl.id === route.setlistId);
    return (
      <>
        <StageView
          mode="setlist"
          setlist={setlist}
          songIndex={route.index}
          songs={songs}
          settings={settings}
          navigate={navigate}
          notify={notify}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  if (route.view === 'stage-song') {
    const song = songs.find((s) => s.id === route.songId);
    return (
      <>
        <StageView
          mode="song"
          singleSong={song}
          songs={songs}
          settings={settings}
          navigate={navigate}
          notify={notify}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  return (
    <>
      <Layout
        route={route}
        navigate={navigate}
        bands={bands}
        settings={settings}
        onChangeBandFilter={(filter) => void updateSettings({ activeBandFilter: filter })}
        pendingSyncCount={outbox.length}
        isOnline={isOnline}
        quickStageSetlistId={quickStageSetlistId}
      >
        {route.view === 'songs' && (
          <SongLibraryView
            songs={songs}
            bands={bands}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        )}

        {route.view === 'song-new' && (
          <SongEditorView
            song={undefined}
            isNewDraft
            bands={bands}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        )}

        {route.view === 'song-edit' && (
          <SongEditorView
            song={songs.find((s) => s.id === route.songId)}
            isNewlyCreated={route.isNew}
            bands={bands}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        )}

        {route.view === 'setlists' && (
          <SetlistListView
            setlists={setlists}
            songs={songs}
            bands={bands}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        )}

        {route.view === 'setlist-detail' && (
          <SetlistDetailView
            setlist={setlists.find((sl) => sl.id === route.setlistId)}
            songs={songs}
            bands={bands}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        )}

        {route.view === 'sync' && (
          <BandSyncView
            bands={bands}
            songs={songs}
            setlists={setlists}
            outbox={outbox}
            settings={settings}
            onRequestImportBundle={(b) => setPendingImportBundle(b)}
            notify={notify}
          />
        )}

        {route.view === 'settings' && (
          <SettingsView settings={settings} notify={notify} />
        )}
      </Layout>

      {pendingImportBundle && (
        <ShareImportModal
          bundle={pendingImportBundle}
          onImport={handleImportBundle}
          onCancel={() => {
            setPendingImportBundle(null);
            clearSharePayload();
          }}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
