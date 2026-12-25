import { DeleteProvider } from "./components/DeleteProvider";
import {
  checkpoint,
  playableQueue,
  readSession,
  resolveSession,
  type Session,
} from "./lib/performance";
import type { Route } from "./hooks/useHashRoute";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db/database";
import { seedDatabaseIfEmpty } from "./db/seed";
import { updateSettings } from "./db/repository";
import { Layout } from "./components/Layout";
import { ToastContainer, type ToastMessage } from "./components/Toast";
import { useHashRoute } from "./hooks/useHashRoute";
import { SongLibraryView } from "./features/songs/SongLibraryView";
import { SetlistListView } from "./features/setlists/SetlistListView";
import { applyThemeToDocument } from "./lib/theme";
import { decodeShareLink, importBundleIntoDb } from "./sync/bundleSync";
import type { BandShareBundle } from "./sync/types";
import {
  DEFAULT_PEDAL_MAPPING,
  DEFAULT_SETTINGS,
  type AppSettings,
} from "./types/models";

const SongEditorView = lazy(() =>
  import("./features/songs/SongEditorView").then((m) => ({
    default: m.SongEditorView,
  })),
);
const SetlistDetailView = lazy(() =>
  import("./features/setlists/SetlistDetailView").then((m) => ({
    default: m.SetlistDetailView,
  })),
);
const StageView = lazy(() =>
  import("./features/stage/StageView").then((m) => ({
    default: m.StageView,
  })),
);
const BandSyncView = lazy(() =>
  import("./features/sync/BandSyncView").then((m) => ({
    default: m.BandSyncView,
  })),
);
const SettingsView = lazy(() =>
  import("./features/settings/SettingsView").then((m) => ({
    default: m.SettingsView,
  })),
);
const ShareImportModal = lazy(() =>
  import("./components/ShareImportModal").then((m) => ({
    default: m.ShareImportModal,
  })),
);

