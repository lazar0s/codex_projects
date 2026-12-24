import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  findNextDropTarget,
  findPrevDropTarget,
  normalizeDropTargets,
  type DropPointTarget,
} from '../lib/dropPoints';

interface UseAutoScrollOptions {
  containerRef: RefObject<HTMLElement | null>;
  durationSec: number;
  initialSpeed?: number;
  resetKey: string;
}

export interface ScrollEdgeState {
  atTop: boolean;
  atBottom: boolean;
  canScroll: boolean;
}

export interface StepScrollOutcome {
  moved: boolean;
  label?: string;
  usedDropPoint: boolean;
}

const EDGE_TOLERANCE_PX = 20;
const DROP_TOP_OFFSET_PX = 22;

export function scrollRate(distance: number, durationSec: number) {
  return distance / ((durationSec > 0 ? durationSec : 180) * 0.85);
}

export function useAutoScroll({
  containerRef,
  durationSec,
  initialSpeed = 1.0,
  resetKey,
}: UseAutoScrollOptions) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(initialSpeed);
  const [progress, setProgress] = useState(0);
  const [reachedEnd, setReachedEnd] = useState(false);

  const floatPosRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const speedRef = useRef(speedMultiplier);

  useEffect(() => {
    speedRef.current = speedMultiplier;
  }, [speedMultiplier]);

  useEffect(() => {
    setSpeedMultiplier(initialSpeed || 1.0);
  }, [initialSpeed, resetKey]);

  const syncScrollMetrics = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    setProgress(maxScroll > 0 ? Math.min(1, el.scrollTop / maxScroll) : 0);
    // Show bottom banner ONLY when the song has scrollable overflow AND user reached the end
    setReachedEnd(
      maxScroll > EDGE_TOLERANCE_PX && el.scrollTop >= maxScroll - EDGE_TOLERANCE_PX,
    );
  }, [containerRef]);

  const stop = useCallback(() => {
    setIsPlaying(false);
    lastTsRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const scrollToTop = useCallback(() => {
    const el = containerRef.current;
    if (el) {
      el.scrollTo({ top: 0, behavior: 'smooth' });
      floatPosRef.current = 0;
      setProgress(0);
      setReachedEnd(false);
    }
  }, [containerRef]);

  // Reset scroll & pause when switching songs
  useEffect(() => {
    stop();
    const el = containerRef.current;
    if (el) {
      el.scrollTop = 0;
      floatPosRef.current = 0;
      setProgress(0);
      setReachedEnd(false);
    }
  }, [resetKey, containerRef, stop]);

  const toggle = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev) {
        const el = containerRef.current;
        if (el) {
          floatPosRef.current = el.scrollTop;
        }
        lastTsRef.current = null;
      }
      return !prev;
    });
  }, [containerRef]);

  const adjustSpeed = useCallback((delta: number) => {
    setSpeedMultiplier((prev) => {
      const next = Math.round((prev + delta) * 20) / 20;
      return Math.max(0.25, Math.min(3.0, next));
    });
  }, []);

  const getEdgeState = useCallback((): ScrollEdgeState => {
    const el = containerRef.current;
    if (!el) {
      return { atTop: true, atBottom: true, canScroll: false };
    }
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxScroll <= EDGE_TOLERANCE_PX) {
      return { atTop: true, atBottom: true, canScroll: false };
    }
    return {
      atTop: el.scrollTop <= EDGE_TOLERANCE_PX,
      atBottom: el.scrollTop >= maxScroll - EDGE_TOLERANCE_PX,
      canScroll: true,
    };
  }, [containerRef]);

  const getDropPointTargets = useCallback((): DropPointTarget[] => {
    const el = containerRef.current;
    if (!el) return [];
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    const containerRect = el.getBoundingClientRect();
    const nodes = el.querySelectorAll<HTMLElement>('[data-drop-point="true"]');
    if (nodes.length === 0) return [];

    const raw: Array<{ top: number; label: string }> = [];
    nodes.forEach((node) => {
      const rect = node.getBoundingClientRect();
      const targetTop = rect.top - containerRect.top + el.scrollTop - DROP_TOP_OFFSET_PX;
      raw.push({
        top: targetTop,
        label: node.dataset.dropLabel || '',
      });
    });

    return normalizeDropTargets(raw, maxScroll);
  }, [containerRef]);

  // Listen to scroll, resize, and manual wheel/touch interrupts
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleScroll = () => {
      syncScrollMetrics();
      if (!isPlaying) {
        floatPosRef.current = el.scrollTop;
      }
    };

    const handleManualInterrupt = () => {
      if (isPlaying) {
        floatPosRef.current = el.scrollTop;
        stop();
      }
    };

    let distance = el.scrollHeight - el.clientHeight;
    const onResize = () => {
      const next = el.scrollHeight - el.clientHeight;
      if (distance > 0 && next > 0 && distance !== next) {
        floatPosRef.current = Math.min(next, (floatPosRef.current * next) / distance);
        el.scrollTop = floatPosRef.current;
      }
      distance = next;
      syncScrollMetrics();
    };
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    syncScrollMetrics();
    el.addEventListener('scroll', handleScroll, { passive: true });
    el.addEventListener('wheel', handleManualInterrupt, { passive: true });
    el.addEventListener('touchstart', handleManualInterrupt, { passive: true });
    window.addEventListener('resize', onResize);

    return () => {
      observer?.disconnect();
      el.removeEventListener('scroll', handleScroll);
      el.removeEventListener('wheel', handleManualInterrupt);
      el.removeEventListener('touchstart', handleManualInterrupt);
      window.removeEventListener('resize', onResize);
    };
  }, [containerRef, isPlaying, stop, syncScrollMetrics, resetKey]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastTsRef.current = null;
      return;
    }

    const step = (ts: number) => {
      const el = containerRef.current;
      if (!el) return;

      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
        floatPosRef.current = el.scrollTop;
      }

      const dtSec = Math.min(0.1, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll <= 0) {
        stop();
        return;
      }

      const basePxPerSec = scrollRate(maxScroll, durationSec);
      floatPosRef.current += basePxPerSec * speedRef.current * dtSec;

      if (floatPosRef.current >= maxScroll) {
        el.scrollTop = maxScroll;
        setProgress(1);
        setReachedEnd(maxScroll > EDGE_TOLERANCE_PX);
        stop();
        return;
      }

      el.scrollTop = floatPosRef.current;
      setProgress(Math.min(1, floatPosRef.current / maxScroll));
      setReachedEnd(
        maxScroll > EDGE_TOLERANCE_PX && floatPosRef.current >= maxScroll - EDGE_TOLERANCE_PX,
      );
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, containerRef, durationSec, stop]);

  const scrollByFraction = useCallback(
    (fraction: number) => {
      const el = containerRef.current;
      if (!el) return;
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const delta = el.clientHeight * fraction;
      const target = Math.max(0, Math.min(maxScroll, el.scrollTop + delta));
      el.scrollTo({ top: target, behavior: 'smooth' });
      floatPosRef.current = target;
    },
    [containerRef],
  );

  /**
   * Smart forward scroll: snaps to custom `{drop}` markers if the song has any;
   * otherwise scrolls down by `fallbackFraction` of viewport height.
   */
  const stepForward = useCallback(
    (fallbackFraction: number): StepScrollOutcome => {
      const el = containerRef.current;
      if (!el) return { moved: false, usedDropPoint: false };

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll <= EDGE_TOLERANCE_PX || el.scrollTop >= maxScroll - EDGE_TOLERANCE_PX) {
        return { moved: false, usedDropPoint: false };
      }

      const dropTargets = getDropPointTargets();
      if (dropTargets.length > 0) {
        const decision = findNextDropTarget(dropTargets, el.scrollTop, maxScroll);
        if (!decision) return { moved: false, usedDropPoint: true };
        el.scrollTo({ top: decision.targetTop, behavior: 'smooth' });
        floatPosRef.current = decision.targetTop;
        return {
          moved: true,
          label: decision.label,
          usedDropPoint: decision.isDropPoint,
        };
      }

      scrollByFraction(Math.abs(fallbackFraction));
      return { moved: true, usedDropPoint: false };
    },
    [containerRef, getDropPointTargets, scrollByFraction],
  );

  /**
   * Smart backward scroll: snaps back to previous `{drop}` marker if the song has any;
   * otherwise scrolls up by `fallbackFraction` of viewport height.
   */
  const stepBackward = useCallback(
    (fallbackFraction: number): StepScrollOutcome => {
      const el = containerRef.current;
      if (!el) return { moved: false, usedDropPoint: false };

      if (el.scrollTop <= EDGE_TOLERANCE_PX) {
        return { moved: false, usedDropPoint: false };
      }

      const dropTargets = getDropPointTargets();
      if (dropTargets.length > 0) {
        const decision = findPrevDropTarget(dropTargets, el.scrollTop);
        if (!decision) return { moved: false, usedDropPoint: true };
        el.scrollTo({ top: decision.targetTop, behavior: 'smooth' });
        floatPosRef.current = decision.targetTop;
        return {
          moved: true,
          label: decision.label,
          usedDropPoint: decision.isDropPoint,
        };
      }

      scrollByFraction(-Math.abs(fallbackFraction));
      return { moved: true, usedDropPoint: false };
    },
    [containerRef, getDropPointTargets, scrollByFraction],
  );

  return {
    isPlaying,
    speedMultiplier,
    setSpeedMultiplier,
    adjustSpeed,
    progress,
    reachedEnd,
    toggle,
    stop,
    scrollToTop,
    scrollByFraction,
    stepForward,
    stepBackward,
    getEdgeState,
  };
}
