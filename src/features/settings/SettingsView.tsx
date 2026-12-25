import { useState } from "react";
import {
  Bluetooth,
  Check,
  Clock,
  EyeOff,
  FileMusic,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
} from "lucide-react";
import { ChordSheet } from "../../components/ChordSheet";
import { FootswitchSettingsPanel } from "../../components/FootswitchSettingsPanel";
import { StageReadinessCard } from "../../components/StageReadinessCard";
import { updateSettings } from "../../db/repository";
import { THEME_PRESETS, type ThemePresetDefinition } from "../../lib/theme";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type CornerStyle,
  type DropMarkerStyle,
  type SaveNavigationBehavior,
  type SectionSpacing,
  type Setlist,
  type SheetFontId,
  type Song,
  type StageTheme,
  type UiFontId,
} from "../../types/models";

interface SettingsViewProps {
  settings: AppSettings;
  songs?: Song[];
  setlists?: Setlist[];
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

type SettingsTab =
  "declutter" | "song-parts" | "themes" | "typography" | "footswitch";

const PREVIEW_SAMPLE_CHORDPRO = `{comment: Μουσική: Βασίλης Τσιτσάνης • Στίχοι: Αλέκος Γκούβερης}

{start_of_verse: Στροφή 1}
[Dm]Συννεφιασμένη [Gm]Κυριακή, [A7]μοιάζεις με την καρ[Dm]διά μου
που έχει πάντα [Gm]συννεφιά, [A7]Χριστέ και Πανα[Dm]γιά μου
{end_of_verse}

{drop: Ρεφρέν}

{start_of_chorus: Ρεφρέν}
[Gm]Είσαι μια μέρα [Dm]σαν κι αυτή
που [A7]έχασα τη χα[Dm]ρά μου
{end_of_chorus}

{start_of_tab}
e|--1--0-----|--1--3--1--|
B|--------3--|--------3--|
{end_of_tab}`;

interface ToggleRowProps {
  label: string;
  description?: string;
  showHelperText: boolean;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({
  label,
  description,
  showHelperText,
  checked,
  onChange,
}: ToggleRowProps) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#151c29] hover:border-amber-400/35 px-4 py-3 text-left transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-sm font-medium text-white">{label}</div>
        {showHelperText && description && (
          <div className="text-xs text-slate-400 mt-0.5">{description}</div>
        )}
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-amber-500" : "bg-slate-600/50"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </span>
    </button>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#151c29] px-3.5 py-2.5">
      <span className="text-xs font-medium text-white">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft ?? value}
          aria-label={label + " hex color"}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            const v = e.target.value;
            setDraft(v);
            if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v);
          }}
          className="w-20 rounded-lg border border-white/10 bg-[#121722] px-2 py-1 font-mono text-xs text-slate-200 focus:outline-none"
        />
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#f59e0b"}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
        />
      </div>
    </div>
  );
}

