export type SyncStatus = "local" | "pending" | "synced" | "conflict";

export interface SyncMetadata {
  id: string;
  bandId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  version: number;
  syncStatus: SyncStatus;
}

export interface Song extends SyncMetadata {
  title: string;
  artist: string;
  content: string; // ChordPro formatted text
  key: string;
  capo: number;
  tempo: number | null;
  timeSignature: string;
  durationSec: number;
  tags: string[];
  notes: string;
  defaultScrollSpeed: number; // multiplier 0.25 .. 3.0
  syncedLyrics?: string; // optional LRC time-synced lyrics
}

export interface SetlistSongItem {
  id: string;
  type: "song";
  songId: string;
  transposeOverride?: number; // relative semitones from song.key
  capoOverride?: number | null; // null/undefined = use song.capo
  stageNote?: string;
}

export interface SetlistSectionItem {
  id: string;
  type: "section";
  label: string;
  durationSec?: number; // optional break duration
}

export type SetlistItem = SetlistSongItem | SetlistSectionItem;

export interface Setlist extends SyncMetadata {
  name: string;
  venue: string;
  gigDate: string; // YYYY-MM-DD or empty
  notes: string;
  items: SetlistItem[];
}

export interface BandMember {
  id: string;
  name: string;
  email: string;
  role: "leader" | "member" | "viewer";
  instrument: string;
}

export interface Band extends SyncMetadata {
  name: string;
  description: string;
  inviteCode: string;
  members: BandMember[];
}

export type EntityType = "song" | "setlist" | "band";

export interface SyncOutboxEntry {
  id: string;
  entityType: EntityType;
  entityId: string;
  operation: "upsert" | "delete";
  payloadVersion: number;
  createdAt: string;
  attempts: number;
}

export type PedalAction =
  "scrollDown" | "scrollUp" | "nextSong" | "prevSong" | "toggleAutoScroll";

export type PedalMapping = Record<PedalAction, string[]>;

export type PedalProfileId =
  | "thomann-auto"
  | "thomann-mode1"
  | "thomann-mode2"
  | "thomann-mode3"
  | "thomann-mode4"
  | "thomann-mode5"
  | "custom";

export type ExtendedPedalAction =
  | "smartNext"
  | "smartPrev"
  | "scrollDown"
  | "scrollUp"
  | "nextSong"
  | "prevSong"
  | "toggleAutoScroll"
  | "scrollToTop"
  | "speedUpScroll"
  | "slowDownScroll"
  | "toggleChords"
  | "toggleHud"
  | "none";

export type PedalEdgeBehavior =
  "two-tap-advance" | "instant-advance" | "stop-at-edge";

export type DropMarkerStyle = "visible" | "transparent" | "hidden";

export type StageTheme = "oled" | "dark" | "daylight" | "match-app";
export type AccidentalPreference = "auto" | "sharps" | "flats";

export type ThemePresetId =
  | "midnight"
  | "oled"
  | "charcoal"
  | "nord"
  | "forest"
  | "paper"
  | "sepia"
  | "custom";

export type UiFontId = "system" | "humanist" | "serif" | "mono";
export type SheetFontId = "sans" | "serif" | "mono";
export type CornerStyle = "sharp" | "rounded" | "soft";
export type SectionSpacing = "compact" | "normal" | "relaxed";
export type SaveNavigationBehavior = "new-only" | "always" | "never";

export interface AppSettings {
  id: "singleton";

  // Popups, Behavior & App Declutter
  returnToLibraryOnSave: SaveNavigationBehavior;
  showToastPopups: boolean;
  confirmBeforeDelete: boolean;
  showHelperText: boolean;
  showSyncBadges: boolean;
  showWorkspaceSwitcher: boolean;
  compactCards: boolean;
  collapseMetadataByDefault: boolean;

  // Non-Essential Song & Stage Elements
  showChords: boolean;
  showSectionLabels: boolean;
  showChorusHighlight: boolean;
  showSongComments: boolean;
  showTabs: boolean;
  showSongTags: boolean;
  showTempoAndTimeSig: boolean;
  showDurations: boolean;
  showArtistNames: boolean;
  showGigAndSongNotes: boolean;
  showUpNextCard: boolean;
  showStageProgressBar: boolean;
  dropMarkerStyle: DropMarkerStyle;

  // Themes & Custom Colors
  themePreset: ThemePresetId;
  appBgColor: string;
  appSurfaceColor: string;
  appTextColor: string;
  accentColor: string;
  chordColor: string;
  chorusBorderColor: string;
  stageTheme: StageTheme;

  // Typography & Visuals
  uiFontFamily: UiFontId;
  lyricsFontFamily: SheetFontId;
  chordFontFamily: SheetFontId;
  uiBaseFontSize: number; // 13..18 px
  editorFontSize: number; // 12..24 px
  previewFontSize: number; // 13..28 px
  fontSize: number; // Stage lyrics font size 14..48 px
  chordFontScale: number; // 0.65..1.25
  chordFontWeight: 400 | 600 | 700;
  lyricsFontWeight: 400 | 500 | 700;
  lyricsLineHeight: number; // 1.1..2.0
  sectionSpacing: SectionSpacing;
  cornerStyle: CornerStyle;

