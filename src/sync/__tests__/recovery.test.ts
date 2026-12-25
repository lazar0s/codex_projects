import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "../../db/database";
import { createSeedData } from "../../db/seed";
import {
  saveGigOverride,
  saveBatch,
  saveBand,
  saveSong,
  softDeleteBand,
  softDeleteSong,
  restoreDeleted,
  updateSettings,
  referencedBy,
} from "../../db/repository";
import { DEFAULT_SETTINGS } from "../../types/models";
import {
  exportFullBundle,
  exportDeviceBackup,
  validateAndParseBundle,
  encodeShareLink,
  importBundleIntoDb,
  previewImport,
} from "../bundleSync";
import { SyncEngine } from "../syncEngine";

beforeEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(db.tables.map((t) => t.clear()));
  const sample = createSeedData();
  await db.bands.put(sample.band);
  await db.songs.bulkPut(sample.songs);
  await db.setlists.bulkPut(sample.setlists);
  await db.settings.put({
    ...DEFAULT_SETTINGS,
    lyricsProxyUrl: "http://local.invalid",
    lastSyncedAt: "cursor",
    fontSize: 34,
    customLeftPedalKeys: ["q"],
    returnToLibraryOnSave: "always",
    showToastPopups: false,
    confirmBeforeDelete: false,
  });
});

it("round trips the existing v1 and isolates device preferences in the personal backup", async () => {
  const shared = await exportFullBundle();
  expect(validateAndParseBundle(JSON.stringify(shared)).schemaVersion).toBe(1);
  expect(shared.preferences).toBeUndefined();
  const backup = await exportDeviceBackup(true);
  expect(backup.preferences).toMatchObject({
    fontSize: 34,
    customLeftPedalKeys: ["q"],
    returnToLibraryOnSave: "always",
    showToastPopups: false,
    confirmBeforeDelete: false,
  });
  expect(backup.preferences).not.toHaveProperty("lastSyncedAt");
  expect(backup.preferences).not.toHaveProperty("lyricsProxyUrl");
  expect(backup.preferences).not.toHaveProperty("activeBandFilter");
  expect(() => encodeShareLink(backup)).toThrow();
  expect((await exportDeviceBackup(false)).preferences).toBeUndefined();
  await db.settings.put(DEFAULT_SETTINGS);
  await importBundleIntoDb(backup, "restore", true);
  expect(await db.settings.get("singleton")).toMatchObject({
    fontSize: 34,
    lastSyncedAt: null,
    customLeftPedalKeys: ["q"],
    returnToLibraryOnSave: "always",
    showToastPopups: false,
    confirmBeforeDelete: false,
  });
});
it("protects edits from newer demo timestamps and detects a stale restore preview", async () => {
  const backup = await exportDeviceBackup(false);
  const old = backup.songs[0];
  old.updatedAt = "2020-02-01T00:00:00.000Z";
  old.title = "My own arrangement";
  const preview = await previewImport(backup, "restore");
  expect(preview.replaced).toBeGreaterThan(0);
  await saveSong({ ...old, title: "Changed during review" });
  await expect(
    importBundleIntoDb(backup, "restore", false, preview.revision),
  ).rejects.toThrow("changed");
  await importBundleIntoDb(backup, "merge");
  expect((await db.songs.get(old.id))?.title).toBe("Changed during review");
  await importBundleIntoDb(backup, "restore");
  expect((await db.songs.get(old.id))?.title).toBe(old.title);
});
it("rejects invalid nested records and preferences before writing", async () => {
  const backup = await exportDeviceBackup(true);
  const count = await db.setlists.count();
  for (const broken of [
    { ...backup, setlists: [{ ...backup.setlists[0], items: undefined }] },
    { ...backup, songs: [{ ...backup.songs[0], capo: 22 }] },
    { ...backup, bands: [{ ...backup.bands[0], members: [null] }] },
    { ...backup, preferences: { fontSize: -1 } },
  ])
    expect(() => validateAndParseBundle(JSON.stringify(broken))).toThrow();
  expect(await db.setlists.count()).toBe(count);
});
it("rolls back preference and chart writes if restore fails on a setlist", async () => {
  const backup = await exportDeviceBackup(true);
  const original = backup.songs[0].title;
  backup.songs[0].title = "Partial";
  await db.settings.put(DEFAULT_SETTINGS);
  vi.spyOn(db.setlists, "put").mockImplementationOnce(() => {
    throw Error("Storage full");
  });
  await expect(importBundleIntoDb(backup, "restore", true)).rejects.toThrow();
  expect((await db.settings.get("singleton"))?.fontSize).toBe(
    DEFAULT_SETTINGS.fontSize,
  );
  expect((await db.songs.get(backup.songs[0].id))?.title).toBe(original);
});
it("remaps copied lists and songs to a separate band", async () => {
  const pack = await exportFullBundle();
  await importBundleIntoDb(pack, "copy");
  const copy = (await db.setlists.toArray()).find(
    (s) => s.bandId !== pack.bands[0].id,
  )!;
  for (const row of copy.items)
    if (row.type === "song") {
      expect(pack.songs.some((song) => song.id === row.songId)).toBe(false);
      expect((await db.songs.get(row.songId))?.bandId).toBe(copy.bandId);
    }
});
it("undo restores the missing reference and supersedes its deletion", async () => {
  const song = createSeedData().songs[0];
  expect((await referencedBy(song.id)).length).toBeGreaterThan(0);
  await softDeleteSong(song.id);
  await restoreDeleted("song", song.id, song.version + 1);
  expect((await db.songs.get(song.id))?.deletedAt).toBeNull();
  expect((await db.syncOutbox.toArray())[0].operation).toBe("upsert");
});
it("keeps simultaneous preference changes", async () => {
  await Promise.all([
    updateSettings({ fontSize: 31 }),
    updateSettings({ keepAwake: false }),
  ]);
  expect(await db.settings.get("singleton")).toMatchObject({
    fontSize: 31,
    keepAwake: false,
  });
});
it("rolls back the entire batch and retries in selected order", async () => {
  const sample = createSeedData();
  const inputs = sample.songs
    .slice(0, 2)
    .reverse()
    .map((s) => ({ ...s, id: undefined }));
  const list = { ...sample.setlists[0], id: undefined };
  vi.spyOn(db.setlists, "put").mockImplementationOnce(() => {
    throw Error("Failed last write");
  });
  await expect(saveBatch(inputs, list)).rejects.toThrow();
  expect(await db.syncOutbox.count()).toBe(0);
  expect(await db.songs.count()).toBe(6);
  const saved = await saveBatch(inputs, list);
  expect(await db.songs.count()).toBe(8);
  expect(await db.syncOutbox.count()).toBe(3);
  const ids = saved!.items.flatMap((i) =>
    i.type === "song" ? [i.songId] : [],
  );
  expect((await db.songs.bulkGet(ids)).map((s) => s?.title)).toEqual(
    inputs.map((i) => i.title),
  );
});
it("keeps a second edit or deletion pending across an older acknowledgment and pull", async () => {
  const [a, b] = createSeedData().songs;
  const old = await saveSong(a);
  await saveSong(b);
  let first = true;
  const engine = new SyncEngine({
    name: "test",
    isConfigured: () => true,
    async push(entries) {
      if (first) {
        await saveSong({ ...old, title: "Second edit" });
        await softDeleteSong(b.id);
        first = false;
      }
      return {
        syncedIds: entries.map((e) => e.id),
        failedIds: [],
        serverTimestamp: "v1",
      };
    },
    async pull() {
      return {
        songs: [old, b],
        bands: [],
        setlists: [],
        serverTimestamp: "v2",
      };
    },
  });
  expect((await engine.runSync()).pendingCount).toBe(2);
  expect((await engine.runSync()).pendingCount).toBe(0);
  expect((await db.songs.get(a.id))?.title).toBe("Second edit");
  expect((await db.songs.get(b.id))?.deletedAt).toBeTruthy();
  expect((await db.settings.get("singleton"))?.lastSyncedAt).toBe("v2");
});

