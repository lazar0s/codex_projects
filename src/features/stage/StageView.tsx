import { usePerformanceCheckpoint } from "../../hooks/usePerformanceCheckpoint";
import {
  checkpoint,
  gigKey,
  playableQueue,
  type Entry,
  type Session,
} from "../../lib/performance";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type TouchEvent,
} from "react";
import {
  ArrowDownToLine,
  Bluetooth,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  EyeOff,
  Hash,
  ListMusic,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
  Zap,
  ZapOff,
} from "lucide-react";
import { ChordSheet } from "../../components/ChordSheet";
import { FootswitchSettingsPanel } from "../../components/FootswitchSettingsPanel";
import { useAutoScroll } from "../../hooks/useAutoScroll";
import {
  useStageControls,
  type PedalDiagnosticEvent,
} from "../../hooks/useStageControls";
import { useWakeLock } from "../../hooks/useWakeLock";
import { saveGigOverride, updateSettings } from "../../db/repository";
import { computeCapoState } from "../../lib/chordpro/musicTheory";
import { PEDAL_PROFILES } from "../../lib/footswitch";
import {
  enterStageFullscreen,
  exitStageFullscreen,
  isFullscreenActive,
  isFullscreenSupported,
  toggleStageFullscreen,
} from "../../lib/fullscreen";
import type {
  AccidentalPreference,
  AppSettings,
  DropMarkerStyle,
  ExtendedPedalAction,
  Setlist,
  Song,
  StageTheme,
} from "../../types/models";
import type { Route } from "../../hooks/useHashRoute";

interface StageViewProps {
  mode: "setlist" | "song";
  setlist?: Setlist;
  songIndex?: number;
  itemId?: string;
  recovery?: Session;
  singleSong?: Song;
  songs: Song[];
  settings: AppSettings;
  navigate: (route: Route, replace?: boolean) => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

const CHORD_COLORS = ["#fbbf24", "#38bdf8", "#34d399", "#fb7185", "#f8fafc"];

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, a, input, select, textarea, [data-no-stage-exit="true"]',
    ),
  );
}

