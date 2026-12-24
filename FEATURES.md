# Setlist Studio — Comprehensive Feature Reference

**Setlist Studio** is a local-first, offline-capable Web App & Progressive Web App (PWA) for musicians and bands to manage ChordPro songbooks, organize gig setlists, fetch Greek and international lyrics in single or batch mode, and perform live with hands-free Bluetooth footswitch control.

---

## 1. Song Library & Organization
- **Full-Text & Metadata Search**: Search instantly across song titles, artists, tags, and lyrics.
- **Greek-Aware Search Normalization**: Tonos-insensitive, punctuation-tolerant, and final-sigma-normalized (`ς` → `σ`) search so queries like `αθηνα`, `σ αγαπω`, or `συννεφιασμενη κυριακη` match accented Greek songs effortlessly.
- **Filtering & Sorting**: Filter by Musical Key, `#Tags`, or Band/Workspace (`All`, `Personal Only`, or a specific band); sort by Title, Artist, Key, BPM, or Recently Edited.
- **Clean New-Song Draft Workflow**: Clicking **New Song** opens an unsaved draft (`#/songs/new`) so backing out never leaves empty `"Untitled Song"` entries behind. Saving a new song automatically returns to the main Song Library (configurable in Settings).
- **Multi-File Import (Drag & Drop or Picker)**: Import `.cho`, `.chopro`, `.pro`, `.crd`, and `.txt` files directly into the library. Plain chords-over-lyrics files are automatically converted to inline ChordPro.
- **ChordPro Export with Greek Unicode Filenames**: Export any song as a standards-compliant `.cho` file while preserving Greek and international Unicode letters in filenames (e.g. `συννεφιασμένη-κυριακή.cho`).
- **Quick Song Actions**: Duplicate songs, delete songs (with optional confirmation toggle), or jump straight into Stage Mode from any song card.
- **Pre-Seeded Starter Repertoire**: Comes pre-loaded on first launch with a sample band, 6 formatted ChordPro songs, and 2 sample setlists.

---

## 2. ChordPro Editor & Music Theory Engine
- **Responsive Split-Pane Editor**: Edit raw ChordPro on the left with a live rendered `ChordSheet` preview on the right (switches to clean Edit / Preview tabs on mobile & narrow tablets).
- **Collapsible Song Metadata Panel**: Track Title, Artist, Key, Capo (`0–11`), BPM, Time Signature, Duration (`mm:ss`), Default Auto-Scroll Speed (`0.4x–2.4x`), Band/Workspace, `#Tags`, and Performance Notes.
- **Full ChordPro Directive Support**:
  - Metadata: `{title}`/`{t}`, `{subtitle}`/`{st}`, `{artist}`, `{key}`, `{capo}`, `{tempo}`, `{time}`, `{duration}`
  - Sections: `{start_of_verse}`/`{sov}`, `{start_of_chorus}`/`{soc}`, `{start_of_bridge}`/`{sob}`, `{start_of_tab}`/`{sot}` (with optional custom labels like `{start_of_chorus: Ρεφρέν}`)
  - Inline cues & custom scroll stops: `{comment}`/`{c}` and `{drop}` / `{drop: Label}`
- **Precision Chord-Over-Syllable Rendering**: Uses inline-flex chord/lyric clusters so chords stay locked directly above the exact syllable (including mid-word placements like `A[G]mazing`), without line-wrap drift.
- **One-Click Chords-Over-Lyrics Converter**: Paste standard plain-text chord charts (chords on lines above lyrics) and click **Convert Chords** to merge them into inline `[Chord]` ChordPro syntax at exact character columns.
- **Live Transposition & Permanent Key Baking**:
  - Transpose live in semitone steps (`-` / `+`) with full support for slash chords (`D/F#`), jazz extensions (`maj7`, `m7b5`, `sus2`, `sus4`, `add9`, `dim`, `aug`), and `N.C.` preservation.
  - Click **Apply Key** to permanently rewrite the ChordPro text and `{key:}` directive in the new key.
- **Smart Capo Calculator**: Displays both the **Sounding Key** (for bass, keys, horns) and the **Played Shapes Key** (for guitarists using a capo), shifting displayed chord shapes automatically.
- **Nashville Number System**: Toggle Nashville numbering (`1`, `2m`, `4`, `5`, `6m`, `5/7`) with support for both major and relative minor keys.
- **Enharmonic Spelling Control**: Choose **Auto ♯/♭** (follows standard flat/sharp key signatures), **Sharps ♯**, or **Flats ♭**.
- **Print-Ready Chord Sheets**: Dedicated `@media print` stylesheet hides app chrome and prints clean black-on-white chord charts.

