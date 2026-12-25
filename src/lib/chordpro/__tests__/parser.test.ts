import { describe, expect, it } from "vitest";
import {
  convertChordsOverLyricsToChordPro,
  detectHeaderAliases,
  isChordLine,
  rewriteHeaders,
} from "../converter";
import { formatDuration, parseDuration } from "../format";
import {
  parseChordPro,
  parseLyricLine,
  transposeChordProText,
} from "../parser";

describe("ChordPro parser & converter", () => {
  it("parses mid-word inline chords without injecting extra spaces", () => {
    const segments = parseLyricLine(
      "A[G]mazing grace, how [C]sweet the [G]sound",
    );
    expect(segments).toEqual([
      { chord: null, lyric: "A" },
      { chord: "G", lyric: "mazing grace, how " },
      { chord: "C", lyric: "sweet the " },
      { chord: "G", lyric: "sound" },
    ]);
  });

  it("parses metadata directives, sections, comments, and tabs", () => {
    const source = `{title: Test Song}
{artist: Folk Band}
{key: G}
{capo: 2}
{tempo: 96}
{time: 3/4}

{comment: Soft intro}

{start_of_verse: Verse 1}
[G]Hello [C]world
{end_of_verse}

{start_of_chorus: Chorus}
[D]Sing it [G]loud
{end_of_chorus}

{start_of_tab}
e|---3---0---|
{end_of_tab}`;

    const parsed = parseChordPro(source);
    expect(parsed.metadata).toEqual({
      title: "Test Song",
      artist: "Folk Band",
      key: "G",
      capo: 2,
      tempo: 96,
      time: "3/4",
    });

    expect(
      parsed.sections.some((s) => s.type === "verse" && s.label === "Verse 1"),
    ).toBe(true);
    expect(
      parsed.sections.some((s) => s.type === "chorus" && s.label === "Chorus"),
    ).toBe(true);
    expect(
      parsed.sections.some(
        (s) => s.type === "tab" && s.lines[0].text === "e|---3---0---|",
      ),
    ).toBe(true);
  });

  it("transposes raw ChordPro text and key directive", () => {
    const input = `{key: G}
A[G]mazing [C]grace [D/F#]sound`;
    expect(transposeChordProText(input, 2, "auto")).toBe(`{key: A}
A[A]mazing [D]grace [E/G#]sound`);
  });

  it("does not transpose bracketed labels in tabs or non-chord directives, while transposing comment chords and using fallback key (Bug 6)", () => {
    const input = `{title: Medley [A]}
{start_of_tab: Riff [E]}
[E]|---0---3---|
[A]|---2---2---|
{end_of_tab}
{comment: Intro vamp: [Dm] [C]}
{start_of_verse: Section [A]}
{drop: Cue [G]}
[Dm]Line one [Bb]line two
{end_of_verse}`;

    // Fallback key Dm transposed +2 -> Em (uses sharps: F#m/D, C->D, Bb->C)
    const transposed = transposeChordProText(input, 2, "auto", "Dm");
    expect(transposed).toContain("{title: Medley [A]}");
    expect(transposed).toContain("{start_of_tab: Riff [E]}");
    expect(transposed).toContain("[E]|---0---3---|");
    expect(transposed).toContain("[A]|---2---2---|");
    expect(transposed).toContain("{comment: Intro vamp: [Em] [D]}");
    expect(transposed).toContain("{start_of_verse: Section [A]}");
    expect(transposed).toContain("{drop: Cue [G]}");
    expect(transposed).toContain("[Em]Line one [C]line two");
  });

  it("identifies chord-only lines and converts chords-over-lyrics", () => {
    expect(isChordLine("G        C        D")).toBe(true);
    expect(isChordLine("Am   F/A   E7")).toBe(true);
    expect(isChordLine("Amazing grace how sweet")).toBe(false);
    expect(isChordLine("[G]Amazing [C]grace")).toBe(false);

    const raw = `G          C        G
Amazing grace how sweet`;
    const converted = convertChordsOverLyricsToChordPro(raw);
    expect(converted).toBe("[G]Amazing gra[C]ce how sw[G]eet");

    // Rejects pure spacer lines without real chords
    expect(isChordLine("- - -")).toBe(false);
    expect(isChordLine("| / / |")).toBe(false);

    // Unwraps parenthesized/punctuated chords, skips rhythm spacers, preserves tension parens, and strips Greek capital accents
    expect(isChordLine("| Am - G7(b9) | (F) / E7, |")).toBe(true);
    const greekRaw = `| Am - G7(b9) | (F) / E7, |
Όταν σε βλέπω βροχερή, Άνοιξη μου`;
    const greekConverted = convertChordsOverLyricsToChordPro(greekRaw);
    expect(greekConverted).not.toContain("[-]");
    expect(greekConverted).not.toContain("[/]");
    expect(greekConverted).not.toContain("[(F)]");
    expect(greekConverted).toContain("[Am]");
    expect(greekConverted).toContain("[G7(b9)]");
    expect(greekConverted).toContain("[F]");
    expect(greekConverted).toContain("[E7]");
    expect(greekConverted).toContain("Οτ[Am]αν");
    expect(greekConverted).toContain("Ανοιξη");
    expect(greekConverted).not.toMatch(/[ΆΈΉΊΌΎΏ]/);
  });

  it("formats and parses durations cleanly", () => {
    expect(formatDuration(215)).toBe("3:35");
    expect(formatDuration(3720)).toBe("1h 02m");
    expect(parseDuration("3:35")).toBe(215);
    expect(parseDuration("1:02:05")).toBe(3725);
  });

  it("preserves canonical header ordering and aliases across clear and retype", () => {
    const initial = `{t: Old Title}
{key: G}
{bpm: 92}

[G]Amazing grace`;
    const aliases = detectHeaderAliases(initial);
    expect(aliases).toEqual({ title: "t", key: "key", tempo: "bpm" });

    const cleared = rewriteHeaders(
      initial,
      { title: "", tempo: "" },
      true,
      aliases,
    );
    expect(cleared).toBe(`{key: G}

[G]Amazing grace`);

    const restored = rewriteHeaders(
      cleared,
      { title: "New Title", capo: "3", tempo: "100" },
      true,
      aliases,
    );
    expect(restored).toBe(`{t: New Title}
{key: G}
{capo: 3}
{bpm: 100}

[G]Amazing grace`);

    // Empty editor does not inject trailing blank lines
    expect(rewriteHeaders("", { title: "Draft Song" }, true)).toBe(
      "{title: Draft Song}",
    );
  });
});
