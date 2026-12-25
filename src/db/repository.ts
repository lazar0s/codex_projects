import { db } from "./database";
import { stripGreekCapitalAccents } from "../lib/greekText";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type Band,
  type EntityType,
  type Setlist,
  type Song,
  type SyncOutboxEntry,
} from "../types/models";

export function generateId(prefix = "id"): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

async function enqueueOutbox(
  entityType: EntityType,
  entityId: string,
  operation: "upsert" | "delete",
  payloadVersion: number,
): Promise<void> {
  const existing = await db.syncOutbox
    .where("[entityType+entityId]")
    .equals([entityType, entityId])
    .first();

  const now = new Date().toISOString();
  const entry: SyncOutboxEntry = existing
    ? {
        ...existing,
        operation,
        payloadVersion,
        createdAt: now,
      }
    : {
        id: generateId("out"),
        entityType,
        entityId,
        operation,
        payloadVersion,
        createdAt: now,
        attempts: 0,
      };

  await db.syncOutbox.put(entry);
}

// ---------- Songs ----------

export type SongInput = Omit<
  Song,
  "id" | "createdAt" | "updatedAt" | "deletedAt" | "version" | "syncStatus"
> & { id?: string };

export async function saveSong(input: SongInput): Promise<Song> {
  const now = new Date().toISOString();
  const normalizedInput: SongInput = {
    ...input,
    title: stripGreekCapitalAccents(input.title),
    artist: stripGreekCapitalAccents(input.artist),
    notes: stripGreekCapitalAccents(input.notes),
    content: stripGreekCapitalAccents(input.content),
  };
  return db.transaction("rw", [db.songs, db.syncOutbox], async () => {
    const existing = normalizedInput.id
      ? await db.songs.get(normalizedInput.id)
      : undefined;
    const record: Song = existing
      ? {
          ...existing,
          ...normalizedInput,
          id: existing.id,
          updatedAt: now,
          deletedAt: null,
          version: existing.version + 1,
          syncStatus: "pending",
        }
      : {
          ...normalizedInput,
          id: normalizedInput.id ?? generateId("song"),
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncStatus: "pending",
        };

    await db.songs.put(record);
    await enqueueOutbox("song", record.id, "upsert", record.version);
    return record;
  });
}

export async function softDeleteSong(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction("rw", [db.songs, db.syncOutbox], async () => {
    const existing = await db.songs.get(id);
    if (!existing) return;
    const updated: Song = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
      version: existing.version + 1,
      syncStatus: "pending",
    };
    await db.songs.put(updated);
    await enqueueOutbox("song", id, "delete", updated.version);
  });
}

export async function duplicateSong(id: string): Promise<Song | null> {
  const source = await db.songs.get(id);
  if (!source) return null;
  return saveSong({
    bandId: source.bandId,
    title: `${source.title} (Copy)`,
    artist: source.artist,
    content: source.content,
    syncedLyrics: source.syncedLyrics,
    key: source.key,
    capo: source.capo,
    tempo: source.tempo,
    timeSignature: source.timeSignature,
    durationSec: source.durationSec,
    tags: [...source.tags],
    notes: source.notes,
    defaultScrollSpeed: source.defaultScrollSpeed,
  });
}

// ---------- Setlists ----------

export type SetlistInput = Omit<
  Setlist,
  "id" | "createdAt" | "updatedAt" | "deletedAt" | "version" | "syncStatus"
> & { id?: string };

export async function saveSetlist(input: SetlistInput): Promise<Setlist> {
  const now = new Date().toISOString();
  const normalizedInput: SetlistInput = {
    ...input,
    name: stripGreekCapitalAccents(input.name),
    venue: stripGreekCapitalAccents(input.venue),
    notes: stripGreekCapitalAccents(input.notes),
    items: input.items.map((item) =>
      item.type === "section"
        ? { ...item, label: stripGreekCapitalAccents(item.label) }
        : item.stageNote
          ? { ...item, stageNote: stripGreekCapitalAccents(item.stageNote) }
          : item,
    ),
  };
  return db.transaction("rw", [db.setlists, db.syncOutbox], async () => {
    const existing = normalizedInput.id
      ? await db.setlists.get(normalizedInput.id)
      : undefined;
    const record: Setlist = existing
      ? {
          ...existing,
          ...normalizedInput,
          id: existing.id,
          updatedAt: now,
          deletedAt: null,
          version: existing.version + 1,
          syncStatus: "pending",
        }
      : {
          ...normalizedInput,
          id: normalizedInput.id ?? generateId("setlist"),
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncStatus: "pending",
        };

    await db.setlists.put(record);
    await enqueueOutbox("setlist", record.id, "upsert", record.version);
    return record;
  });
}

export function saveGigOverride(
  setlistId: string,
  itemId: string,
  songId: string,
  transpose: number,
  capo: number,
) {
  return db.transaction("rw", [db.setlists, db.syncOutbox], async () => {
    const setlist = await db.setlists.get(setlistId);
    if (
      !setlist ||
      setlist.deletedAt ||
      !setlist.items.some(
        (i) => i.type === "song" && i.id === itemId && i.songId === songId,
      )
    )
      throw new Error("This setlist entry has changed.");
    return saveSetlist({
      ...setlist,
      items: setlist.items.map((item) =>
        item.id === itemId && item.type === "song"
          ? { ...item, transposeOverride: transpose, capoOverride: capo }
          : item,
      ),
    });
  });
}