export function SettingsView({
  settings,
  songs = [],
  setlists = [],
  notify,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("declutter");

  const patch = (next: Partial<Omit<AppSettings, "id">>) => {
    void updateSettings(next).catch(() =>
      notify("Unable to save settings.", "error"),
    );
  };

  const applyPreset = (preset: ThemePresetDefinition) => {
    patch({
      themePreset: preset.id,
      appBgColor: preset.appBgColor,
      appSurfaceColor: preset.appSurfaceColor,
      appTextColor: preset.appTextColor,
      accentColor: preset.accentColor,
      chordColor: preset.chordColor,
      chorusBorderColor: preset.chorusBorderColor,
    });
  };

  const applyZenMinimalMode = () => {
    patch({
      showToastPopups: false,
      confirmBeforeDelete: false,
      showHelperText: false,
      showSyncBadges: false,
      showWorkspaceSwitcher: false,
      compactCards: true,
      collapseMetadataByDefault: true,
      showSectionLabels: false,
      showChorusHighlight: false,
      showSongComments: false,
      showSongTags: false,
      showTempoAndTimeSig: false,
      showDurations: false,
      showGigAndSongNotes: false,
      showUpNextCard: false,
      showStageProgressBar: false,
      showPedalHudFeedback: false,
      dropMarkerStyle: "hidden",
    });
  };

  const applyStandardUiMode = () => {
    patch({
      showToastPopups: true,
      confirmBeforeDelete: true,
      showHelperText: true,
      showSyncBadges: true,
      showWorkspaceSwitcher: true,
      compactCards: false,
      collapseMetadataByDefault: false,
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
      showPedalHudFeedback: true,
      dropMarkerStyle: "visible",
    });
    notify("Restored standard UI & song elements.", "info");
  };

  const handleResetAll = () => {
    const {
      id: _id,
      activeBandFilter: _bandFilter,
      syncEndpoint: _syncEndpoint,
      lyricsProxyUrl: _lyricsProxyUrl,
      lastSyncedAt: _lastSyncedAt,
      lastPersonalBackupAt: _lastBackup,
      lastPedalVerifiedAt: _lastPedal,
      lastPedalVerifiedProfile: _lastProfile,
      ...rest
    } = DEFAULT_SETTINGS;
    void _bandFilter;
    void _syncEndpoint;
    void _lyricsProxyUrl;
    void _lastSyncedAt;
    void _lastBackup;
    void _lastPedal;
    void _lastProfile;
    patch(rest);
    notify("Reset all settings to defaults.", "info");
  };

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: typeof SlidersHorizontal;
  }> = [
    { id: "declutter", label: "Declutter & Popups", icon: EyeOff },
    { id: "song-parts", label: "Song & Stage Parts", icon: FileMusic },
    { id: "themes", label: "Themes & Colors", icon: Palette },
    { id: "typography", label: "Typography & Layout", icon: Type },
    { id: "footswitch", label: "Footswitch & Pedals", icon: Bluetooth },
  ];

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      {/* Header + Quick Modes */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Settings
          </h1>
          {settings.showHelperText && (
            <p className="text-sm text-slate-400 mt-0.5">
              Customize popups, helper text, visible song elements, themes,
              colors, and typography.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={applyZenMinimalMode}
            className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/14 hover:bg-amber-500/24 px-3.5 py-2 text-xs font-semibold text-amber-300 cursor-pointer"
            title="Hide all popups, helper text, badges, comments, and non-essential UI"
          >
            <EyeOff className="h-3.5 w-3.5" />
            Zen Minimal Preset
          </button>
          <button
            onClick={applyStandardUiMode}
            className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#151c29] hover:bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Standard UI
          </button>
          <button
            onClick={handleResetAll}
            className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#151c29] hover:bg-white/10 px-3 py-2 text-xs font-medium text-slate-300 cursor-pointer"
            title="Reset all visuals, fonts, and toggles to factory defaults"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All
          </button>
        </div>
      </div>

      {/* Pre-Gig Stage Readiness & Tablet Installation Check */}
      <div className="mb-6">
        <StageReadinessCard
          songs={songs}
          setlists={setlists}
          settings={settings}
          notify={notify}
          onJumpToPedalTest={() => setTab("footswitch")}
        />
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-white/10 pb-3">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-amber-500 text-slate-950"
                  : "border border-white/10 bg-[#121722] text-slate-300 hover:bg-white/8"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Main Two-Column Settings + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {tab === "declutter" && (
            <div className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-3">
              <h2 className="text-sm font-bold text-white mb-2">
                Popups, Explanations &amp; App Chrome
              </h2>

              <ToggleRow
                label="Toast Notification Popups"
                description="Show floating status popups when saving, importing, or adding songs."
                showHelperText={settings.showHelperText}
                checked={settings.showToastPopups}
                onChange={(v) => patch({ showToastPopups: v })}
              />

              <ToggleRow
                label="Delete Confirmation Popups"
                description="Ask for confirmation before deleting songs, setlists, or bands."
                showHelperText={settings.showHelperText}
                checked={settings.confirmBeforeDelete}
                onChange={(v) => patch({ confirmBeforeDelete: v })}
              />

              <ToggleRow
                label="Explanations, Subtitles & Helping Text"
                description="Show descriptive subtitles, tips, and onboarding hints across pages and modals."
                showHelperText={settings.showHelperText}
                checked={settings.showHelperText}
                onChange={(v) => patch({ showHelperText: v })}
              />

              <div className="rounded-xl border border-white/10 bg-[#151c29] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-white">
                    After Saving a Song
                  </div>
                  {settings.showHelperText && (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Choose when saving returns automatically to the main Song
                      Library.
                    </div>
                  )}
                </div>
                <select
                  value={settings.returnToLibraryOnSave}
                  onChange={(e) =>
                    patch({
                      returnToLibraryOnSave: e.target
                        .value as SaveNavigationBehavior,
                    })
                  }
                  className="rounded-lg border border-white/12 bg-[#121722] px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="new-only">New Songs Return to Library</option>
                  <option value="always">Every Save Returns to Library</option>
                  <option value="never">Stay in Song Editor</option>
                </select>
              </div>

              <ToggleRow
                label="Collapse Details Panels by Default"
                description="Start Song Editor and Setlist Detail with metadata fields tucked away."
                showHelperText={settings.showHelperText}
                checked={settings.collapseMetadataByDefault}
                onChange={(v) => patch({ collapseMetadataByDefault: v })}
              />

              <ToggleRow
                label="Compact Cards & List Rows"
                description="Tighter spacing across Song Library, Setlists, and Setlist running order."
                showHelperText={settings.showHelperText}
                checked={settings.compactCards}
                onChange={(v) => patch({ compactCards: v })}
              />

              <ToggleRow
                label="Show Workspace / Band Filter"
                description="Display the Band switcher dropdown in the sidebar and band badges on cards."
                showHelperText={settings.showHelperText}
                checked={settings.showWorkspaceSwitcher}
                onChange={(v) => patch({ showWorkspaceSwitcher: v })}
              />

              <ToggleRow
                label="Show Sync Queue & Offline Status Badges"
                description="Display pending sync counter pills and footer status indicators."
                showHelperText={settings.showHelperText}
                checked={settings.showSyncBadges}
                onChange={(v) => patch({ showSyncBadges: v })}
              />
            </div>
          )}

          {tab === "song-parts" && (
            <div className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-3">
              <h2 className="text-sm font-bold text-white mb-2">
                Visible Song, Card &amp; Stage Elements
              </h2>

              <ToggleRow
                label="Show Chords Above Lyrics"
                description="Turn off for clean vocalist / lyrics-only sheets."
                showHelperText={settings.showHelperText}
                checked={settings.showChords}
                onChange={(v) => patch({ showChords: v })}
              />

              <ToggleRow
                label="Show Section Headers (Verse, Chorus, Ρεφρέν)"
                description="Display section badges above verses, choruses, and bridges."
                showHelperText={settings.showHelperText}
                checked={settings.showSectionLabels}
                onChange={(v) => patch({ showSectionLabels: v })}
              />

              <ToggleRow
                label="Show Chorus Highlight Box & Left Bar"
                description="Tint choruses and draw a colored accent bar along the left edge."
                showHelperText={settings.showHelperText}
                checked={settings.showChorusHighlight}
                onChange={(v) => patch({ showChorusHighlight: v })}
              />

              <ToggleRow
                label="Show Song Comments & Credits ({comment: ...})"
                description="Display inline arrangement notes and composer/lyricist credit boxes."
                showHelperText={settings.showHelperText}
                checked={settings.showSongComments}
                onChange={(v) => patch({ showSongComments: v })}
              />

              <ToggleRow
                label="Show Guitar Tab Blocks ({start_of_tab})"
                description="Render ASCII guitar/instrument tablature sections inside songs."
                showHelperText={settings.showHelperText}
                checked={settings.showTabs}
                onChange={(v) => patch({ showTabs: v })}
              />

              <ToggleRow
                label="Show #Tags & Tag Filter Bar"
                description="Display tag chips in the Song Library, Song Cards, and Song Editor."
                showHelperText={settings.showHelperText}
                checked={settings.showSongTags}
                onChange={(v) => patch({ showSongTags: v })}
              />

              <ToggleRow
                label="Show BPM & Time Signature"
                description="Display tempo (BPM) and meter (4/4, 3/4) on cards, editor, and stage."
                showHelperText={settings.showHelperText}
                checked={settings.showTempoAndTimeSig}
                onChange={(v) => patch({ showTempoAndTimeSig: v })}
              />

              <ToggleRow
                label="Show Song & Setlist Durations"
                description="Display song lengths and per-set runtime subtotals."
                showHelperText={settings.showHelperText}
                checked={settings.showDurations}
                onChange={(v) => patch({ showDurations: v })}
              />

              <ToggleRow
                label="Show Artist / Performer Names"
                description="Display artist subtitle lines on song cards, setlists, and Stage HUD."
                showHelperText={settings.showHelperText}
                checked={settings.showArtistNames}
                onChange={(v) => patch({ showArtistNames: v })}
              />

              <ToggleRow
                label="Show Gig Notes & Stage Cues"
                description="Display setlist gig notes, song notes, and Stage Mode cue banners."
                showHelperText={settings.showHelperText}
                checked={settings.showGigAndSongNotes}
                onChange={(v) => patch({ showGigAndSongNotes: v })}
              />

              <ToggleRow
                label='Show Stage "Up Next" Card'
                description="Show the upcoming song preview card at the bottom of Stage Mode."
                showHelperText={settings.showHelperText}
                checked={settings.showUpNextCard}
                onChange={(v) => patch({ showUpNextCard: v })}
              />

              <ToggleRow
                label="Show Stage Scroll Progress Strip"
                description="Show the thin progress indicator along the top edge of Stage Mode."
                showHelperText={settings.showHelperText}
                checked={settings.showStageProgressBar}
                onChange={(v) => patch({ showStageProgressBar: v })}
              />

              <div className="rounded-xl border border-white/10 bg-[#151c29] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-white">
                    &ldquo;Drop To Here&rdquo; Scroll Markers ({"{drop}"})
                  </div>
                  {settings.showHelperText && (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Bluetooth footswitches snap to custom drop points even
                      when hidden.
                    </div>
                  )}
                </div>
                <select
                  value={settings.dropMarkerStyle}
                  onChange={(e) =>
                    patch({
                      dropMarkerStyle: e.target.value as DropMarkerStyle,
                    })
                  }
                  className="rounded-lg border border-white/12 bg-[#121722] px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="visible">Visible Line &amp; Label</option>
                  <option value="transparent">Transparent / Subtle</option>
                  <option value="hidden">Hidden (Active Scroll Anchor)</option>
                </select>
              </div>
            </div>
          )}

          {tab === "themes" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-[#121722] p-5">
                <h2 className="text-sm font-bold text-white mb-3">
                  Theme Presets
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {THEME_PRESETS.map((preset) => {
                    const active = settings.themePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className={`flex flex-col gap-2 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                          active
                            ? "border-amber-400 ring-1 ring-amber-400/50 bg-[#151c29]"
                            : "border-white/10 bg-[#151c29] hover:border-white/25"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-4 w-4 rounded-full border border-black/20"
                              style={{ backgroundColor: preset.appBgColor }}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-black/20"
                              style={{
                                backgroundColor: preset.appSurfaceColor,
                              }}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-black/20"
                              style={{ backgroundColor: preset.accentColor }}
                            />
                            <span
                              className="h-4 w-4 rounded-full border border-black/20"
                              style={{ backgroundColor: preset.chordColor }}
                            />
                          </div>
                          {active && (
                            <Check className="h-3.5 w-3.5 text-amber-400" />
                          )}
                        </div>
                        <span className="text-xs font-semibold text-white">
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-2.5">
                <div className="flex items-center justify-between mb-1">
                  <h2 className="text-sm font-bold text-white">
                    Custom Palette
                  </h2>
                  {settings.themePreset === "custom" && (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      Custom Active
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <ColorField
                    label="App Background"
                    value={settings.appBgColor}
                    onChange={(hex) =>
                      patch({ appBgColor: hex, themePreset: "custom" })
                    }
                  />
                  <ColorField
                    label="Cards & Panels"
                    value={settings.appSurfaceColor}
                    onChange={(hex) =>
                      patch({ appSurfaceColor: hex, themePreset: "custom" })
                    }
                  />
                  <ColorField
                    label="Primary Text"
                    value={settings.appTextColor}
                    onChange={(hex) =>
                      patch({ appTextColor: hex, themePreset: "custom" })
                    }
                  />
                  <ColorField
                    label="Accent & Buttons"
                    value={settings.accentColor}
                    onChange={(hex) =>
                      patch({ accentColor: hex, themePreset: "custom" })
                    }
                  />
                  <ColorField
                    label="Chord Symbols"
                    value={settings.chordColor}
                    onChange={(hex) => patch({ chordColor: hex })}
                  />
                  <ColorField
                    label="Chorus Bar"
                    value={settings.chorusBorderColor}
                    onChange={(hex) => patch({ chorusBorderColor: hex })}
                  />
                </div>

                <div className="pt-3 mt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Stage Mode Canvas Theme
                    </div>
                    {settings.showHelperText && (
                      <div className="text-[11px] text-slate-400">
                        Use pure black on stage or match your custom app
                        palette.
                      </div>
                    )}
                  </div>
                  <select
                    value={settings.stageTheme}
                    onChange={(e) =>
                      patch({ stageTheme: e.target.value as StageTheme })
                    }
                    className="rounded-lg border border-white/12 bg-[#151c29] px-3 py-1.5 text-xs text-white focus:outline-none"
                  >
                    <option value="oled">Pure OLED Black</option>
                    <option value="dark">Studio Dark</option>
                    <option value="daylight">High-Contrast Daylight</option>
                    <option value="match-app">Match Custom App Theme</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {tab === "typography" && (
            <div className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-4">
              <h2 className="text-sm font-bold text-white">
                Fonts, Sizing, Spacing &amp; Corners
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    App UI Font
                  </label>
                  <select
                    value={settings.uiFontFamily}
                    onChange={(e) =>
                      patch({ uiFontFamily: e.target.value as UiFontId })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="system">System Sans</option>
                    <option value="humanist">Humanist Sans</option>
                    <option value="serif">Classic Serif</option>
                    <option value="mono">Monospace</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Lyrics Font
                  </label>
                  <select
                    value={settings.lyricsFontFamily}
                    onChange={(e) =>
                      patch({ lyricsFontFamily: e.target.value as SheetFontId })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="sans">Clean Sans-Serif</option>
                    <option value="serif">Book / Poetry Serif</option>
                    <option value="mono">Tabular Monospace</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Chords Font
                  </label>
                  <select
                    value={settings.chordFontFamily}
                    onChange={(e) =>
                      patch({ chordFontFamily: e.target.value as SheetFontId })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="mono">Monospace (Default)</option>
                    <option value="sans">Sans-Serif</option>
                    <option value="serif">Classic Serif</option>
                  </select>
                </div>
              </div>

              {/* Font Weights & Corner Roundness */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Lyrics Weight
                  </label>
                  <select
                    value={settings.lyricsFontWeight}
                    onChange={(e) =>
                      patch({
                        lyricsFontWeight: Number(e.target.value) as
                          400 | 500 | 700,
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value={400}>Regular (400)</option>
                    <option value={500}>Medium (500)</option>
                    <option value={700}>Bold (700)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Chords Weight
                  </label>
                  <select
                    value={settings.chordFontWeight}
                    onChange={(e) =>
                      patch({
                        chordFontWeight: Number(e.target.value) as
                          400 | 600 | 700,
                      })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value={400}>Regular (400)</option>
                    <option value={600}>Semi-Bold (600)</option>
                    <option value={700}>Bold (700)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Corner Style
                  </label>
                  <select
                    value={settings.cornerStyle}
                    onChange={(e) =>
                      patch({ cornerStyle: e.target.value as CornerStyle })
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="sharp">Sharp Studio</option>
                    <option value="rounded">Balanced Rounded</option>
                    <option value="soft">Soft Pill</option>
                  </select>
                </div>
              </div>

              {/* Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      App UI Scale
                    </span>
                    <span className="font-mono text-amber-300">
                      {settings.uiBaseFontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={13}
                    max={18}
                    step={1}
                    value={settings.uiBaseFontSize}
                    onChange={(e) =>
                      patch({ uiBaseFontSize: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      Editor Source Size
                    </span>
                    <span className="font-mono text-amber-300">
                      {settings.editorFontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={24}
                    step={1}
                    value={settings.editorFontSize}
                    onChange={(e) =>
                      patch({ editorFontSize: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      Preview Sheet Size
                    </span>
                    <span className="font-mono text-amber-300">
                      {settings.previewFontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={13}
                    max={28}
                    step={1}
                    value={settings.previewFontSize}
                    onChange={(e) =>
                      patch({ previewFontSize: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      Stage Lyrics Size
                    </span>
                    <span className="font-mono text-amber-300">
                      {settings.fontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={48}
                    step={1}
                    value={settings.fontSize}
                    onChange={(e) =>
                      patch({ fontSize: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      Chord Size Ratio
                    </span>
                    <span className="font-mono text-amber-300">
                      {Math.round(settings.chordFontScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.25}
                    step={0.05}
                    value={settings.chordFontScale}
                    onChange={(e) =>
                      patch({ chordFontScale: parseFloat(e.target.value) })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 font-medium">
                      Lyrics Line Spacing
                    </span>
                    <span className="font-mono text-amber-300">
                      {settings.lyricsLineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.1}
                    max={2.0}
                    step={0.05}
                    value={settings.lyricsLineHeight}
                    onChange={(e) =>
                      patch({ lyricsLineHeight: parseFloat(e.target.value) })
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#151c29] px-4 py-3">
                <span className="text-xs font-medium text-white">
                  Spacing Between Verses &amp; Choruses
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "compact", label: "Compact" },
                      { id: "normal", label: "Normal" },
                      { id: "relaxed", label: "Relaxed" },
                    ] as Array<{ id: SectionSpacing; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patch({ sectionSpacing: opt.id })}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                        settings.sectionSpacing === opt.id
                          ? "bg-amber-500 text-slate-950"
                          : "bg-[#121722] text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "footswitch" && (
            <div className="rounded-2xl border border-white/10 bg-[#121722] p-5">
              <FootswitchSettingsPanel settings={settings} notify={notify} />
            </div>
          )}
        </div>

        {/* Right Sticky Live Preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
          {/* Mini Card Preview */}
          <div className="rounded-2xl border border-white/10 bg-[#121722] p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              Live Card Preview
            </div>
            <div
              className={`rounded-2xl border border-white/10 bg-[#151c29] ${
                settings.compactCards ? "p-3" : "p-4"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-white">
                    Συννεφιασμένη Κυριακή
                  </div>
                  {settings.showArtistNames && (
                    <div className="text-xs text-slate-400 mt-0.5">
                      Βασίλης Τσιτσάνης
                    </div>
                  )}
                </div>
                <span className="rounded-lg bg-amber-500/15 border border-amber-400/25 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                  Dm
                </span>
              </div>

              {(settings.showTempoAndTimeSig || settings.showDurations) && (
                <div className="flex items-center gap-3 text-xs text-slate-400 mt-2">
                  {settings.showTempoAndTimeSig && <span>84 BPM • 9/8</span>}
                  {settings.showDurations && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      3:45
                    </span>
                  )}
                </div>
              )}

              {settings.showSongTags && !settings.compactCards && (
                <div className="flex gap-1.5 mt-2.5">
                  <span className="rounded-md bg-white/6 px-2 py-0.5 text-[11px] text-slate-400">
                    #ρεμπέτικο
                  </span>
                  <span className="rounded-md bg-white/6 px-2 py-0.5 text-[11px] text-slate-400">
                    #κλασικό
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Live Song Sheet Preview */}
          <div className="rounded-2xl border border-white/10 bg-[#121722] p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Live Song Sheet Preview
              </span>
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                {settings.previewFontSize}px
              </span>
            </div>

            <ChordSheet
              content={PREVIEW_SAMPLE_CHORDPRO}
              originalKey="Dm"
              showChords={settings.showChords}
              showSectionLabels={settings.showSectionLabels}
              showChorusHighlight={settings.showChorusHighlight}
              showSongComments={settings.showSongComments}
              showTabs={settings.showTabs}
              showHelperText={settings.showHelperText}
              dropMarkerStyle={settings.dropMarkerStyle}
              fontSize={settings.previewFontSize}
              chordColor={settings.chordColor}
              chorusBorderColor={settings.chorusBorderColor}
              theme="studio"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
