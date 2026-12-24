import { useEffect, useRef, type RefObject } from 'react';
import { checkpoint, type Session } from '../lib/performance';
import type { Song } from '../types/models';

export function usePerformanceCheckpoint(
  scrollContainerRef: RefObject<HTMLDivElement>,
  restored: Session | undefined,
  currentSong: Song | undefined,
  setlistId: string | undefined,
  itemId: string | undefined,
  liveTranspose: number,
  liveCapo: number,
  speed: number,
  notify: (text: string, tone: 'error') => void,
) {
  const leaving = useRef(false);
  const warned = useRef(false);
  useEffect(() => {
    if (!restored) return;
    const frame = requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (el) el.scrollTop = restored.progress * (el.scrollHeight - el.clientHeight);
    });
    return () => cancelAnimationFrame(frame);
  }, [restored]);

  useEffect(() => {
    if (!currentSong) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    let last = -1;
    const save = () => {
      if (leaving.current) return;
      const distance = el.scrollHeight - el.clientHeight;
      const progress = distance > 0 ? Math.max(0, Math.min(1, el.scrollTop / distance)) : 0;
      if (last === progress) return;
      const ok = checkpoint({
        setlistId,
        itemId,
        songId: currentSong.id,
        title: currentSong.title,
        updatedAt: currentSong.updatedAt,
        progress,
        transpose: liveTranspose,
        capo: liveCapo,
        speed,
      });
      if (!ok && !warned.current) {
        warned.current = true;
        notify('This device could not save the performance position.', 'error');
      }
      last = progress;
    };
    const frame = requestAnimationFrame(save);
    const interval = window.setInterval(save, 1000);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(interval);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
    };
  }, [currentSong, itemId, setlistId, liveTranspose, liveCapo, speed, notify]);

  return leaving;
}
