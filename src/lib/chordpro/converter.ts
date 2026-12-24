import type { Song } from '../../types/models';
import { parseDuration } from './format';
import { parseChord } from './musicTheory';
import { parseChordPro } from './parser';

export function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return false;
  if (/\[[^\]]+\]/.test(trimmed)) return false;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let chordCount = 0;
  for (const token of tokens) {
    const cleaned = token.replace(/^[|(]+|[|),]+$/g, '');
    if (!cleaned) continue;
    if (/^N\.?C\.?$/i.test(cleaned) || cleaned === '-' || cleaned === '/') {
      chordCount += 1;
      continue;
    }
    if (parseChord(cleaned)) {
      chordCount += 1;
    } else {
      return false;
    }
  }
  return chordCount > 0;
}

export function convertChordsOverLyricsToChordPro(rawText: string): string {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const output: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const nextLine = i + 1 < lines.length ? lines[i + 1] : undefined;

    if (isChordLine(line)) {
      // Extract chords with their exact column positions
      const chords: Array<{ col: number; chord: string }> = [];
      const re = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(line)) !== null) {
        const cleaned = match[0].replace(/^[|]+|[|]+$/g, '');
        if (cleaned) {
          chords.push({ col: match.index, chord: cleaned });
        }
      }

      if (nextLine !== undefined && nextLine.trim().length > 0 && !isChordLine(nextLine)) {
        // Merge chords into lyric line from right to left so indices remain accurate
        let merged = nextLine;
        const maxCol = chords.reduce((m, c) => Math.max(m, c.col), 0);
        if (maxCol > merged.length) {
          merged = merged.padEnd(maxCol, ' ');
        }
        for (let c = chords.length - 1; c >= 0; c--) {
          const { col, chord } = chords[c];
          merged = `${merged.slice(0, col)}[${chord}]${merged.slice(col)}`;
        }
        output.push(merged.trimEnd());
        i += 2;
        continue;
      }

      // Standalone chord line (e.g., intro progression)
      output.push(chords.map((c) => `[${c.chord}]`).join(' '));
      i += 1;
      continue;
    }

    output.push(line);
    i += 1;
  }

  return output.join('\n');
}

export function exportSongToChordPro(song: Song): string {
  const lines = song.content.replace(/\r\n/g, '\n').split('\n');
  const hasDirective = (names: string[]) =>
    lines.some((l) => {
      const m = l.trim().match(/^\{\s*([a-zA-Z_]+)\s*:/);
      return m ? names.includes(m[1].toLowerCase()) : false;
    });

  const headers: string[] = [];
  if (song.title && !hasDirective(['t', 'title'])) headers.push(`{title: ${song.title}}`);
  if (song.artist && !hasDirective(['artist', 'composer'])) headers.push(`{artist: ${song.artist}}`);
  if (song.key && !hasDirective(['key'])) headers.push(`{key: ${song.key}}`);
  if (song.capo > 0 && !hasDirective(['capo'])) headers.push(`{capo: ${song.capo}}`);
  if (song.tempo && !hasDirective(['tempo', 'bpm'])) headers.push(`{tempo: ${song.tempo}}`);
  if (song.timeSignature && !hasDirective(['time'])) headers.push(`{time: ${song.timeSignature}}`);

  if (headers.length === 0) return song.content;
  return `${headers.join('\n')}\n\n${song.content.trimStart()}`;
}

export function parseImportedChordProFile(filename: string, rawText: string) {
  const hasInlineChords = /\[[A-Ga-g][^\]]*\]/.test(rawText);
  const content = hasInlineChords ? rawText : convertChordsOverLyricsToChordPro(rawText);
  const parsed = parseChordPro(content);
  const baseName = filename.replace(/\.(cho|chopro|pro|crd|txt)$/i, '').replace(/[_-]+/g, ' ').trim();

  return {
    title: parsed.metadata.title || baseName || 'Untitled Song',
    artist: parsed.metadata.artist || parsed.metadata.subtitle || '',
    key: parsed.metadata.key || 'C',
    capo: parsed.metadata.capo ?? 0,
    tempo: parsed.metadata.tempo ?? null,
    timeSignature: parsed.metadata.time || '4/4',
    durationSec: parsed.metadata.duration ? parseDuration(parsed.metadata.duration) || 210 : 210,
    tags: [] as string[],
    notes: '',
    defaultScrollSpeed: 1.0,
    content: content.trim(),
  };
}