---

## 3. Greek & International Lyrics Fetcher (Single & Batch)
### Single-Song Lyrics Fetcher (`Fetch Lyrics`)
- **3-Layer Multi-Source Lookup**:
  1. **`stixoi.info` & `greeklyrics.gr` (Direct Local Proxy)**: Built directly into Vite (`npm run dev` / `npm run preview` on `/api/lyrics/*`) and available as a standalone server (`npm run proxy` on port `3001`, with configurable LAN proxy URL in Settings for tablets). Extracts clean stanza-separated Greek lyrics plus Schema.org JSON-LD credits (`Ερμηνεία`, `Μουσική`, `Στίχοι`, `Έτος`), automatically strips the `English Translation` section on `greeklyrics.gr`, enforces strict host allowlisting, and detects anti-bot challenges cleanly.
  2. **`LRCLIB` (`lrclib.net/api`)**: Direct browser lookup for international and mainstream Greek tracks with automatic tonos-stripped retry, returning exact track duration and optional time-synced LRC lyrics (`syncedLyrics`).
  3. **Direct Song URL Support**: Paste any `stixoi.info/songs/...` or `greeklyrics.gr/songs/...` URL straight into the search bar to fetch and format that page immediately.
- **Greek-Aware Smart Paste Tab**:
  - Includes 1-click browser search deep-links for `stixoi.info` and `greeklyrics.gr`, plus a **Paste Clipboard** button.
  - Automatically extracts Greek credits (`Στίχοι:`, `Μουσική:`, `Πρώτη εκτέλεση:`, `Ερμηνεία:`), removes noisy `Άλλοι ερμηνευτές:` lists, strips numeric LRC timestamps (`[01:23.45]`) without touching `[Am]` chords, wraps repeated refrains in `{start_of_chorus: Ρεφρέν}` (or `Chorus`), numbers verses (`Στροφή 1` / `Verse 1`), and converts chords-over-lyrics automatically.
- **Flexible Insertion**: Create a brand-new song directly from the Song Library, or **Replace Lyrics** / **Append to End** inside the Song Editor (with optional metadata sync).

### Multi-Song Batch Lyrics Fetcher (`Batch Fetch`)
- **Flexible Multi-Title Input**: Paste or upload a `.txt` list of song titles (one per line). Automatically parses plain titles, `Title - Artist`, `Title — Artist`, `Title (Artist)`, numbered/bulleted tracklists (`01.`, `2)`, `-`, `•`), trailing durations (`3:45`), and direct song URLs while ignoring set headers (`Set 1:`, `Μέρος Α'`).
- **Smart Auto Source Routing & Concurrency Queue**: Routes Greek-script titles to `stixoi.info` + `greeklyrics.gr` first (with `LRCLIB` fallback) and Latin titles to `LRCLIB` first (with Greek fallback for Greeklish), using a polite 3-worker concurrency pool with live progress tracking and a **Stop** button.
- **Smart Ranking, Duplicate Protection & Review**:
  - Ranks search hits with tonos-insensitive title/artist matching (including reversed `Artist - Title` lines).
  - Flags songs that already exist in your library (unchecked by default to avoid duplicates).
  - Switch between alternative matches per row via dropdown, edit & retry missed titles inline, and inspect each song in a live `ChordSheet` / ChordPro preview before saving.
- **One-Click Instant Setlist Creation**: Optionally check **Also create a Setlist from these songs** to save all matched songs and automatically generate a ready-to-play gig setlist in that exact order.

---

## 4. Setlist Manager
- **Gig Metadata & Organization**: Track Setlist Name, Venue, Gig Date, Band/Workspace, and Gig Notes (with collapsible Details panel).
- **Drag-and-Drop Reordering**: Smooth mouse and touch reordering via `@dnd-kit` plus accessible Up/Down buttons.
- **Set Breaks & Runtime Calculations**: Insert labeled set dividers (`Set 1`, `Set 2`, `Intermission`, `Encore`) with optional break durations, displaying automatic overall runtime and per-set duration subtotals.
- **Shrinking, Duplicate-Free Song Pool**: Adding a song removes it immediately from the **Add Songs** modal pool so you can never add the same song twice and the pool shortens with every pick (removing a song from the setlist returns it to the pool). Includes tonos-insensitive search inside the picker.
- **Per-Gig Song Overrides**: Customize Transpose (`±` semitones), Capo fret, and Gig Stage Notes per song inside a setlist without altering the master song chart.
- **Instant Stage Launch**: Launch Stage Mode from song #1 or start directly from any song in the running order.
- **Print & Share**: Print clean paper gig sheets, export portable `.setlist.json` bundles (including referenced songs & band metadata), or copy a compact UTF-8-safe `#share=` URL link.

