import { portableSettings, validateBundle } from './validation';
import type { ImportMode } from './types';
import { db } from '../db/database';
import { generateId, updateSettings } from '../db/repository';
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

  return validateBundle(parsed);
}

export async function exportDeviceBackup(includeSettings: boolean): Promise<BandShareBundle> {
  return db.transaction('r', [db.songs, db.setlists, db.bands, db.settings], async () => {
    const data = await exportFullBundle();
    const settings = await db.settings.get('singleton');
    return validateBundle({
      ...data,
      schemaVersion: 2,
      kind: 'personal',
      label: 'Personal backup',
      preferences: includeSettings && settings ? portableSettings(settings) : undefined,
    });
  });
}

export async function previewImport(bundle: BandShareBundle, mode: ImportMode) {
  const localSongs = await db.songs.toArray();
  const localBands = await db.bands.toArray();
  const localSets = await db.setlists.toArray();
  const playable = new Set(
    [...localSongs.filter((s) => !s.deletedAt), ...bundle.songs].map((s) => s.id),
  );
  const missing: string[] = [];
  const conflicts: string[] = [];
  const versions: string[] = [];
  let added = 0,
    replaced = 0,
    skipped = 0;
  for (const [incoming, existing] of [
    [bundle.bands, localBands],
    [bundle.songs, localSongs],
    [bundle.setlists, localSets],
  ] as const) {
    const current = new Map<string, Band | Song | Setlist>();
    for (const entry of existing) current.set(entry.id, entry);
    for (const record of incoming) {
      const match = current.get(record.id);
      if (!match || mode === 'copy') added++;
      else {
        const replace = mode === 'restore' || isNewer(record.updatedAt, match.updatedAt);
        if (replace) replaced++;
        else skipped++;
        versions.push(JSON.stringify([match.id, match.version, match.updatedAt]));
        const label = 'title' in record ? record.title : record.name;
        conflicts.push(label + (replace ? ' — replace local' : ' — keep local'));
        if ('content' in match && !replace && match.deletedAt) playable.delete(match.id);
      }
    }
  }
  for (const list of bundle.setlists) {
    for (const row of list.items) {
      if (row.type === 'song' && !playable.has(row.songId))
        missing.push(list.name + ' · ' + row.songId);
    }
  }
  return { added, replaced, skipped, conflicts, missing, revision: JSON.stringify(versions) };
}

function isNewer(incomingIso: string, existingIso: string): boolean {
  const incomingMs = Date.parse(incomingIso);
  const existingMs = Date.parse(existingIso);
  if (Number.isNaN(incomingMs)) return false;
  if (Number.isNaN(existingMs)) return true;
  return incomingMs > existingMs;
}

export async function importBundleIntoDb(
  input: BandShareBundle,
  mode: ImportMode = 'merge',
  restorePreferences = false,
  revision?: string,
): Promise<ImportSummary> {
  const bundle = validateBundle(input);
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

  await db.transaction(
    'rw',
    [db.bands, db.songs, db.setlists, db.settings, db.syncOutbox],
    async () => {
      if (revision !== undefined && (await previewImport(bundle, mode)).revision !== revision)
        throw new Error('Your library changed. Review the import again.');
      if (mode === 'restore' && restorePreferences && bundle.preferences)
        await updateSettings(bundle.preferences);
      // A replacement supersedes any pending local upload for the previous record.
      const clearPending = (type: string, id: string) =>
        db.syncOutbox.where('[entityType+entityId]').equals([type, id]).delete();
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
          } else if (mode === 'restore' || isNewer(band.updatedAt, existing.updatedAt)) {
            await clearPending('band', band.id);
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
          const mappedBand = song.bandId ? (bandIdMap.get(song.bandId) ?? song.bandId) : null;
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
          } else if (mode === 'restore' || isNewer(song.updatedAt, existing.updatedAt)) {
            await clearPending('song', song.id);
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
            ? (bandIdMap.get(setlist.bandId) ?? setlist.bandId)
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
          } else if (mode === 'restore' || isNewer(setlist.updatedAt, existing.updatedAt)) {
            await clearPending('setlist', setlist.id);
            await db.setlists.put({ ...setlist, syncStatus: 'local' });
            summary.setlistsUpdated += 1;
          } else {
            summary.skippedOlder += 1;
          }
        }
      }
    },
  );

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
  if (bundle.schemaVersion !== 1 || bundle.preferences)
    throw new Error('Personal backups cannot be shared as links.');
  const payload = utf8ToBase64Url(JSON.stringify(bundle));
  const origin =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  return `${origin}#share=${payload}`;
}

export function decodeShareLink(hashOrPayload: string): BandShareBundle {
  const rawPayload = hashOrPayload.includes('#share=')
    ? hashOrPayload.split('#share=')[1]
    : hashOrPayload.replace(/^share=/, '');
  const json = base64UrlToUtf8(rawPayload.trim());
  const bundle = validateAndParseBundle(json);
  if (bundle.schemaVersion !== 1) throw new Error('Open personal backups from a file.');
  return bundle;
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