export default function App() {
  const [startingError, setStartingError] = useState(false);
  const initialHash = useRef(window.location.hash);
  const [offer, setOffer] = useState(() => {
    const saved = readSession();
    const hash = window.location.hash;
    if (!hash || hash === "#/" || hash === "#/setlists") return saved;
    if (!saved || !hash.startsWith("#/stage/")) return null;
    const url = new URL(hash.slice(1), location.origin);
    return (
      saved.itemId
        ? url.searchParams.get("itemId") === saved.itemId &&
          url.pathname ===
            "/stage/setlist/" + encodeURIComponent(saved.setlistId ?? "")
        : url.pathname === "/stage/song/" + encodeURIComponent(saved.songId)
    )
      ? saved
      : null;
  });
  const [recovery, setRecovery] = useState<Session>();
  const [ready, setReady] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingImportBundle, setPendingImportBundle] =
    useState<BandShareBundle | null>(null);

  const editorDirtyRef = useRef(false);
  const handleEditorDirtyChange = useCallback((isDirty: boolean) => {
    editorDirtyRef.current = isDirty;
  }, []);
  const confirmLeaveDirtyEditor = useCallback(() => {
    if (!editorDirtyRef.current) return true;
    const ok = window.confirm(
      "You have unsaved song changes. Discard them and leave the editor?",
    );
    if (ok) {
      editorDirtyRef.current = false;
    }
    return ok;
  }, []);

  const {
    route,
    sharePayload,
    navigate: changeRoute,
    clearSharePayload,
  } = useHashRoute(confirmLeaveDirtyEditor);

  const loadedSongs = useLiveQuery(() => db.songs.toArray(), []);
  const rawSongs = loadedSongs ?? [];
  const loadedSetlists = useLiveQuery(() => db.setlists.toArray(), []);
  const rawSetlists = loadedSetlists ?? [];
  const loadedBands = useLiveQuery(() => db.bands.toArray(), []);
  const rawBands = loadedBands ?? [];
  const outbox = useLiveQuery(() => db.syncOutbox.toArray(), [], []);
  const settingsRecord = useLiveQuery(
    async () => (await db.settings.get("singleton")) ?? null,
    [],
  );

  // Safely merge with DEFAULT_SETTINGS so upgraded IndexedDB records get all new fields
  const settings = useMemo<AppSettings>(
    () => ({
      ...DEFAULT_SETTINGS,
      ...(settingsRecord ?? {}),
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
      setToasts((prev) => prev.filter((t) => t.tone === "error"));
    }
  }, [settings.showToastPopups]);

  useEffect(() => {
    applyThemeToDocument(settings);
  }, [settings]);

  const notify = useCallback(
    (text: string, tone: "success" | "info" | "error" = "info") => {
      if (!showToastPopupsRef.current && tone !== "error") return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      if (tone === "error") return;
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
        console.error("Failed to initialize IndexedDB:", err);
        if (active) setStartingError(true);
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!sharePayload) return;
    try {
      const bundle = decodeShareLink(sharePayload);
      setPendingImportBundle(bundle);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Invalid share link.",
        "error",
      );
      clearSharePayload();
    }
  }, [sharePayload, notify, clearSharePayload]);

  const songs = useMemo(
    () => rawSongs.filter((s) => s.deletedAt === null),
    [rawSongs],
  );
  const setlists = useMemo(
    () => rawSetlists.filter((sl) => sl.deletedAt === null),
    [rawSetlists],
  );
  const bands = useMemo(
    () => rawBands.filter((b) => b.deletedAt === null),
    [rawBands],
  );

  useEffect(() => {
    if (!ready || !loadedBands) return;
    const filter = settings.activeBandFilter;
    if (
      filter !== "all" &&
      filter !== "personal" &&
      !bands.some((b) => b.id === filter)
    ) {
      void updateSettings({ activeBandFilter: "all" });
    }
  }, [ready, loadedBands, bands, settings.activeBandFilter]);

  const quickStageSetlistId = useMemo(() => {
    const ids = new Set(songs.map((song) => song.id));
    return (
      setlists.find((sl) =>
        sl.items.some((item) => item.type === "song" && ids.has(item.songId)),
      )?.id ?? null
    );
  }, [setlists, songs]);

  useEffect(() => {
    if (offer && initialHash.current !== window.location.hash) setOffer(null);
  }, [offer, route]);

  // Upgrade unambiguous old bookmarks once, before a library change can shift the index.
  useEffect(() => {
    if (
      !ready ||
      !loadedSetlists ||
      !loadedSongs ||
      route.view !== "stage-setlist" ||
      route.itemId !== undefined
    )
      return;
    const { queue, missing } = playableQueue(
      setlists.find((list) => list.id === route.setlistId),
      songs,
    );
    const id = queue[route.index ?? 0]?.item?.id;
    if (!missing && id)
      changeRoute(
        { view: "stage-setlist", setlistId: route.setlistId, itemId: id },
        true,
      );
  }, [route, ready, loadedSetlists, loadedSongs, setlists, songs, changeRoute]);

  const onStage = route.view === "stage-setlist" || route.view === "stage-song";
  const wasPerforming = useRef(false);
  useEffect(() => {
    if (wasPerforming.current && !onStage) {
      checkpoint(null);
      setRecovery(undefined);
    }
    wasPerforming.current = onStage;
  }, [onStage]);

  const navigate = useCallback(
    (next: Route, replace = false) => {
      if (!confirmLeaveDirtyEditor()) return;
      if (next.view === "stage-setlist" && !onStage) {
        const list = setlists.find((sl) => sl.id === next.setlistId);
        const { queue, missing } = playableQueue(list, songs);
        if (
          queue.length &&
          missing &&
          !window.confirm(
            missing +
              " missing song(s) will be skipped. Continue with available charts?",
          )
        )
          return;
        const itemId = next.itemId ?? queue[next.index ?? 0]?.item?.id;
        if (!queue.length || !itemId) {
          notify("No playable songs in this setlist.", "error");
          return;
        }
        changeRoute({ ...next, itemId }, replace);
      } else changeRoute(next, replace);
      setRecovery(undefined);
    },
    [onStage, setlists, songs, changeRoute, notify, confirmLeaveDirtyEditor],
  );

  const handleImportBundle = async (
    mode: import("./sync/types").ImportMode,
    preferences: boolean,
    revision: string,
  ) => {
    if (!pendingImportBundle) return;
    try {
      const summary = await importBundleIntoDb(
        pendingImportBundle,
        mode,
        preferences,
        revision,
      );
      notify(
        `Imported: ${summary.songsAdded + summary.songsUpdated} song(s), ${
          summary.setlistsAdded + summary.setlistsUpdated
        } setlist(s).`,
        "success",
      );
      setPendingImportBundle(null);
      clearSharePayload();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to import bundle.",
        "error",
      );
    }
  };

  if (startingError) {
    return (
      <main className="p-8 text-center" role="alert">
        Could not open your local library.
        <button
          className="block p-3 mx-auto text-amber-400"
          onClick={() => location.reload()}
        >
          Retry
        </button>
      </main>
    );
  }
  if (
    !ready ||
    !loadedSongs ||
    !loadedSetlists ||
    !loadedBands ||
    settingsRecord === undefined
  ) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#0b0e14] text-slate-300">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
          {settings.showHelperText && (
            <p className="text-sm">Loading Setlist Studio...</p>
          )}
        </div>
      </div>
    );
  }

  if (offer && !sharePayload) {
    const state = resolveSession(offer, songs, setlists);
    const target: Route = offer.setlistId
      ? {
          view: "stage-setlist",
          setlistId: offer.setlistId,
          itemId: offer.itemId,
        }
      : { view: "stage-song", songId: offer.songId };
    const dismiss = () => {
      checkpoint(null);
      setOffer(null);
      changeRoute(
        offer.setlistId && setlists.some((s) => s.id === offer.setlistId)
          ? { view: "setlist-detail", setlistId: offer.setlistId }
          : { view: "songs" },
        true,
      );
    };
    return (
      <main className="min-h-dvh grid place-items-center p-5 bg-[#0b0e14] text-white">
        <section className="w-full max-w-md rounded-2xl bg-[#151c29] p-6 border border-white/10">
          <p className="text-sm text-amber-400">Interrupted performance</p>
          <h1 className="my-3 text-2xl font-bold">{offer.title}</h1>
          <p className="mb-6 text-slate-300">
            {state === "missing"
              ? "This chart is unavailable. Choose another song."
              : state === "changed"
                ? "The chart changed. Open the latest version from the top."
                : Math.round(100 * offer.progress) +
                  "% read · Capo " +
                  offer.capo +
                  " · " +
                  offer.speed.toFixed(2) +
                  "× · Scrolling paused"}
          </p>
          {state !== "missing" && (
            <button
              className="w-full bg-amber-400 text-slate-950 font-semibold rounded-xl p-3"
              onClick={() => {
                setRecovery(state === "ready" ? offer : undefined);
                setOffer(null);
                changeRoute(target, true);
              }}
            >
              {state === "ready" ? "Resume Performance" : "Open Latest Chart"}
            </button>
          )}
          <button className="w-full p-3 mt-2" onClick={dismiss}>
            {state === "missing" ? "Choose Song" : "Dismiss"}
          </button>
        </section>
      </main>
    );
  }

  // Fullscreen Stage Mode bypasses app shell
  if (route.view === "stage-setlist") {
    const setlist = setlists.find((sl) => sl.id === route.setlistId);
    return (
      <>
        <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
          <StageView
            key={JSON.stringify([route.setlistId, route.itemId, route.index])}
            recovery={
              recovery?.itemId === route.itemId &&
              recovery?.setlistId === route.setlistId
                ? recovery
                : undefined
            }
            itemId={route.itemId}
            mode="setlist"
            setlist={setlist}
            songIndex={route.index}
            songs={songs}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        </Suspense>
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((t) => t.id !== id))
          }
        />
      </>
    );
  }

  if (route.view === "stage-song") {
    const song = songs.find((s) => s.id === route.songId);
    return (
      <>
        <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
          <StageView
            key={route.songId}
            recovery={
              recovery?.songId === route.songId && !recovery.setlistId
                ? recovery
                : undefined
            }
            mode="song"
            singleSong={song}
            songs={songs}
            settings={settings}
            navigate={navigate}
            notify={notify}
          />
        </Suspense>
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((t) => t.id !== id))
          }
        />
      </>
    );
  }

  return (
    <>
      <DeleteProvider confirm={settings.confirmBeforeDelete} report={notify}>
        <Layout
          route={route}
          navigate={navigate}
          bands={bands}
          settings={settings}
          onChangeBandFilter={(filter) =>
            void updateSettings({ activeBandFilter: filter })
          }
          pendingSyncCount={outbox.length}
          isOnline={isOnline}
          quickStageSetlistId={quickStageSetlistId}
        >
          <Suspense fallback={null}>
            {route.view === "songs" && (
              <SongLibraryView
                songs={songs}
                bands={bands}
                settings={settings}
                navigate={navigate}
                notify={notify}
              />
            )}

            {route.view === "song-new" && (
              <SongEditorView
                song={undefined}
                isNewDraft
                bands={bands}
                settings={settings}
                navigate={navigate}
                notify={notify}
                onDirtyChange={handleEditorDirtyChange}
              />
            )}

            {route.view === "song-edit" && (
              <SongEditorView
                song={songs.find((s) => s.id === route.songId)}
                isNewlyCreated={route.isNew}
                bands={bands}
                settings={settings}
                navigate={navigate}
                notify={notify}
                onDirtyChange={handleEditorDirtyChange}
              />
            )}

            {route.view === "setlists" && (
              <SetlistListView
                setlists={setlists}
                songs={songs}
                bands={bands}
                settings={settings}
                navigate={navigate}
                notify={notify}
              />
            )}

            {route.view === "setlist-detail" && (
              <SetlistDetailView
                setlist={setlists.find((sl) => sl.id === route.setlistId)}
                songs={songs}
                bands={bands}
                settings={settings}
                navigate={navigate}
                notify={notify}
              />
            )}

            {route.view === "sync" && (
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

            {route.view === "settings" && (
              <SettingsView
                settings={settings}
                songs={songs}
                setlists={setlists}
                notify={notify}
              />
            )}
          </Suspense>
        </Layout>
      </DeleteProvider>

      {pendingImportBundle && (
        <Suspense fallback={null}>
          <ShareImportModal
            bundle={pendingImportBundle}
            onImport={handleImportBundle}
            onCancel={() => {
              setPendingImportBundle(null);
              clearSharePayload();
            }}
          />
        </Suspense>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