---

## 5. Live Stage / Performance Mode
- **Automatic Fullscreen**: Enters browser fullscreen automatically when launching Stage Mode (and exits fullscreen when leaving), with a manual fullscreen toggle button in the banner.
- **Distraction-Free Top Banner + Mirrored End-of-Song Bottom Banner**:
  - While entering Stage Mode and playing through a song, **only the Top Banner** stays visible (displaying Exit, Song Info, BPM pulse, Wake Lock, compact Auto-Scroll controls, Prev/Next song buttons, Footswitch profile pill, Key/Capo badge, Setlist Queue counter, Fullscreen toggle, and Stage Settings).
  - When you scroll to the end of the song, a **mirrored Bottom Banner** automatically appears with the same controls and next-song cue (hiding again if you scroll back up).
- **Double-Click / Double-Tap to Exit**: Double-clicking (mouse) or double-tapping (touch, with mobile double-tap zoom suppressed) anywhere on the lyrics canvas exits Stage Mode immediately without interfering with UI buttons or drawers.
- **Smooth Sub-Pixel Auto-Scroll**: `requestAnimationFrame` float-accumulator scrolling calibrated to each song's duration with `0.25x–3.0x` speed control, instant Back-to-Top, and automatic pause upon manual wheel/touch scrolling.
- **Manual "Drop To Here" Scroll Points (`{drop}` / `{drop: Label}`)**:
  - Place `{drop}` or `{drop: Chorus 2}` markers anywhere in a song using **+ Drop Point** in the editor to customize exact Bluetooth footswitch scroll landing positions.
  - Choose from 3 visibility modes (**Visible**, **Transparent / Subtle**, or **Hidden** zero-height invisible DOM anchors) — markers remain active for footswitch scrolling even when completely hidden.
  - Songs without `{drop}` markers fall back automatically to your configured viewport scroll step percentage.
- **Screen Wake Lock**: Uses the Screen Wake Lock API (with automatic re-acquisition on tab visibility) to prevent tablets and phones from sleeping mid-set.
- **Visual Silent BPM Metronome**: Subtle pulsing beat dot synced to the song's tempo without emitting audio on stage.
- **Live On-Stage Adjustments**: Live Transpose & Capo controls (with 1-click **Save Key/Capo to Setlist**), Two-Column landscape mode, Quick Setlist Jump drawer, optional bottom **Up Next** card, and touch left/right swipe navigation.

---

## 6. Bluetooth Footswitch & Thomann Pageturn (Item 602473) Engine
- **Dedicated Thomann Pageturn Hardware Profiles**:
  - **Universal Auto (Modes 1–4)**: Recognizes `PageUp`/`PageDown`, `←`/`→`, `↑`/`↓`, and `MediaTrackPrevious`/`MediaTrackNext` simultaneously out of the box without cycling the pedal's `[Mode]` button.
  - Individual profiles for **Mode 1 (`PgUp`/`PgDn`)**, **Mode 2 (`←`/`→` or `Q`/`E`)**, **Mode 3 (`↑`/`↓`)**, **Mode 4 (Multimedia Keys + Web Media Session API)**, **Mode 5 (`Space`/`Enter`)**, **Mouse-Click Pedal Mode** (Left/Right Click with browser context-menu suppression), and **Custom Key Bindings**.
- **Tap & Long-Press (Hold) Actions**: Assign independent Single-Tap and Hold actions for both Left and Right switches across 12 actions: *Smart Forward*, *Smart Back*, *Scroll Down/Up*, *Next/Previous Song*, *Play/Pause Auto-Scroll*, *Jump to Top*, *Auto-Scroll Speed +/-*, *Show/Hide Chords*, *Show/Hide Banner*, or *Disabled*.
- **Smart Edge Turn Modes**: When reaching the end or top of a song, choose between **Two-Tap Guard** (1st tap arms song advance, 2nd tap advances to prevent accidental skips), **Instant Advance**, or **Stop at Song End**.
- **Stage Hardware Safeguards**:
  - Capture-phase event interception & button-focus blur guard so `Space` and `Enter` never double-click focused UI buttons and mobile soft keyboards stay suppressed.
  - Configurable mechanical switch **Debounce (`0–600ms`)** and **Hold Threshold (`300–1200ms`)**.
  - **Thomann Standby-Wake Chord Protection**: Detects simultaneous Left + Right presses (the Thomann Pageturn gesture to wake from 20-minute auto-standby) and absorbs them cleanly without jumping pages or songs.