export async function softDeleteSetlist(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction("rw", [db.setlists, db.syncOutbox], async () => {
    const existing = await db.setlists.get(id);
    if (!existing) return;
    const updated: Setlist = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
      version: existing.version + 1,
      syncStatus: "pending",
    };
    await db.setlists.put(updated);
    await enqueueOutbox("setlist", id, "delete", updated.version);
  });
}

export async function duplicateSetlist(id: string): Promise<Setlist | null> {
  const source = await db.setlists.get(id);
  if (!source) return null;
  return saveSetlist({
    bandId: source.bandId,
    name: `${source.name} (Copy)`,
    venue: source.venue,
    gigDate: source.gigDate,
    notes: source.notes,
    items: source.items.map((item) => ({ ...item, id: generateId("item") })),
  });
}

// ---------- Bands ----------

export type BandInput = Omit<
  Band,
  "id" | "createdAt" | "updatedAt" | "deletedAt" | "version" | "syncStatus"
> & { id?: string };

export async function saveBand(input: BandInput): Promise<Band> {
  const now = new Date().toISOString();
  return db.transaction("rw", [db.bands, db.syncOutbox], async () => {
    const existing = input.id ? await db.bands.get(input.id) : undefined;
    const bandId = existing?.id ?? input.id ?? generateId("band");
    const record: Band = existing
      ? {
          ...existing,
          ...input,
          id: bandId,
          bandId,
          updatedAt: now,
          deletedAt: null,
          version: existing.version + 1,
          syncStatus: "pending",
        }
      : {
          ...input,
          id: bandId,
          bandId,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          version: 1,
          syncStatus: "pending",
        };

    await db.bands.put(record);
    await enqueueOutbox("band", record.id, "upsert", record.version);
    return record;
  });
}

export async function softDeleteBand(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    "rw",
    [db.bands, db.syncOutbox, db.settings],
    async () => {
      const existing = await db.bands.get(id);
      if (!existing) return;
      const updated: Band = {
        ...existing,
        deletedAt: now,
        updatedAt: now,
        version: existing.version + 1,
        syncStatus: "pending",
      };
      await db.bands.put(updated);
      await enqueueOutbox("band", id, "delete", updated.version);
      const currentSettings = await db.settings.get("singleton");
      if (currentSettings && currentSettings.activeBandFilter === id) {
        await db.settings.put({
          ...currentSettings,
          activeBandFilter: "all",
        });
      }
    },
  );
}

// ---------- Settings ----------

export async function updateSettings(
  patch: Partial<Omit<AppSettings, "id">>,
): Promise<AppSettings> {
  return db.transaction("rw", db.settings, async () => {
    const current = (await db.settings.get("singleton")) ?? DEFAULT_SETTINGS;
    const next: AppSettings = {
      ...current,
      ...patch,
      id: "singleton",
      pedalMapping: patch.pedalMapping
        ? { ...current.pedalMapping, ...patch.pedalMapping }
        : current.pedalMapping,
    };
    await db.settings.put(next);
    return next;
  });
}

// ---------- Active Readers ----------

export async function getActiveSongs(): Promise<Song[]> {
  const all = await db.songs.toArray();
  return all.filter((s) => s.deletedAt === null);
}

export async function getActiveSetlists(): Promise<Setlist[]> {
  const all = await db.setlists.toArray();
  return all.filter((s) => s.deletedAt === null);
}

export async function getActiveBands(): Promise<Band[]> {
  const all = await db.bands.toArray();
  return all.filter((b) => b.deletedAt === null);
}

export async function restoreDeleted(
  type: EntityType,
  id: string,
  version: number,
) {
  return db.transaction(
    "rw",
    [db.songs, db.setlists, db.bands, db.syncOutbox],
    async () => {
      const table =
        type === "song"
          ? db.songs
          : type === "setlist"
            ? db.setlists
            : db.bands;
      const before = await table.get(id);
      if (!before?.deletedAt || before.version !== version)
        throw new Error("This item has changed since deletion.");
      await table.update(id, {
        deletedAt: null,
        version: version + 1,
        updatedAt: new Date().toISOString(),
        syncStatus: "pending",
      });
      await enqueueOutbox(type, id, "upsert", version + 1);
    },
  );
}

export async function referencedBy(id: string) {
  return (await getActiveSetlists())
    .filter((list) =>
      list.items.some((row) => row.type === "song" && row.songId === id),
    )
    .map((list) => list.name);
}

// Save the reviewed selection and optional setlist in a single transaction.
export async function saveBatch(
  songs: SongInput[],
  list?: Omit<SetlistInput, "items">,
) {
  return db.transaction(
    "rw",
    [db.songs, db.setlists, db.syncOutbox],
    async () => {
      const saved: Song[] = [];
      for (const input of songs) saved.push(await saveSong(input));
      if (!list || !saved.length) return;
      return saveSetlist({
        ...list,
        items: [
          { id: generateId("sec"), type: "section", label: "Set 1" },
          ...saved.map((song) => ({
            id: generateId("item"),
            type: "song" as const,
            songId: song.id,
          })),
        ],
      });
    },
  );
}
