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

type ChartFields = Pick<
  Song,
  'title' | 'artist' | 'key' | 'capo' | 'tempo' | 'timeSignature' | 'durationSec'
>;
export function chartDuration(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function fields(song: ChartFields) {
  return {
    title: song.title,
    artist: song.artist,
    key: song.key,
    capo: song.capo ? String(song.capo) : '',
    tempo: song.tempo ? String(song.tempo) : '',
    time: song.timeSignature,
    duration: chartDuration(song.durationSec),
  };
}
type Header = keyof ReturnType<typeof fields>;
const known = /^\s*\{\s*(t|title|artist|key|capo|tempo|bpm|time|duration)\s*:[^}]*\}\s*$/i;

export function rewriteHeaders(
  content: string,
  values: Partial<Record<Header, string>>,
  complete = false,
) {
  const seen = new Set<string>();
  const lines = content
    .replace(/\r\n/g, '\n')
    .split('\n')
    .flatMap((line) => {
      const alias = known.exec(line)?.[1]?.toLowerCase();
      if (!alias) return [line];
      const field = (alias === 't' ? 'title' : alias === 'bpm' ? 'tempo' : alias) as Header;
      const value = values[field];
      if (value === undefined) return [line];
      seen.add(field);
      return value ? ['{' + alias + ': ' + value + '}'] : [];
    });
  const extra = complete
    ? Object.entries(values)
        .filter(([key, value]) => value && !seen.has(key))
        .map(([key, value]) => '{' + key + ': ' + value + '}')
    : [];
  return (extra.length ? extra.join('\n') + '\n\n' : '') + lines.join('\n');
}

export function headerConflicts(song: ChartFields & { content: string }) {
  const meta = parseChordPro(song.content).metadata;
  const conflicts: string[] = [];
  for (const [name, value] of Object.entries(fields(song))) {
    const raw = meta[name as keyof typeof meta];
    if (raw === undefined) continue;
    if (name === 'artist' && !/^\s*\{\s*artist\s*:/im.test(song.content)) continue;
    if (
      name === 'duration'
        ? parseDuration(String(raw)) !== song.durationSec
        : String(raw) !== value && !(name === 'capo' && raw === 0 && !value)
    )
      conflicts.push(name);
  }
  return conflicts;
}

export function syncChart(song: ChartFields & { content: string }) {
  return rewriteHeaders(song.content, fields(song));
}
export function exportSongToChordPro(song: ChartFields & { content: string }): string {
  return rewriteHeaders(song.content, fields(song), true);
}

export function parseImportedChordProFile(filename: string, rawText: string) {
  const hasInlineChords = /\[[A-Ga-g][^\]]*\]/.test(rawText);
  const content = hasInlineChords ? rawText : convertChordsOverLyricsToChordPro(rawText);
  const parsed = parseChordPro(content);
  const baseName = filename
    .replace(/\.(cho|chopro|pro|crd|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  return {
    title: parsed.metadata.title || baseName || 'Untitled Song',
    artist: parsed.metadata.artist || parsed.metadata.subtitle || '',
    key: parsed.metadata.key || 'C',
    capo: parsed.metadata.capo ?? 0,
    tempo: parsed.metadata.tempo ?? null,
    timeSignature: parsed.metadata.time || '4/4',
    durationSec: parsed.metadata.duration
      ? parseDuration(parsed.metadata.duration) || 210
      : 210,
    tags: [] as string[],
    notes: '',
    defaultScrollSpeed: 1.0,
    content: content.trim(),
  };
}