export function StageView({
  mode,
  setlist,
  songIndex = 0,
  itemId,
  recovery,
  singleSong,
  songs,
  settings,
  navigate,
  notify,
}: StageViewProps) {
  const { queue, missing } = useMemo(() => {
    if (mode === "song" && singleSong) {
      return {
        queue: [{ item: null, song: singleSong }] as Entry[],
        missing: 0,
      };
    }
    return playableQueue(setlist, songs);
  }, [mode, singleSong, setlist, songs]);
  // Legacy indices can point to different songs after filtering missing entries.
  const clampedIndex =
    itemId !== undefined
      ? queue.findIndex((e) => e.item?.id === itemId)
      : missing
        ? -1
        : songIndex;
  const currentEntry = queue[clampedIndex];
  const nextEntry =
    clampedIndex + 1 < queue.length ? queue[clampedIndex + 1] : null;
  const currentSong = currentEntry?.song;
  const currentItem = currentEntry?.item;

  const [hudVisible, setHudVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [isBindingPedal, setIsBindingPedal] = useState(false);
  const [lastPedalDiag, setLastPedalDiag] =
    useState<PedalDiagnosticEvent | null>(null);
  const [stageCueBanner, setStageCueBanner] = useState<string | null>(null);
  const [fullscreenOn, setFullscreenOn] = useState(() => isFullscreenActive());

  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const edgeArmedRef = useRef<"next" | "prev" | null>(null);
  const edgeArmedTimerRef = useRef<number | null>(null);
  const cueTimerRef = useRef<number | null>(null);

  // Touch double-tap detection for exiting Stage Mode
  const tapStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null,
  );
  const lastTapRef = useRef<{ x: number; y: number; time: number } | null>(
    null,
  );

  const [restored] = useState(recovery);
  const [liveTranspose, setLiveTranspose] = useState(
    restored?.transpose ?? currentItem?.transposeOverride ?? 0,
  );
  const [liveCapo, setLiveCapo] = useState(
    restored?.capo ?? currentItem?.capoOverride ?? currentSong?.capo ?? 0,
  );

  // Request fullscreen as a fallback if entered via direct URL, and track fullscreen state
  useEffect(() => {
    enterStageFullscreen();
    const syncFs = () => setFullscreenOn(isFullscreenActive());
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);
    return () => {
      document.removeEventListener("fullscreenchange", syncFs);
      document.removeEventListener("webkitfullscreenchange", syncFs);
    };
  }, []);

  const flashStageCue = useCallback(
    (message: string, durationMs = 1500) => {
      if (!settings.showPedalHudFeedback) return;
      if (cueTimerRef.current !== null) {
        window.clearTimeout(cueTimerRef.current);
      }
      setStageCueBanner(message);
      cueTimerRef.current = window.setTimeout(() => {
        setStageCueBanner(null);
        cueTimerRef.current = null;
      }, durationMs);
    },
    [settings.showPedalHudFeedback],
  );

  const clearEdgeArmed = useCallback(() => {
    edgeArmedRef.current = null;
    if (edgeArmedTimerRef.current !== null) {
      window.clearTimeout(edgeArmedTimerRef.current);
      edgeArmedTimerRef.current = null;
    }
  }, []);

  // Keep focus on non-editable stage root so iPad/Android soft keyboards stay hidden
  // and HUD buttons don't re-trigger on Bluetooth pedal Space / Enter events
  useEffect(() => {
    clearEdgeArmed();
    setStageCueBanner(null);
    if (!settingsOpen && !queueOpen) {
      stageRootRef.current?.focus({ preventScroll: true });
    }
  }, [clampedIndex, currentSong?.id, settingsOpen, queueOpen, clearEdgeArmed]);

  useEffect(() => {
    return () => {
      clearEdgeArmed();
      if (cueTimerRef.current !== null) {
        window.clearTimeout(cueTimerRef.current);
      }
    };
  }, [clearEdgeArmed]);

  const autoScroll = useAutoScroll({
    containerRef: scrollContainerRef,
    durationSec: currentSong?.durationSec ?? 210,
    initialSpeed: restored?.speed ?? currentSong?.defaultScrollSpeed ?? 1.0,
    resetKey: `${mode}-${setlist?.id ?? ""}-${currentItem?.id}-${currentSong?.id ?? ""}`,
  });

  const leaving = usePerformanceCheckpoint(
    scrollContainerRef,
    restored,
    currentSong,
    setlist?.id,
    currentItem?.id,
    liveTranspose,
    liveCapo,
    autoScroll.speedMultiplier,
    notify,
  );

  const wakeLock = useWakeLock(settings.keepAwake);

  // Visual silent BPM metronome pulse
  const [beatTick, setBeatTick] = useState(false);
  useEffect(() => {
    if (
      !settings.visualMetronome ||
      !currentSong?.tempo ||
      currentSong.tempo <= 0
    ) {
      setBeatTick(false);
      return;
    }
    const intervalMs = Math.max(200, Math.round(60_000 / currentSong.tempo));
    const timer = window.setInterval(() => {
      setBeatTick(true);
      window.setTimeout(() => setBeatTick(false), 160);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [settings.visualMetronome, currentSong?.tempo, currentSong?.id]);

  const goToIndex = useCallback(
    (idx: number) => {
      if (mode !== "setlist" || !setlist) return;
      const safe = Math.max(0, Math.min(queue.length - 1, idx));
      if (safe !== clampedIndex) {
        clearEdgeArmed();
        navigate(
          {
            view: "stage-setlist",
            setlistId: setlist.id,
            itemId: queue[safe].item?.id,
          },
          true,
        );
      }
    },
    [mode, setlist, queue, clampedIndex, clearEdgeArmed, navigate],
  );

  const handleExit = useCallback(() => {
    leaving.current = true;
    checkpoint(null);
    exitStageFullscreen();
    if (mode === "setlist" && setlist) {
      navigate({ view: "setlist-detail", setlistId: setlist.id });
    } else if (singleSong) {
      navigate({ view: "song-edit", songId: singleSong.id });
    } else {
      navigate({ view: "setlists" });
    }
  }, [mode, setlist, singleSong, navigate]);

  const stepFraction = Math.max(
    0.2,
    Math.min(0.95, (settings.pedalScrollStepPct || 65) / 100),
  );

  const saveDisplay = useCallback(
    (patch: Parameters<typeof updateSettings>[0]) =>
      updateSettings(patch).catch(() =>
        notify("Unable to save stage settings.", "error"),
      ),
    [notify],
  );
  const executeStageAction = useCallback(
    (
      action: ExtendedPedalAction,
      meta: { side: "left" | "right" | "center"; triggerType: "tap" | "hold" },
    ) => {
      const holdPrefix = meta.triggerType === "hold" ? "Hold: " : "";

      switch (action) {
        case "smartNext": {
          const outcome = autoScroll.stepForward(stepFraction);
          if (outcome.moved) {
            clearEdgeArmed();
            flashStageCue(
              outcome.usedDropPoint && outcome.label
                ? `Drop → ${outcome.label}`
                : `${holdPrefix}Scroll Down`,
              950,
            );
            return;
          }
          // Already at bottom of current song
          const hasNextSong =
            mode === "setlist" && clampedIndex < queue.length - 1;
          if (!hasNextSong) {
            flashStageCue("End of Setlist", 1400);
            return;
          }
          if (settings.pedalAtEdgeBehavior === "stop-at-edge") {
            flashStageCue("Bottom of Song", 1100);
            return;
          }
          if (
            settings.pedalAtEdgeBehavior === "instant-advance" ||
            edgeArmedRef.current === "next"
          ) {
            clearEdgeArmed();
            goToIndex(clampedIndex + 1);
            return;
          }
          clearEdgeArmed();
          edgeArmedRef.current = "next";
          edgeArmedTimerRef.current = window.setTimeout(() => {
            edgeArmedRef.current = null;
          }, 4500);
          const nextTitle = queue[clampedIndex + 1]?.song.title ?? "Next Song";
          flashStageCue(
            `End of song — tap Right Pedal again for "${nextTitle}" →`,
            3600,
          );
          return;
        }

        case "smartPrev": {
          const outcome = autoScroll.stepBackward(stepFraction);
          if (outcome.moved) {
            clearEdgeArmed();
            flashStageCue(
              outcome.usedDropPoint && outcome.label
                ? `Drop ← ${outcome.label}`
                : `${holdPrefix}Scroll Up`,
              950,
            );
            return;
          }
          const hasPrevSong = mode === "setlist" && clampedIndex > 0;
          if (!hasPrevSong) {
            flashStageCue("Start of Song", 1000);
            return;
          }
          if (settings.pedalAtEdgeBehavior === "stop-at-edge") {
            flashStageCue("Top of Song", 1000);
            return;
          }
          if (
            settings.pedalAtEdgeBehavior === "instant-advance" ||
            edgeArmedRef.current === "prev"
          ) {
            clearEdgeArmed();
            goToIndex(clampedIndex - 1);
            return;
          }
          clearEdgeArmed();
          edgeArmedRef.current = "prev";
          edgeArmedTimerRef.current = window.setTimeout(() => {
            edgeArmedRef.current = null;
          }, 4500);
          const prevTitle =
            queue[clampedIndex - 1]?.song.title ?? "Previous Song";
          flashStageCue(
            `← Top of song — tap Left Pedal again for "${prevTitle}"`,
            3600,
          );
          return;
        }

        case "scrollDown": {
          clearEdgeArmed();
          const outcome = autoScroll.stepForward(stepFraction);
          if (outcome.moved) {
            flashStageCue(
              outcome.usedDropPoint && outcome.label
                ? `Drop → ${outcome.label}`
                : `${holdPrefix}Scroll Down`,
              950,
            );
          }
          return;
        }

        case "scrollUp": {
          clearEdgeArmed();
          const outcome = autoScroll.stepBackward(stepFraction);
          if (outcome.moved) {
            flashStageCue(
              outcome.usedDropPoint && outcome.label
                ? `Drop ← ${outcome.label}`
                : `${holdPrefix}Scroll Up`,
              950,
            );
          }
          return;
        }

        case "nextSong":
          clearEdgeArmed();
          if (mode === "setlist" && clampedIndex < queue.length - 1) {
            goToIndex(clampedIndex + 1);
          } else {
            flashStageCue("End of Setlist", 1200);
          }
          return;

        case "prevSong":
          clearEdgeArmed();
          if (mode === "setlist" && clampedIndex > 0) {
            goToIndex(clampedIndex - 1);
          } else {
            autoScroll.scrollToTop();
            flashStageCue("Back to Top", 1000);
          }
          return;

        case "toggleAutoScroll":
          autoScroll.toggle();
          flashStageCue(
            autoScroll.isPlaying ? "Auto-Scroll Paused" : "Auto-Scroll Playing",
            1100,
          );
          return;

        case "scrollToTop":
          clearEdgeArmed();
          autoScroll.scrollToTop();
          flashStageCue("Top of Song", 1000);
          return;

        case "speedUpScroll":
          autoScroll.adjustSpeed(0.15);
          flashStageCue("Scroll Speed +0.15x", 1000);
          return;

        case "slowDownScroll":
          autoScroll.adjustSpeed(-0.15);
          flashStageCue("Scroll Speed -0.15x", 1000);
          return;

        case "toggleChords":
          void saveDisplay({ showChords: !settings.showChords });
          flashStageCue(
            settings.showChords ? "Chords Hidden" : "Chords Shown",
            1100,
          );
          return;

        case "toggleHud":
          setHudVisible((v) => !v);
          return;

        case "none":
          return;
      }
    },
    [
      autoScroll,
      saveDisplay,
      stepFraction,
      mode,
      clampedIndex,
      queue,
      settings.pedalAtEdgeBehavior,
      settings.showChords,
      clearEdgeArmed,
      goToIndex,
      flashStageCue,
    ],
  );

  const handleDiagnostic = useCallback(
    (diag: PedalDiagnosticEvent) => {
      setLastPedalDiag(diag);
      if (diag.triggerType === "wake-chord") {
        flashStageCue("Footswitch Awake & Ready", 1500);
      }
    },
    [flashStageCue],
  );

  const handleStageEscape = useCallback(() => {
    if (settingsOpen) {
      setSettingsOpen(false);
      return;
    }
    if (queueOpen) {
      setQueueOpen(false);
      return;
    }
    handleExit();
  }, [settingsOpen, queueOpen, handleExit]);

  const {
    onTouchStart: onSwipeTouchStart,
    onTouchEnd: onSwipeTouchEnd,
    onCanvasMouseDown,
    onCanvasContextMenu,
  } = useStageControls({
    settings,
    disabled: (settingsOpen && isBindingPedal) || !currentSong,
    onExecuteAction: executeStageAction,
    onPedalDiagnostic: handleDiagnostic,
    onExit: handleStageEscape,
  });

  // Combined touch handler: preserves swipe navigation AND detects double-tap to exit Stage Mode
  const handleCanvasTouchStart = (e: TouchEvent) => {
    onSwipeTouchStart(e);
    if (e.touches.length === 1 && !isInteractiveTarget(e.target)) {
      const t = e.touches[0];
      tapStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
    } else {
      tapStartRef.current = null;
    }
  };

  const handleCanvasTouchEnd = (e: TouchEvent) => {
    onSwipeTouchEnd(e);
    if (!tapStartRef.current || e.changedTouches.length !== 1) return;
    if (isInteractiveTarget(e.target)) {
      tapStartRef.current = null;
      return;
    }

    const start = tapStartRef.current;
    tapStartRef.current = null;
    const t = e.changedTouches[0];
    const now = Date.now();
    const moveDist = Math.hypot(t.clientX - start.x, t.clientY - start.y);

    // Must be a crisp short tap, not a scroll drag or swipe
    if (now - start.time > 260 || moveDist > 24) {
      lastTapRef.current = null;
      return;
    }

    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time <= 340 &&
      Math.hypot(t.clientX - prev.x, t.clientY - prev.y) <= 48
    ) {
      lastTapRef.current = null;
      e.preventDefault();
      handleExit();
      return;
    }

    lastTapRef.current = { x: t.clientX, y: t.clientY, time: now };
  };

  const handleCanvasDoubleClick = (e: MouseEvent) => {
    if (settings.pedalMouseClickMode) return;
    if (isInteractiveTarget(e.target)) return;
    handleExit();
  };

  const handleSaveOverrideToSetlist = async () => {
    if (mode !== "setlist" || !setlist || !currentItem) return;
    await saveGigOverride(
      setlist.id,
      currentItem.id,
      currentItem.songId,
      liveTranspose,
      liveCapo,
    );
    notify("Saved key/capo override to this setlist.", "success");
  };

  if (!currentSong) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-black text-white p-6">
        <p className="text-slate-400 mb-4">
          {queue.length
            ? "Select a song from this setlist to continue."
            : "No songs available in this stage view."}
        </p>
        <div className="max-h-[55vh] overflow-y-auto mb-4">
          {queue.map((entry, idx) => (
            <button
              key={entry.item?.id}
              className="block p-3 text-amber-400"
              onClick={() => goToIndex(idx)}
            >
              {entry.song.title}
            </button>
          ))}
        </div>
        <button
          onClick={handleExit}
          className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 cursor-pointer"
        >
          Exit Stage Mode
        </button>
      </div>
    );
  }

  const capoState = computeCapoState(
    currentSong.key,
    liveTranspose,
    liveCapo,
    settings.accidentalPreference,
  );

  const nextCapoState = nextEntry
    ? gigKey(nextEntry, settings.accidentalPreference)
    : null;

  const activeProfileMeta =
    PEDAL_PROFILES.find((p) => p.id === settings.pedalProfile) ??
    PEDAL_PROFILES[0];

  const bgClass =
    settings.stageTheme === "oled"
      ? "bg-black text-white"
      : settings.stageTheme === "daylight"
        ? "bg-[#faf7f2] text-slate-900"
        : settings.stageTheme === "match-app"
          ? "bg-[#0b0e14] text-[color:var(--studio-text)]"
          : "bg-[#0b0f17] text-slate-100";

  const hudBgClass =
    settings.stageTheme === "daylight"
      ? "bg-white/92 border-slate-300 text-slate-900"
      : settings.stageTheme === "match-app"
        ? "bg-[#0e131d] border-white/12 text-[color:var(--studio-text)]"
        : "bg-[#0e131d]/92 border-white/12 text-slate-100";

  const showSubtitleInfo =
    (settings.showArtistNames && Boolean(currentSong.artist)) ||
    (settings.showTempoAndTimeSig && Boolean(currentSong.tempo)) ||
    wakeLock.isSupported;

  // Shared mirrored Top & Bottom banner renderer
  const renderStageBanner = (position: "top" | "bottom") => {
    const isBottom = position === "bottom";
    return (
      <div
        data-no-stage-exit="true"
        onDoubleClick={(e) => e.stopPropagation()}
        className={`flex flex-wrap items-center justify-between gap-2 px-3 md:px-5 py-2.5 backdrop-blur shrink-0 ${
          isBottom ? "border-t pb-safe" : "border-b"
        } ${hudBgClass}`}
      >
        {/* Left: Exit + Song Info */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={(e) => {
              e.currentTarget.blur();
              handleExit();
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-current/15 hover:bg-amber-500/20 cursor-pointer"
            title="Exit Stage Mode (double-tap the chart)"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm md:text-base font-bold truncate max-w-[160px] sm:max-w-[260px]">
                {currentSong.title}
              </span>
              {settings.visualMetronome && currentSong.tempo && (
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0 ${
                    beatTick ? "bpm-pulse-beat" : "opacity-45"
                  }`}
                  title={`${currentSong.tempo} BPM visual pulse`}
                />
              )}
            </div>
            {showSubtitleInfo && (
              <div className="flex items-center gap-2 text-[11px] opacity-70">
                {settings.showArtistNames && currentSong.artist && (
                  <span className="truncate max-w-[140px] sm:max-w-[220px]">
                    {currentSong.artist}
                  </span>
                )}
                {settings.showTempoAndTimeSig && currentSong.tempo && (
                  <span>
                    {settings.showArtistNames && currentSong.artist ? "• " : ""}
                    {currentSong.tempo} BPM
                  </span>
                )}
                {wakeLock.isSupported && (
                  <span
                    className={`inline-flex items-center gap-0.5 ${
                      wakeLock.isActive ? "text-emerald-400" : "opacity-50"
                    }`}
                    title={
                      wakeLock.isActive
                        ? "Screen wake lock active"
                        : "Wake lock inactive"
                    }
                  >
                    {wakeLock.isActive ? (
                      <Zap className="h-3 w-3" />
                    ) : (
                      <ZapOff className="h-3 w-3" />
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center: Compact Auto-Scroll + Song Step Controls */}
        <div className="flex items-center gap-1.5">
          {mode === "setlist" && (
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                goToIndex(clampedIndex - 1);
              }}
              disabled={clampedIndex === 0}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-current/15 disabled:opacity-30 hover:bg-white/10 cursor-pointer"
              title="Previous Song"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}

          <div className="flex items-center gap-1.5 rounded-xl border border-current/15 bg-black/20 px-2 py-1">
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                autoScroll.scrollToTop();
              }}
              className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
              title="Back to top of song"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                autoScroll.toggle();
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                autoScroll.isPlaying
                  ? "bg-amber-400 text-slate-950"
                  : "bg-amber-500/20 text-amber-300 border border-amber-400/35"
              }`}
            >
              {autoScroll.isPlaying ? (
                <>
                  <Pause className="h-3 w-3 fill-current" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  <span className="hidden sm:inline">Scroll</span>
                </>
              )}
            </button>
            <div className="hidden md:flex items-center gap-1.5 pl-1">
              <input
                type="range"
                aria-label="Scroll speed"
                min={0.25}
                max={3.0}
                step={0.05}
                value={autoScroll.speedMultiplier}
                onChange={(e) => {
                  autoScroll.setSpeedMultiplier(parseFloat(e.target.value));
                  e.currentTarget.blur();
                }}
                className="w-20 accent-amber-400"
              />
              <span className="w-8 font-mono text-[10px] opacity-80">
                {autoScroll.speedMultiplier.toFixed(1)}x
              </span>
            </div>
          </div>

          {mode === "setlist" && (
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                goToIndex(clampedIndex + 1);
              }}
              disabled={clampedIndex >= queue.length - 1}
              className="flex items-center gap-1 h-8 px-2 rounded-xl border border-current/15 disabled:opacity-30 hover:bg-white/10 text-xs font-semibold cursor-pointer"
              title={
                nextEntry
                  ? `Next Song: ${nextEntry.song.title}`
                  : "End of Setlist"
              }
            >
              {isBottom && nextEntry && (
                <span className="hidden lg:inline max-w-[130px] truncate text-amber-300">
                  {nextEntry.song.title}
                </span>
              )}
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Right: Footswitch + Key + Queue + Fullscreen + Settings */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={(e) => {
              e.currentTarget.blur();
              setQueueOpen(false);
              setSettingsOpen(true);
            }}
            className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-current/15 px-2 py-1 text-[11px] font-medium opacity-80 hover:opacity-100 cursor-pointer"
            title="Bluetooth Footswitch Profile"
          >
            <Bluetooth
              className={`h-3 w-3 ${lastPedalDiag ? "text-emerald-400" : "text-amber-400"}`}
            />
            <span>{activeProfileMeta.shortLabel}</span>
          </button>

          <span className="rounded-lg bg-amber-500/20 border border-amber-400/35 px-2 py-1 font-mono text-xs font-bold text-amber-400">
            {capoState.soundingKey || currentSong.key}
            {liveCapo > 0 && (
              <span className="font-normal opacity-80 ml-1 hidden sm:inline">
                (C{liveCapo}→{capoState.playedKey})
              </span>
            )}
          </span>

          {mode === "setlist" && (
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setSettingsOpen(false);
                setQueueOpen(true);
              }}
              className="flex items-center gap-1 rounded-xl border border-current/15 px-2 py-1.5 text-xs font-semibold hover:bg-amber-500/15 cursor-pointer"
              title="Jump to song in setlist"
            >
              <ListMusic className="h-3.5 w-3.5" />
              <span>
                {clampedIndex + 1}/{queue.length}
              </span>
            </button>
          )}

          {isFullscreenSupported() && (
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                toggleStageFullscreen();
              }}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-current/15 hover:bg-amber-500/15 cursor-pointer"
              title={fullscreenOn ? "Exit Fullscreen" : "Enter Fullscreen"}
            >
              {fullscreenOn ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          <button
            onClick={(e) => {
              e.currentTarget.blur();
              setQueueOpen(false);
              setSettingsOpen(true);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-current/15 hover:bg-amber-500/15 cursor-pointer"
            title="Stage Settings & Thomann Pageturn Footswitch Setup"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={stageRootRef}
      tabIndex={-1}
      className={`fixed inset-0 z-40 flex flex-col ${bgClass} select-none focus:outline-none`}
    >
      {/* Top Progress Strip */}
      {settings.showStageProgressBar && (
        <div className="h-1 w-full bg-white/8 shrink-0">
          <div
            className="h-full bg-amber-400 transition-[width] duration-150"
            style={{ width: `${Math.round(autoScroll.progress * 100)}%` }}
          />
        </div>
      )}

      {/* Persistent Top Banner */}
      {hudVisible && <header>{renderStageBanner("top")}</header>}

      {/* Main Scrollable Stage Canvas (Double-Click or Double-Tap exits Stage Mode) */}
      <div
        aria-label="Performance chart"
        role="region"
        ref={scrollContainerRef}
        style={{ touchAction: "manipulation" }}
        onMouseDown={onCanvasMouseDown}
        onContextMenu={onCanvasContextMenu}
        onDoubleClick={handleCanvasDoubleClick}
        onTouchStart={handleCanvasTouchStart}
        onTouchEnd={handleCanvasTouchEnd}
        className="flex-1 overflow-y-auto px-5 sm:px-8 md:px-14 py-8"
      >
        <div className="mx-auto max-w-5xl pb-24">
          {/* Gig Stage Note Banner */}
          {settings.showGigAndSongNotes && currentItem?.stageNote && (
            <div className="mb-6 rounded-xl border border-amber-400/35 bg-amber-500/12 px-4 py-2.5 text-sm font-medium text-amber-300">
              Cue: {currentItem.stageNote}
            </div>
          )}

          <ChordSheet
            content={currentSong.content}
            originalKey={currentSong.key}
            transposeSteps={liveTranspose}
            capo={liveCapo}
            showChords={settings.showChords}
            showSectionLabels={settings.showSectionLabels}
            showChorusHighlight={settings.showChorusHighlight}
            showSongComments={settings.showSongComments}
            showTabs={settings.showTabs}
            showHelperText={settings.showHelperText}
            dropMarkerStyle={settings.dropMarkerStyle}
            nashvilleMode={settings.nashvilleMode}
            accidentalPreference={settings.accidentalPreference}
            fontSize={settings.fontSize}
            chordColor={settings.chordColor}
            chorusBorderColor={settings.chorusBorderColor}
            twoColumn={settings.twoColumnStage}
            theme={settings.stageTheme}
          />

          {/* Bottom Up Next Cue Card */}
          {settings.showUpNextCard && (
            <div
              data-no-stage-exit="true"
              onDoubleClick={(e) => e.stopPropagation()}
              className={`mt-14 rounded-2xl border p-5 ${
                settings.stageTheme === "daylight"
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-white/12 bg-white/4 text-current"
              }`}
            >
              {nextEntry ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1">
                      Up Next • Song {clampedIndex + 2} of {queue.length}
                    </div>
                    <div className="text-xl font-bold">
                      {nextEntry.song.title}
                    </div>
                    <div className="text-xs opacity-70 mt-1 flex flex-wrap gap-2">
                      <span>
                        Key {nextCapoState?.soundingKey || nextEntry.song.key}
                      </span>
                      {nextCapoState && nextCapoState.capo > 0 && (
                        <span>
                          • Capo {nextCapoState.capo} ({nextCapoState.playedKey}
                          )
                        </span>
                      )}
                      {settings.showTempoAndTimeSig && nextEntry.song.tempo && (
                        <span>• {nextEntry.song.tempo} BPM</span>
                      )}
                    </div>
                    {settings.showGigAndSongNotes &&
                      nextEntry.item?.stageNote && (
                        <div className="mt-2 text-xs italic text-amber-300/90">
                          “{nextEntry.item.stageNote}”
                        </div>
                      )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      goToIndex(clampedIndex + 1);
                    }}
                    className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-3 text-sm font-bold text-slate-950 cursor-pointer"
                  >
                    Next Song
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="text-center py-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-1">
                    End of Setlist
                  </div>
                  {settings.showHelperText && (
                    <p className="text-sm opacity-70 mb-3">
                      {setlist
                        ? `Finished "${setlist.name}"`
                        : "End of song chart"}
                    </p>
                  )}
                  <button
                    onClick={handleExit}
                    className="mt-2 rounded-xl bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 cursor-pointer"
                  >
                    Exit Stage Mode
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Non-intrusive Footswitch Stage Cue Pill */}
      {stageCueBanner && settings.showPedalHudFeedback && (
        <div
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-50 rounded-full border border-amber-400/45 bg-black/85 px-4 py-1.5 text-xs font-semibold text-amber-300 shadow-xl backdrop-blur ${
            autoScroll.reachedEnd ? "bottom-20" : "bottom-6"
          }`}
        >
          {stageCueBanner}
        </div>
      )}

      {/* Mirrored Bottom Banner — Appears ONLY when scrolled to the end of the song */}
      {hudVisible && autoScroll.reachedEnd && (
        <footer className="fixed bottom-0 left-0 right-0 z-40 shadow-2xl">
          {renderStageBanner("bottom")}
        </footer>
      )}

      {/* Mini floating button to restore HUD only if user hid HUD via H key */}
      {!hudVisible && (
        <button
          data-no-stage-exit="true"
          onClick={(e) => {
            e.currentTarget.blur();
            setHudVisible(true);
          }}
          className="fixed bottom-4 right-4 z-50 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/30 border border-amber-400/40 text-amber-300 backdrop-blur cursor-pointer"
          title="Show stage banner (H)"
        >
          <Settings2 className="h-4 w-4" />
        </button>
      )}

      {/* Slide-Over Stage Settings & Footswitch Drawer */}
      {settingsOpen && (
        <div
          data-no-stage-exit="true"
          onDoubleClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-md h-full overflow-y-auto border-l border-white/12 bg-[#111622] text-slate-100 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-white">Stage Settings</h2>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => navigate({ view: "settings" })}
                  className="flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
                  title="Open full App & Visual Settings"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  All Settings
                </button>
                <button
                  aria-label="Close stage settings"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Live Key & Capo */}
            <section className="mb-6 rounded-xl border border-white/10 bg-[#171e2d] p-4">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                Live Transpose &amp; Capo
              </h3>
              <div className="flex items-center justify-between mb-3">
                <button
                  aria-label="Lower live key"
                  onClick={() => setLiveTranspose((t) => t - 1)}
                  className="rounded-lg border border-white/12 p-2 hover:bg-white/10 cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="text-center">
                  <div className="text-lg font-bold font-mono text-amber-300">
                    {capoState.soundingKey}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {liveTranspose === 0
                      ? "Original pitch"
                      : `${liveTranspose > 0 ? "+" : ""}${liveTranspose} semitones`}
                  </div>
                </div>
                <button
                  aria-label="Raise live key"
                  onClick={() => setLiveTranspose((t) => t + 1)}
                  className="rounded-lg border border-white/12 p-2 hover:bg-white/10 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-300">Capo Fret</span>
                <select
                  aria-label="Live capo"
                  value={liveCapo}
                  onChange={(e) =>
                    setLiveCapo(parseInt(e.target.value, 10) || 0)
                  }
                  className="rounded-lg border border-white/10 bg-[#111622] px-2.5 py-1 text-xs text-white"
                >
                  <option value={0}>None</option>
                  {Array.from({ length: 11 }, (_, i) => i + 1).map((f) => (
                    <option key={f} value={f}>
                      Capo {f}
                    </option>
                  ))}
                </select>
              </div>
              {mode === "setlist" && currentItem && (
                <button
                  onClick={() =>
                    void handleSaveOverrideToSetlist().catch(() =>
                      notify(
                        "Failed to save this override. Temporary controls are still active.",
                        "error",
                      ),
                    )
                  }
                  className="mt-3 w-full rounded-lg bg-amber-500/20 border border-amber-400/30 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                >
                  Save Key/Capo to Setlist
                </button>
              )}
            </section>

            {/* Bluetooth Footswitch & Thomann Pageturn Panel */}
            <section className="mb-6 border-b border-white/10 pb-6">
              <FootswitchSettingsPanel
                settings={settings}
                compact
                externalDiagnostic={lastPedalDiag}
                onRecordingChange={setIsBindingPedal}
                notify={notify}
              />
            </section>

            {/* Drop-to-Here Scroll Marker Visibility */}
            <section className="mb-5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                <ArrowDownToLine className="h-3.5 w-3.5 text-sky-400" />
                Drop-to-Here Points Visibility
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "visible", label: "Visible" },
                    { id: "transparent", label: "Transparent" },
                    { id: "hidden", label: "Hidden" },
                  ] as Array<{ id: DropMarkerStyle; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() =>
                      void saveDisplay({ dropMarkerStyle: opt.id })
                    }
                    className={`rounded-xl border py-2 text-xs font-semibold cursor-pointer ${
                      settings.dropMarkerStyle === opt.id
                        ? "border-sky-400 bg-sky-500/20 text-sky-300"
                        : "border-white/10 bg-[#171e2d] text-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Theme */}
            <section className="mb-5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Stage Theme
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "oled", label: "OLED Black", icon: Sparkles },
                    { id: "dark", label: "Studio Dark", icon: Moon },
                    { id: "daylight", label: "Daylight", icon: Sun },
                    { id: "match-app", label: "Match App", icon: Palette },
                  ] as Array<{
                    id: StageTheme;
                    label: string;
                    icon: typeof Moon;
                  }>
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => void saveDisplay({ stageTheme: id })}
                    className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs font-medium cursor-pointer ${
                      settings.stageTheme === id
                        ? "border-amber-400 bg-amber-500/15 text-amber-300"
                        : "border-white/10 bg-[#171e2d] text-slate-300"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            </section>

            {/* Font Size */}
            <section className="mb-5">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Font Size
                </label>
                <span className="font-mono text-xs text-amber-300">
                  {settings.fontSize}px
                </span>
              </div>
              <input
                type="range"
                min={14}
                max={48}
                value={settings.fontSize}
                onChange={(e) =>
                  void saveDisplay({ fontSize: parseInt(e.target.value, 10) })
                }
                className="w-full accent-amber-400"
              />
            </section>

            {/* Chord Color */}
            <section className="mb-5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Chord Color
              </label>
              <div className="flex items-center gap-2.5">
                {CHORD_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => void saveDisplay({ chordColor: c })}
                    className={`h-8 w-8 rounded-full border-2 cursor-pointer ${
                      settings.chordColor === c
                        ? "border-white scale-110"
                        : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Set chord color ${c}`}
                  />
                ))}
                <input
                  type="color"
                  value={settings.chordColor}
                  onChange={(e) =>
                    void saveDisplay({ chordColor: e.target.value })
                  }
                  className="h-8 w-8 rounded cursor-pointer bg-transparent border-0"
                  title="Custom chord color"
                />
              </div>
            </section>

            {/* Toggles */}
            <section className="space-y-2">
              <button
                onClick={() =>
                  void saveDisplay({ showChords: !settings.showChords })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {settings.showChords ? (
                    <Eye className="h-4 w-4 text-amber-400" />
                  ) : (
                    <EyeOff className="h-4 w-4 text-slate-500" />
                  )}
                  Show Chords
                </span>
                <span className="text-xs text-amber-300">
                  {settings.showChords ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({
                    showSectionLabels: !settings.showSectionLabels,
                  })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span>Section Headers</span>
                <span className="text-xs text-amber-300">
                  {settings.showSectionLabels ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({
                    showSongComments: !settings.showSongComments,
                  })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span>Song Comments</span>
                <span className="text-xs text-amber-300">
                  {settings.showSongComments ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({ showUpNextCard: !settings.showUpNextCard })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span>&ldquo;Up Next&rdquo; Card</span>
                <span className="text-xs text-amber-300">
                  {settings.showUpNextCard ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({ twoColumnStage: !settings.twoColumnStage })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Columns2 className="h-4 w-4 text-amber-400" />
                  Two-Column Layout
                </span>
                <span className="text-xs text-amber-300">
                  {settings.twoColumnStage ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({ nashvilleMode: !settings.nashvilleMode })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Hash className="h-4 w-4 text-amber-400" />
                  Nashville Numbers
                </span>
                <span className="text-xs text-amber-300">
                  {settings.nashvilleMode ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({
                    visualMetronome: !settings.visualMetronome,
                  })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span>Visual BPM Pulse</span>
                <span className="text-xs text-amber-300">
                  {settings.visualMetronome ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={() =>
                  void saveDisplay({ keepAwake: !settings.keepAwake })
                }
                className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2.5 text-sm cursor-pointer"
              >
                <span>Keep Screen Awake</span>
                <span className="text-xs text-amber-300">
                  {settings.keepAwake ? "On" : "Off"}
                </span>
              </button>

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#171e2d] px-3.5 py-2 text-sm">
                <span>Accidentals</span>
                <select
                  value={settings.accidentalPreference}
                  onChange={(e) =>
                    void saveDisplay({
                      accidentalPreference: e.target
                        .value as AccidentalPreference,
                    })
                  }
                  className="rounded-lg bg-[#111622] px-2 py-1 text-xs text-white"
                >
                  <option value="auto">Auto</option>
                  <option value="sharps">Sharps ♯</option>
                  <option value="flats">Flats ♭</option>
                </select>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Slide-Over Quick Setlist Queue Drawer */}
      {queueOpen && mode === "setlist" && (
        <div
          data-no-stage-exit="true"
          onDoubleClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setQueueOpen(false)}
        >
          <div
            className="w-full max-w-sm h-full overflow-y-auto border-l border-white/12 bg-[#111622] text-slate-100 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-white">
                  {setlist?.name}
                </h2>
                {settings.showHelperText && (
                  <p className="text-xs text-slate-400">
                    Tap any song to jump immediately
                  </p>
                )}
              </div>
              <button
                onClick={() => setQueueOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {queue.map((entry, idx) => {
                const active = idx === clampedIndex;
                return (
                  <button
                    key={entry.item?.id ?? `${entry.song.id}-${idx}`}
                    onClick={() => {
                      goToIndex(idx);
                      setQueueOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-amber-500/20 border border-amber-400/40 text-amber-200"
                        : "hover:bg-white/6 border border-transparent text-slate-200"
                    }`}
                  >
                    <span className="w-5 font-mono text-xs text-slate-400">
                      {idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {entry.song.title}
                      </div>
                      {settings.showArtistNames && entry.song.artist && (
                        <div className="text-[11px] text-slate-400 truncate">
                          {entry.song.artist}
                        </div>
                      )}
                    </div>
                    <span className="rounded bg-white/8 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                      {active
                        ? capoState.soundingKey
                        : gigKey(entry, settings.accidentalPreference)
                            .soundingKey}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
