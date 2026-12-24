import {
  useCallback,
  useEffect,
  useRef,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import {
  detectThomannHardwareMode,
  normalizePedalKey,
  resolvePedalKeyInput,
} from '../lib/footswitch';
import type { AppSettings, ExtendedPedalAction } from '../types/models';

export interface PedalDiagnosticEvent {
  side: 'left' | 'right' | 'center';
  rawKey: string;
  modeLabel: string;
  triggerType: 'tap' | 'hold' | 'wake-chord';
  action: ExtendedPedalAction | 'none';
  timestamp: number;
}

interface UseStageControlsOptions {
  settings: AppSettings;
  disabled?: boolean;
  onExecuteAction: (
    action: ExtendedPedalAction,
    meta: { side: 'left' | 'right' | 'center'; triggerType: 'tap' | 'hold' },
  ) => void;
  onPedalDiagnostic?: (diag: PedalDiagnosticEvent) => void;
  onExit?: () => void;
}

const STANDBY_WAKE_CHORD_WINDOW_MS = 95;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select' || target.isContentEditable) {
    return true;
  }
  if (tag === 'input') {
    const type = (target as HTMLInputElement).type?.toLowerCase();
    // Range sliders / checkboxes on stage should NOT block Bluetooth pedal keys!
    return type !== 'range' && type !== 'checkbox' && type !== 'radio' && type !== 'color';
  }
  return false;
}

