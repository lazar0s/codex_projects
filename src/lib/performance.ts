import type { Setlist, Song, SetlistSongItem, AccidentalPreference } from '../types/models';
import { computeCapoState } from './chordpro/musicTheory';

export type Entry = { item: SetlistSongItem | null; song: Song };

export function playableQueue(setlist: Setlist | undefined, songs: Song[]) {
  const available = new Map(songs.map((song) => [song.id, song]));
  const queue: Entry[] = [];
  let missing = 0;
  for (const item of setlist?.items ?? []) {
    if (item.type !== 'song') continue;
    const song = available.get(item.songId);
    if (song) queue.push({ item, song });
    else missing++;
  }
  return { queue, missing };
}

export function gigKey({ song, item }: Entry, preference: AccidentalPreference) {
  return computeCapoState(
    song.key,
    item?.transposeOverride ?? 0,
    item?.capoOverride ?? song.capo,
    preference,
  );
}

export interface Session {
  songId: string;
  title: string;
  updatedAt: string;
  setlistId?: string;
  itemId?: string;
  progress: number;
  transpose: number;
  capo: number;
  speed: number;
}

export function resolveSession(saved: Session, songs: Song[], lists: Setlist[]) {
  const song = songs.find((s) => s.id === saved.songId);
  const list = lists.find((s) => s.id === saved.setlistId);
  if (
    !song ||
    (saved.setlistId &&
      !list?.items.some(
        (i) => i.type === 'song' && i.id === saved.itemId && i.songId === saved.songId,
      ))
  )
    return 'missing';
  return saved.updatedAt === song.updatedAt ? 'ready' : 'changed';
}

// One small device-only checkpoint. Never write scroll frames to the sync outbox.
const storageKey = 'setlist-studio.performance.v1';
export function readSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    return s &&
      typeof s.songId === 'string' &&
      typeof s.title === 'string' &&
      typeof s.updatedAt === 'string' &&
      [s.progress, s.transpose, s.capo, s.speed].every(Number.isFinite) &&
      s.progress >= 0 &&
      s.progress <= 1 &&
      s.speed >= 0.25 &&
      s.speed <= 3 &&
      Number.isInteger(s.capo) &&
      s.capo >= 0 &&
      s.capo <= 11
      ? s
      : null;
  } catch {
    return null;
  }
}

export function checkpoint(value: Session | null) {
  try {
    if (value) localStorage.setItem(storageKey, JSON.stringify(value));
    else localStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}