it("writes overrides only to the intended row and keeps other recent changes", async () => {
  const { songs, setlists } = createSeedData();
  const list = setlists[0];
  const row = list.items.find((i) => i.type === "song")!;
  await db.setlists.update(list.id, { notes: "A newer note" });
  const changed = await saveGigOverride(list.id, row.id, row.songId, 3, 2);
  expect(changed.notes).toBe("A newer note");
  expect(changed.items.find((i) => i.id === row.id)).toMatchObject({
    transposeOverride: 3,
    capoOverride: 2,
  });
  expect((await db.songs.get(row.songId))?.key).toBe(
    songs.find((s) => s.id === row.songId)?.key,
  );
  await expect(
    saveGigOverride(list.id, row.id, "missing-song", 4, 3),
  ).rejects.toThrow();
});
it("omits unsupported local preferences without losing valid backup settings", async () => {
  await updateSettings({ chordColor: "#f" });
  const backup = await exportDeviceBackup(true);
  expect(backup.preferences).not.toHaveProperty("chordColor");
  expect(backup.preferences?.fontSize).toBe(34);
});

it("resets activeBandFilter to all when the active band is deleted (Bug 8)", async () => {
  const otherBand = await saveBand({
    bandId: null,
    name: "Second Quartet",
    description: "",
    inviteCode: "SECOND-101",
    members: [],
  });
  const seedBandId = createSeedData().band.id;

  // Deleting a non-active band preserves activeBandFilter
  await updateSettings({ activeBandFilter: seedBandId });
  await softDeleteBand(otherBand.id);
  expect((await db.settings.get("singleton"))?.activeBandFilter).toBe(
    seedBandId,
  );

  // Deleting the currently active band resets activeBandFilter to 'all'
  await softDeleteBand(seedBandId);
  expect((await db.settings.get("singleton"))?.activeBandFilter).toBe("all");
});
