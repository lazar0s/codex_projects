import { z } from "zod";
import type { AppSettings } from "../types/models";
import type { BandShareBundle } from "./types";

const text = z.string();
const id = text.min(1);
const time = text.refine(
  (v) => Number.isFinite(Date.parse(v)),
  "Expected a timestamp",
);
const integer = z.number().int().safe();
const capo = integer.min(0).max(11);
const metadata = z.object({
  id,
  bandId: id.nullable(),
  createdAt: time,
  updatedAt: time,
  deletedAt: time.nullable(),
  version: integer.positive(),
  syncStatus: z.enum(["local", "pending", "synced", "conflict"]),
});
const unique = (rows: { id: string }[]) =>
  new Set(rows.map((r) => r.id)).size === rows.length;
const song = metadata.extend({
  title: id,
  artist: text,
  content: text,
  key: text,
  capo,
  tempo: integer.nullable(),
  timeSignature: text,
  durationSec: integer.nonnegative(),
  tags: z.array(text),
  notes: text,
  defaultScrollSpeed: z.number().min(0.25).max(3),
  syncedLyrics: text.optional(),
});
const setlist = metadata.extend({
  name: id,
  venue: text,
  gigDate: text,
  notes: text,
  items: z
    .array(
      z.discriminatedUnion("type", [
        z.object({
          id,
          type: z.literal("song"),
          songId: id,
          transposeOverride: integer.optional(),
          capoOverride: capo.nullish(),
          stageNote: text.optional(),
        }),
        z.object({
          id,
          type: z.literal("section"),
          label: text,
          durationSec: integer.nonnegative().optional(),
        }),
      ]),
    )
    .refine(unique, "Duplicate setlist row ID"),
});
const band = metadata.extend({
  name: id,
  description: text,
  inviteCode: text,
  members: z
    .array(
      z.object({
        id,
        name: text,
        instrument: text,
        email: text,
        role: z.enum(["leader", "member", "viewer"]),
      }),
    )
    .refine(unique, "Duplicate member ID"),
});

const action = z.enum([
  "smartNext",
  "smartPrev",
  "scrollDown",
  "scrollUp",
  "nextSong",
  "prevSong",
  "toggleAutoScroll",
  "scrollToTop",
  "speedUpScroll",
  "slowDownScroll",
  "toggleChords",
  "toggleHud",
  "none",
]);
const color = text.regex(/^#[a-f0-9]{6}$/i);
const flag = z.boolean();
const font = z.enum(["sans", "serif", "mono"]);
const keys = z.array(id);
const weight = z.union([z.literal(400), z.literal(500), z.literal(700)]);
// Only portable preferences. Never take endpoints, local filters or sync state from a file.
const preferences = z
  .object({
    stageTheme: z.enum(["oled", "dark", "daylight", "match-app"]),
    themePreset: z.enum([
      "midnight",
      "oled",
      "charcoal",
      "nord",
      "forest",
      "paper",
      "sepia",
      "custom",
    ]),
    appBgColor: color,
    appSurfaceColor: color,
    appTextColor: color,
    accentColor: color,
    chordColor: color,
    chorusBorderColor: color,
    uiFontFamily: z.enum(["system", "humanist", "serif", "mono"]),
    lyricsFontFamily: font,
    chordFontFamily: font,
    uiBaseFontSize: integer.min(13).max(18),
    editorFontSize: integer.min(12).max(24),
    previewFontSize: integer.min(13).max(28),
    fontSize: integer.min(14).max(48),
    chordFontScale: z.number().min(0.65).max(1.25),
    chordFontWeight: z.union([z.literal(400), z.literal(600), z.literal(700)]),
    lyricsFontWeight: weight,
    lyricsLineHeight: z.number().min(1.1).max(2),
    sectionSpacing: z.enum(["compact", "normal", "relaxed"]),
    cornerStyle: z.enum(["sharp", "rounded", "soft"]),
    twoColumnStage: flag,
    accidentalPreference: z.enum(["auto", "sharps", "flats"]),
    nashvilleMode: flag,
    keepAwake: flag,
    visualMetronome: flag,
    showChords: flag,
    showSectionLabels: flag,
    showChorusHighlight: flag,
    showSongComments: flag,
    showTabs: flag,
    showSongTags: flag,
    showTempoAndTimeSig: flag,
    showDurations: flag,
    showArtistNames: flag,
    showGigAndSongNotes: flag,
    showUpNextCard: flag,
    showStageProgressBar: flag,
    dropMarkerStyle: z.enum(["visible", "transparent", "hidden"]),
    returnToLibraryOnSave: z.enum(["new-only", "always", "never"]),
    showToastPopups: flag,
    confirmBeforeDelete: flag,
    showHelperText: flag,
    showSyncBadges: flag,
    showWorkspaceSwitcher: flag,
    compactCards: flag,
    collapseMetadataByDefault: flag,
    pedalProfile: z.enum([
      "thomann-auto",
      "thomann-mode1",
      "thomann-mode2",
      "thomann-mode3",
      "thomann-mode4",
      "thomann-mode5",
      "custom",
    ]),
    pedalLeftAction: action,
    pedalRightAction: action,
    pedalLeftHoldAction: action,
    pedalRightHoldAction: action,
    pedalScrollStepPct: integer.min(20).max(95),
    pedalAtEdgeBehavior: z.enum([
      "two-tap-advance",
      "instant-advance",
      "stop-at-edge",
    ]),
    pedalDebounceMs: integer.min(0).max(600),
    pedalHoldDurationMs: integer.min(300).max(1200),
    pedalMouseClickMode: flag,
    pedalMediaSessionEnabled: flag,
    showPedalHudFeedback: flag,
    customLeftPedalKeys: keys,
    customRightPedalKeys: keys,
    pedalMapping: z.object({
      scrollDown: keys,
      scrollUp: keys,
      nextSong: keys,
      prevSong: keys,
      toggleAutoScroll: keys,
    }),
  })
  .partial();

export function portableSettings(settings: AppSettings): Partial<AppSettings> {
  // A legacy device may contain a partially typed color or a retired preference.
  // Leave unsupported local values out instead of losing the entire backup.
  return Object.fromEntries(
    Object.entries(preferences.shape).flatMap(([name, schema]) => {
      const checked = schema.safeParse(settings[name as keyof AppSettings]);
      return checked.success && checked.data !== undefined
        ? [[name, checked.data]]
        : [];
    }),
  );
}
const base = z.object({
  sourceApp: z.literal("setlist-studio"),
  exportedAt: time,
  label: text.optional(),
  songs: z.array(song).refine(unique, "Duplicate song ID"),
  bands: z.array(band).refine(unique, "Duplicate band ID"),
  setlists: z.array(setlist).refine(unique, "Duplicate setlist ID"),
});
const bundle = z.discriminatedUnion("schemaVersion", [
  base.extend({ schemaVersion: z.literal(1) }),
  base.extend({
    schemaVersion: z.literal(2),
    kind: z.literal("personal"),
    preferences: preferences.optional(),
  }),
]);
export function validateBundle(input: unknown): BandShareBundle {
  const result = bundle.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(
      "Invalid backup at " + issue.path.join(".") + " — " + issue.message,
    );
  }
  return result.data;
}