- **Live Pedal Tester & Mode Detector**: Available in both **Stage Settings** and **Settings → Footswitch & Pedals** — flashes virtual Left/Right foot switches live, reports raw keycodes, and automatically identifies which Thomann Pageturn LED Mode (`Mode 1–5`) is active.

---

## 7. Comprehensive Settings, Declutter & Visual Studio (`#/settings`)
- **Quick Modes**:
  - **Zen Minimal Preset**: One-click toggle that hides all toast popups, delete confirmation dialogs, helper text/explanations, sync badges, workspace filters, song comments, tags, section boxes, BPM/durations, stage cues, and collapses metadata panels.
  - **Standard UI** & **Reset All** presets.
- **Declutter & Popups Controls**: Independently toggle Toast Notification Popups, Delete Confirmation Popups, Explanations/Subtitles/Helping Text, Post-Save Navigation (`New Songs Return to Library` / `Every Save` / `Stay in Editor`), Collapsed Metadata Panels by Default, Compact Cards & Rows, Workspace/Band Filter, and Sync Queue/Offline Badges.
- **Song & Stage Element Toggles**: Show or hide Chords, Section Headers, Chorus Highlight Box & Left Bar, Song Comments/Credits, Guitar Tab Blocks, `#Tags`, BPM & Time Signature, Durations, Artist Names, Gig/Stage Notes, Stage "Up Next" Card, Stage Scroll Progress Strip, and `{drop}` Marker Visibility (`Visible` / `Transparent` / `Hidden`).
- **Themes & Full Custom Palette**:
  - 7 built-in themes: *Midnight Obsidian*, *Pure OLED Black*, *Warm Studio*, *Arctic Slate*, *Deep Pine*, *Daylight Paper (Light)*, and *Warm Parchment (Light)*.
  - Individual color pickers & hex inputs for App Background, Cards & Panels, Primary Text, Accent & Buttons, Chord Symbols, and Chorus Bar (with automatic light/dark contrast adaptation), plus Stage Canvas override (`OLED`, `Studio Dark`, `Daylight`, or `Match Custom App Theme`).
- **Typography & Layout Controls**: Separate font families for App UI, Lyrics, and Chords; App UI Scale (`13–18px`), Editor Font Size (`12–24px`), Preview Sheet Size (`13–28px`), Stage Lyrics Size (`14–48px`), Chord Size Ratio (`65%–125%`), Lyric & Chord Font Weights, Line Spacing (`1.1–2.0`), Verse/Chorus Section Spacing (`Compact`/`Normal`/`Relaxed`), and Corner Style (`Sharp`/`Rounded`/`Soft`).
- **Live Interactive Preview**: Sticky right-hand **Live Card Preview** and **Live Song Sheet Preview** reflecting every color, font, spacing, and visibility toggle in real time.

---

## 8. Offline PWA, Local-First Database & Band Sharing
- **Installable Offline PWA**: Powered by `vite-plugin-pwa` with Workbox precaching and standalone Web App Manifest so the entire app works offline on phones, tablets, and desktops.
- **Local-First IndexedDB Storage (`Dexie`)**: Every song, setlist, band, and setting is stored locally with UUIDs, `bandId`, version counters, timestamps, soft-delete tombstones (`deletedAt`), and a transactional `syncOutbox` queue.
- **Band Workspaces**: Create bands, maintain bandmate rosters (name, instrument, email, role), copy invite codes, and filter songs/setlists per band.
- **Bundle Backup, Sharing & Smart Merge**: Export full backups, per-band packs, or individual setlists as `.setlist.json` (or UTF-8 `#share=` URLs), and import them via **Smart Merge** (newer timestamp wins) or **Import as Copies**.
- **Cloud-Sync-Ready Architecture**: Built around a clean `SyncAdapter` + `SyncEngine` interface (`src/sync/`) ready to connect to a Supabase or Cloudflare Workers + D1 backend without UI changes.
