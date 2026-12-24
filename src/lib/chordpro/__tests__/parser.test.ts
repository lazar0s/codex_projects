import { describe, expect, it } from 'vitest';
import {
  convertChordsOverLyricsToChordPro,
  isChordLine,
} from '../converter';
import { formatDuration, parseDuration } from '../format';
import {
  parseChordPro,
  parseLyricLine,
  transposeChordProText,
} from '../parser';

describe('ChordPro parser & converter', () => {
  it('parses mid-word inline chords without injecting extra spaces', () => {
    const segments = parseLyricLine('A[G]mazing grace, how [C]sweet the [G]sound');
    expect(segments).toEqual([
      { chord: null, lyric: 'A' },
      { chord: 'G', lyric: 'mazing grace, how ' },
      { chord: 'C', lyric: 'sweet the ' },
      { chord: 'G', lyric: 'sound' },
    ]);
  });

  it('parses metadata directives, sections, comments, and tabs', () => {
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
      title: 'Test Song',
      artist: 'Folk Band',
      key: 'G',
      capo: 2,
      tempo: 96,
      time: '3/4',
    });

    expect(parsed.sections.some((s) => s.type === 'verse' && s.label === 'Verse 1')).toBe(true);
    expect(parsed.sections.some((s) => s.type === 'chorus' && s.label === 'Chorus')).toBe(true);
    expect(parsed.sections.some((s) => s.type === 'tab' && s.lines[0].text === 'e|---3---0---|')).toBe(true);
  });

  it('transposes raw ChordPro text and key directive', () => {
    const input = `{key: G}
A[G]mazing [C]grace [D/F#]sound`;
    expect(transposeChordProText(input, 2, 'auto')).toBe(`{key: A}
A[A]mazing [D]grace [E/G#]sound`);
  });

  it('identifies chord-only lines and converts chords-over-lyrics', () => {
    expect(isChordLine('G        C        D')).toBe(true);
    expect(isChordLine('Am   F/A   E7')).toBe(true);
    expect(isChordLine('Amazing grace how sweet')).toBe(false);
    expect(isChordLine('[G]Amazing [C]grace')).toBe(false);

    const raw = `G          C        G
Amazing grace how sweet`;
    const converted = convertChordsOverLyricsToChordPro(raw);
    expect(converted).toBe('[G]Amazing gra[C]ce how sw[G]eet');
  });

  it('formats and parses durations cleanly', () => {
    expect(formatDuration(215)).toBe('3:35');
    expect(formatDuration(3720)).toBe('1h 02m');
    expect(parseDuration('3:35')).toBe(215);
    expect(parseDuration('1:02:05')).toBe(3725);
  });
});
