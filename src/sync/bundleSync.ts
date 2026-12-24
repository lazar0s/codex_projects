import { db } from '../db/database';
import { generateId } from '../db/repository';
import type { Band, Setlist, Song } from '../types/models';
import type { BandShareBundle, ImportSummary } from './types';

export function buildBundle(params: {
  label?: string;
  bands?: Band[];
  songs?: Song[];
  setlists?: Setlist[];
}): BandShareBundle {
  return {
    schemaVersion: 1,
    sourceApp: 'setlist-studio',
    exportedAt: new Date().toISOString(),
    label: params.label,
    bands: params.bands ?? [],
    songs: params.songs ?? [],
    setlists: params.setlists ?? [],
  };
}

export async function exportFullBundle(bandId?: string | null): Promise<BandShareBundle> {
  const [allBands, allSongs, allSetlists] = await Promise.all([
    db.bands.toArray(),
    db.songs.toArray(),
    db.setlists.toArray(),
  ]);

  const activeBands = allBands.filter((b) => b.deletedAt === null);
  const activeSongs = allSongs.filter((s) => s.deletedAt === null);
  const activeSetlists = allSetlists.filter((s) => s.deletedAt === null);

  if (!bandId) {
    return buildBundle({
      label: 'Full Setlist Studio Backup',
      bands: activeBands,
      songs: activeSongs,
      setlists: activeSetlists,
    });
  }

  const band = activeBands.find((b) => b.id === bandId);
  const bandSetlists = activeSetlists.filter((s) => s.bandId === bandId);
  const referencedSongIds = new Set<string>();
  for (const sl of bandSetlists) {
    for (const item of sl.items) {
      if (item.type === 'song') referencedSongIds.add(item.songId);
    }
  }
  const bandSongs = activeSongs.filter(
    (s) => s.bandId === bandId || referencedSongIds.has(s.id),
  );

  return buildBundle({
    label: band ? `${band.name} Bundle` : 'Band Bundle',
    bands: band ? [band] : [],
    songs: bandSongs,
    setlists: bandSetlists,
  });
}

export function validateAndParseBundle(rawJson: string): BandShareBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Expected a valid .setlist.json bundle.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Bundle root must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || obj.sourceApp !== 'setlist-studio') {
    throw new Error('Unsupported bundle format or schema version.');
  }

  const bands = Array.isArray(obj.bands) ? (obj.bands as Band[]) : [];
  const songs = Array.isArray(obj.songs) ? (obj.songs as Song[]) : [];
  const setlists = Array.isArray(obj.setlists) ? (obj.setlists as Setlist[]) : [];

  for (const song of songs) {
    if (!song || typeof song.id !== 'string' || typeof song.title !== 'string') {
      throw new Error('Bundle contains an invalid song entry.');
    }
  }
  for (const setlist of setlists) {
    if (!setlist || typeof setlist.id !== 'string' || typeof setlist.name !== 'string') {
      throw new Error('Bundle contains an invalid setlist entry.');
    }
  }

  return {
    schemaVersion: 1,
    sourceApp: 'setlist-studio',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    label: typeof obj.label === 'string' ? obj.label : undefined,
    bands,
    songs,
    setlists,
  };
}

function isNewer(incomingIso: string, existingIso: string): boolean {
  const incomingMs = Date.parse(incomingIso);
  const existingMs = Date.parse(existingIso);
  if (Number.isNaN(incomingMs)) return false;
  if (Number.isNaN(existingMs)) return true;
  return incomingMs > existingMs;
}

export async function importBundleIntoDb(
  bundle: BandShareBundle,
  mode: 'merge' | 'copy' = 'merge',
): Promise<ImportSummary> {
  const summary: ImportSummary = {
    bandsAdded: 0,
    bandsUpdated: 0,
    songsAdded: 0,
    songsUpdated: 0,
    setlistsAdded: 0,
    setlistsUpdated: 0,
    skippedOlder: 0,
  };

  const now = new Date().toISOString();

  await db.transaction('rw', [db.bands, db.songs, db.setlists], async () => {
    const bandIdMap = new Map<string, string>();
    const songIdMap = new Map<string, string>();

    for (const band of bundle.bands) {
      if (mode === 'copy') {
        const newId = generateId('band');
        bandIdMap.set(band.id, newId);
        await db.bands.put({
          ...band,
          id: newId,
          bandId: newId,
          name: `${band.name} (Imported)`,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncStatus: 'local',
        });
        summary.bandsAdded += 1;
      } else {
        const existing = await db.bands.get(band.id);
        if (!existing) {
          await db.bands.put({ ...band, syncStatus: 'local' });
          summary.bandsAdded += 1;
        } else if (isNewer(band.updatedAt, existing.updatedAt)) {
          await db.bands.put({ ...band, syncStatus: 'local' });
          summary.bandsUpdated += 1;
        } else {
          summary.skippedOlder += 1;
        }
      }
    }

    for (const song of bundle.songs) {
      if (mode === 'copy') {
        const newId = generateId('song');
        songIdMap.set(song.id, newId);
        const mappedBand = song.bandId ? bandIdMap.get(song.bandId) ?? song.bandId : null;
        await db.songs.put({
          ...song,
          id: newId,
          bandId: mappedBand,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncStatus: 'local',
        });
        summary.songsAdded += 1;
      } else {
        const existing = await db.songs.get(song.id);
        if (!existing) {
          await db.songs.put({ ...song, syncStatus: 'local' });
          summary.songsAdded += 1;
        } else if (isNewer(song.updatedAt, existing.updatedAt)) {
          await db.songs.put({ ...song, syncStatus: 'local' });
          summary.songsUpdated += 1;
        } else {
          summary.skippedOlder += 1;
        }
      }
    }

    for (const setlist of bundle.setlists) {
      if (mode === 'copy') {
        const newId = generateId('setlist');
        const mappedBand = setlist.bandId
          ? bandIdMap.get(setlist.bandId) ?? setlist.bandId
          : null;
        await db.setlists.put({
          ...setlist,
          id: newId,
          bandId: mappedBand,
          name: `${setlist.name} (Imported)`,
          items: setlist.items.map((item) =>
            item.type === 'song'
              ? {
                  ...item,
                  id: generateId('item'),
                  songId: songIdMap.get(item.songId) ?? item.songId,
                }
              : { ...item, id: generateId('item') },
          ),
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncStatus: 'local',
        });
        summary.setlistsAdded += 1;
      } else {
        const existing = await db.setlists.get(setlist.id);
        if (!existing) {
          await db.setlists.put({ ...setlist, syncStatus: 'local' });
          summary.setlistsAdded += 1;
        } else if (isNewer(setlist.updatedAt, existing.updatedAt)) {
          await db.setlists.put({ ...setlist, syncStatus: 'local' });
          summary.setlistsUpdated += 1;
        } else {
          summary.skippedOlder += 1;
        }
      }
    }
  });

  return summary;
}

// ---------- UTF-8 Safe Base64URL Share Links ----------

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url: string): string {
  let base64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeShareLink(bundle: BandShareBundle): string {
  const payload = utf8ToBase64Url(JSON.stringify(bundle));
  const origin =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  return `${origin}#share=${payload}`;
}

export function decodeShareLink(hashOrPayload: string): BandShareBundle {
  const rawPayload = hashOrPayload.includes('#share=')
    ? hashOrPayload.split('#share=')[1]
    : hashOrPayload.replace(/^share=/, '');
  const json = base64UrlToUtf8(rawPayload.trim());
  return validateAndParseBundle(json);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