export function useStageControls({
  settings,
  disabled = false,
  onExecuteAction,
  onPedalDiagnostic,
  onExit,
}: UseStageControlsOptions) {
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastTriggerAtRef = useRef<number>(0);

  const activeHoldRef = useRef<{
    side: 'left' | 'right';
    rawKey: string;
    downAt: number;
    timerId: number | null;
    holdFired: boolean;
    cancelledByChord: boolean;
  } | null>(null);

  const emitAction = useCallback(
    (
      action: ExtendedPedalAction,
      side: 'left' | 'right' | 'center',
      rawKey: string,
      triggerType: 'tap' | 'hold',
    ) => {
      const now = Date.now();
      const debounce = Math.max(0, settings.pedalDebounceMs || 0);
      if (triggerType === 'tap' && now - lastTriggerAtRef.current < debounce) {
        return;
      }
      lastTriggerAtRef.current = now;

      const detected = detectThomannHardwareMode(rawKey);
      onPedalDiagnostic?.({
        side,
        rawKey: formatKeyBadge(rawKey),
        modeLabel: detected.modeLabel,
        triggerType,
        action,
        timestamp: now,
      });

      if (action !== 'none') {
        onExecuteAction(action, { side, triggerType });
      }
    },
    [settings.pedalDebounceMs, onExecuteAction, onPedalDiagnostic],
  );

  const triggerPedalSide = useCallback(
    (side: 'left' | 'right', rawKey: string, triggerType: 'tap' | 'hold') => {
      const tapAction =
        side === 'left' ? settings.pedalLeftAction : settings.pedalRightAction;
      const holdAction =
        side === 'left'
          ? settings.pedalLeftHoldAction
          : settings.pedalRightHoldAction;
      const chosen =
        triggerType === 'hold' && holdAction !== 'none' ? holdAction : tapAction;
      emitAction(chosen, side, rawKey, triggerType);
    },
    [
      settings.pedalLeftAction,
      settings.pedalRightAction,
      settings.pedalLeftHoldAction,
      settings.pedalRightHoldAction,
      emitAction,
    ],
  );

  // Capture-phase keyboard / HID footswitch listener
  useEffect(() => {
    if (disabled) return;

    const clearHoldTimer = () => {
      if (activeHoldRef.current?.timerId !== null && activeHoldRef.current?.timerId !== undefined) {
        window.clearTimeout(activeHoldRef.current.timerId);
        activeHoldRef.current.timerId = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target) || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (e.key === 'Escape' && onExit) {
        e.preventDefault();
        e.stopPropagation();
        onExit();
        return;
      }

      if ((e.key === 'h' || e.key === 'H') && settings.pedalProfile !== 'custom') {
        e.preventDefault();
        e.stopPropagation();
        emitAction('toggleHud', 'center', e.key, 'tap');
        return;
      }

      const resolved = resolvePedalKeyInput(e.key, e.code, settings);
      if (!resolved) return;

      // Prevent focused HUD <button> elements from receiving synthetic click on Space/Enter!
      e.preventDefault();
      e.stopPropagation();

      if (e.repeat) {
        return;
      }

      const normKey = normalizePedalKey(e.key, e.code);
      const now = Date.now();

      if (resolved.kind === 'direct') {
        emitAction(resolved.action, 'center', normKey, 'tap');
        return;
      }

      const side = resolved.side;
      const existing = activeHoldRef.current;

      // Thomann Pageturn Standby-Wake Chord Guard:
      // Pressing Left + Right pedals simultaneously wakes the unit from 20-min standby.
      if (
        existing &&
        existing.side !== side &&
        now - existing.downAt <= STANDBY_WAKE_CHORD_WINDOW_MS
      ) {
        clearHoldTimer();
        existing.cancelledByChord = true;
        onPedalDiagnostic?.({
          side: 'center',
          rawKey: 'Left + Right',
          modeLabel: 'Thomann Standby Wake Chord',
          triggerType: 'wake-chord',
          action: 'none',
          timestamp: now,
        });
        return;
      }

      const holdAction =
        side === 'left'
          ? settings.pedalLeftHoldAction
          : settings.pedalRightHoldAction;

      // Zero-latency immediate tap when no Hold action is assigned to this pedal
      if (!holdAction || holdAction === 'none') {
        triggerPedalSide(side, normKey, 'tap');
        return;
      }

      clearHoldTimer();
      const holdMs = Math.max(280, Math.min(1500, settings.pedalHoldDurationMs || 500));

      const timerId = window.setTimeout(() => {
        if (activeHoldRef.current && !activeHoldRef.current.cancelledByChord) {
          activeHoldRef.current.holdFired = true;
          triggerPedalSide(side, normKey, 'hold');
        }
      }, holdMs);

      activeHoldRef.current = {
        side,
        rawKey: normKey,
        downAt: now,
        timerId,
        holdFired: false,
        cancelledByChord: false,
      };
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const pending = activeHoldRef.current;
      if (!pending) return;

      const resolved = resolvePedalKeyInput(e.key, e.code, settings);
      if (!resolved || resolved.kind !== 'pedal' || resolved.side !== pending.side) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      clearHoldTimer();
      activeHoldRef.current = null;

      if (!pending.holdFired && !pending.cancelledByChord) {
        triggerPedalSide(pending.side, pending.rawKey, 'tap');
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    return () => {
      clearHoldTimer();
      activeHoldRef.current = null;
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
    };
  }, [
    disabled,
    settings,
    emitAction,
    triggerPedalSide,
    onPedalDiagnostic,
    onExit,
  ]);

  // Web Media Session API (Thomann Pageturn Mode 4 Multimedia Track Controls on iPad/Android/Desktop)
  useEffect(() => {
    if (
      disabled ||
      !settings.pedalMediaSessionEnabled ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return;
    }

    const ms = navigator.mediaSession;
    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported media session action on this browser
      }
    };

    safeSet('previoustrack', () =>
      triggerPedalSide('left', 'MediaTrackPrevious', 'tap'),
    );
    safeSet('nexttrack', () =>
      triggerPedalSide('right', 'MediaTrackNext', 'tap'),
    );
    safeSet('play', () =>
      emitAction('toggleAutoScroll', 'center', 'MediaPlayPause', 'tap'),
    );
    safeSet('pause', () =>
      emitAction('toggleAutoScroll', 'center', 'MediaPlayPause', 'tap'),
    );

    return () => {
      safeSet('previoustrack', null);
      safeSet('nexttrack', null);
      safeSet('play', null);
      safeSet('pause', null);
    };
  }, [
    disabled,
    settings.pedalMediaSessionEnabled,
    triggerPedalSide,
    emitAction,
  ]);

  // Touch swipe left / right
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt < 500 && Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) {
      if (dx < 0) {
        onExecuteAction('nextSong', { side: 'right', triggerType: 'tap' });
      } else {
        onExecuteAction('prevSong', { side: 'left', triggerType: 'tap' });
      }
    }
  };

  // Mouse Click Pedal Mode (for footswitches emitting Left-Click / Right-Click)
  const onCanvasMouseDown = (e: MouseEvent) => {
    if (disabled || !settings.pedalMouseClickMode) return;
    if (e.button === 0) {
      e.preventDefault();
      triggerPedalSide('left', 'MouseLeft', 'tap');
    } else if (e.button === 2) {
      e.preventDefault();
      triggerPedalSide('right', 'MouseRight', 'tap');
    }
  };

  const onCanvasContextMenu = (e: MouseEvent) => {
    if (disabled || !settings.pedalMouseClickMode) return;
    e.preventDefault();
  };

  return {
    onTouchStart,
    onTouchEnd,
    onCanvasMouseDown,
    onCanvasContextMenu,
  };
}

export function formatKeyBadge(key: string): string {
  if (key === ' ') return 'Space';
  if (key === 'ArrowRight') return '→';
  if (key === 'ArrowLeft') return '←';
  if (key === 'ArrowUp') return '↑';
  if (key === 'ArrowDown') return '↓';
  if (key === 'PageDown') return 'PgDn';
  if (key === 'PageUp') return 'PgUp';
  if (key === 'MediaTrackNext') return '⏭ Next';
  if (key === 'MediaTrackPrevious') return '⏮ Prev';
  if (key === 'MediaPlayPause') return '⏯ Media';
  if (key === 'AudioVolumeUp') return 'Vol+';
  if (key === 'AudioVolumeDown') return 'Vol-';
  if (key === 'MouseLeft') return 'L-Click';
  if (key === 'MouseRight') return 'R-Click';
  return key;
}