  // Music & Stage Controls
  twoColumnStage: boolean;
  accidentalPreference: AccidentalPreference;
  nashvilleMode: boolean;
  keepAwake: boolean;
  visualMetronome: boolean;

  // Bluetooth Footswitch & Thomann Pageturn Engine
  pedalProfile: PedalProfileId;
  pedalLeftAction: ExtendedPedalAction;
  pedalRightAction: ExtendedPedalAction;
  pedalLeftHoldAction: ExtendedPedalAction;
  pedalRightHoldAction: ExtendedPedalAction;
  pedalScrollStepPct: number; // 25..90 % of viewport
  pedalAtEdgeBehavior: PedalEdgeBehavior;
  pedalDebounceMs: number; // 0..600 ms switch bounce protection
  pedalHoldDurationMs: number; // 300..1200 ms long-press threshold
  pedalMouseClickMode: boolean; // Left/Right mouse clicks act as Left/Right pedals
  pedalMediaSessionEnabled: boolean; // OS media track keys (Thomann Mode 4)
  showPedalHudFeedback: boolean; // subtle stage pill on pedal tap
  customLeftPedalKeys: string[];
  customRightPedalKeys: string[];
  pedalMapping: PedalMapping;

  // Sync & Proxy
  syncEndpoint: string;
  lyricsProxyUrl?: string;
  lastSyncedAt: string | null;
  activeBandFilter: string; // 'all' | 'personal' | bandId

  // Device-Local Stage Readiness Telemetry (excluded from portable backups)
  lastPersonalBackupAt?: string | null;
  lastPedalVerifiedAt?: string | null;
  lastPedalVerifiedProfile?: string | null;
}

export const DEFAULT_PEDAL_MAPPING: PedalMapping = {
  scrollDown: ["ArrowDown", "PageDown"],
  scrollUp: ["ArrowUp", "PageUp"],
  nextSong: ["ArrowRight", "Enter"],
  prevSong: ["ArrowLeft", "Backspace"],
  toggleAutoScroll: [" "],
};

export const DEFAULT_SETTINGS: AppSettings = {
  id: "singleton",

  // Popups, Behavior & App Declutter
  returnToLibraryOnSave: "new-only",
  showToastPopups: true,
  confirmBeforeDelete: true,
  showHelperText: true,
  showSyncBadges: true,
  showWorkspaceSwitcher: true,
  compactCards: false,
  collapseMetadataByDefault: false,

  // Non-Essential Song & Stage Elements
  showChords: true,
  showSectionLabels: true,
  showChorusHighlight: true,
  showSongComments: true,
  showTabs: true,
  showSongTags: true,
  showTempoAndTimeSig: true,
  showDurations: true,
  showArtistNames: true,
  showGigAndSongNotes: true,
  showUpNextCard: true,
  showStageProgressBar: true,
  dropMarkerStyle: "visible",

  // Themes & Custom Colors
  themePreset: "midnight",
  appBgColor: "#0b0e14",
  appSurfaceColor: "#121722",
  appTextColor: "#f1f5f9",
  accentColor: "#f59e0b",
  chordColor: "#fbbf24",
  chorusBorderColor: "#fbbf24",
  stageTheme: "oled",

  // Typography & Visuals
  uiFontFamily: "system",
  lyricsFontFamily: "sans",
  chordFontFamily: "mono",
  uiBaseFontSize: 15,
  editorFontSize: 14,
  previewFontSize: 16,
  fontSize: 22,
  chordFontScale: 0.8,
  chordFontWeight: 700,
  lyricsFontWeight: 400,
  lyricsLineHeight: 1.35,
  sectionSpacing: "normal",
  cornerStyle: "rounded",

  // Music & Stage Controls
  twoColumnStage: false,
  accidentalPreference: "auto",
  nashvilleMode: false,
  keepAwake: true,
  visualMetronome: true,

  // Bluetooth Footswitch & Thomann Pageturn Engine
  pedalProfile: "thomann-auto",
  pedalLeftAction: "smartPrev",
  pedalRightAction: "smartNext",
  pedalLeftHoldAction: "prevSong",
  pedalRightHoldAction: "toggleAutoScroll",
  pedalScrollStepPct: 65,
  pedalAtEdgeBehavior: "two-tap-advance",
  pedalDebounceMs: 180,
  pedalHoldDurationMs: 500,
  pedalMouseClickMode: false,
  pedalMediaSessionEnabled: true,
  showPedalHudFeedback: true,
  customLeftPedalKeys: ["PageUp", "ArrowLeft"],
  customRightPedalKeys: ["PageDown", "ArrowRight"],
  pedalMapping: DEFAULT_PEDAL_MAPPING,

  // Sync & Proxy
  syncEndpoint: "",
  lyricsProxyUrl: "",
  lastSyncedAt: null,
  activeBandFilter: "all",

  // Device-Local Stage Readiness Telemetry
  lastPersonalBackupAt: null,
  lastPedalVerifiedAt: null,
  lastPedalVerifiedProfile: null,
};
