import type { Song } from "../../types/models";
import { stripGreekCapitalAccents } from "../greekText";
import { parseDuration } from "./format";
import { parseChord } from "./musicTheory";
import { parseChordPro } from "./parser";

const RHYTHM_SPACER_RE = /^(?:[-–—/%]+|\(?x\d+\)?|\(?\d+x\)?)$/i;

function normalizeChordToken(rawToken: string): {
  kind: "chord" | "spacer" | "empty" | "invalid";
  chord?: string;
} {
  let cleaned = rawToken.replace(/^[|]+|[|,]+$/g, "");
  if (!cleaned) return { kind: "empty" };

  if (RHYTHM_SPACER_RE.test(cleaned)) {
    return { kind: "spacer" };
  }

  // Only unwrap outer parentheses when the entire token is wrapped e.g. "(F)" or "(Am7)",
  // preserving tension parentheses on chords like "G7(b9)" or "C(add9)".
  while (
    cleaned.startsWith("(") &&
    cleaned.endsWith(")") &&
    cleaned.length > 2
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/,+$/g, "");
  if (!cleaned) return { kind: "empty" };

  if (RHYTHM_SPACER_RE.test(cleaned)) {
    return { kind: "spacer" };
  }

  if (/^N\.?C\.?$/i.test(cleaned)) {
    return { kind: "chord", chord: "N.C." };
  }

  if (parseChord(cleaned)) {
    return { kind: "chord", chord: cleaned };
  }

  return { kind: "invalid" };
}

export function isChordLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return false;
  if (/\[[^\]]+\]/.test(trimmed)) return false;

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let realChordCount = 0;
  for (const token of tokens) {
    const parsed = normalizeChordToken(token);
    if (parsed.kind === "empty" || parsed.kind === "spacer") {
      continue;
    }
    if (parsed.kind === "chord") {
      realChordCount += 1;
    } else {
      return false;
    }
  }
  return realChordCount > 0;
}

export function convertChordsOverLyricsToChordPro(rawText: string): string {
  const lines = stripGreekCapitalAccents(rawText)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");
  const output: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const nextLine = i + 1 < lines.length ? lines[i + 1] : undefined;

    if (isChordLine(line)) {
      // Extract real chords with their exact column positions, skipping rhythm spacers
      const chords: Array<{ col: number; chord: string }> = [];
      const re = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(line)) !== null) {
        const parsed = normalizeChordToken(match[0]);
        if (parsed.kind === "chord" && parsed.chord) {
          chords.push({ col: match.index, chord: parsed.chord });
        }
      }

      if (
        nextLine !== undefined &&
        nextLine.trim().length > 0 &&
        !isChordLine(nextLine)
      ) {
        // Merge chords into lyric line from right to left so indices remain accurate
        let merged = nextLine;
        const maxCol = chords.reduce((m, c) => Math.max(m, c.col), 0);
        if (maxCol > merged.length) {
          merged = merged.padEnd(maxCol, " ");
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
      output.push(chords.map((c) => `[${c.chord}]`).join(" "));
      i += 1;
      continue;
    }

    output.push(line);
    i += 1;
  }

  return output.join("\n");
}

type ChartFields = Pick<
  Song,
  | "title"
  | "artist"
  | "key"
  | "capo"
  | "tempo"
  | "timeSignature"
  | "durationSec"
>;
export function chartDuration(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function fields(song: ChartFields) {
  return {
    title: song.title,
    artist: song.artist,
    key: song.key,
    capo: song.capo ? String(song.capo) : "",
    tempo: song.tempo ? String(song.tempo) : "",
    time: song.timeSignature,
    duration: chartDuration(song.durationSec),
  };
}
type Header = keyof ReturnType<typeof fields>;
const HEADER_ORDER: Header[] = [
  "title",
  "artist",
  "key",
  "capo",
  "tempo",
  "time",
  "duration",
];
const known =
  /^\s*\{\s*(t|title|artist|key|capo|tempo|bpm|time|duration)\s*:[^}]*\}\s*$/i;

export function detectHeaderAliases(
  content: string,
): Partial<Record<Header, string>> {
  const aliases: Partial<Record<Header, string>> = {};
  for (const line of content.replace(/\r\n/g, "\n").split("\n")) {
    const alias = known.exec(line)?.[1]?.toLowerCase();
    if (!alias) continue;
    const field = (
      alias === "t" ? "title" : alias === "bpm" ? "tempo" : alias
    ) as Header;
    if (!aliases[field]) aliases[field] = alias;
  }
  return aliases;
}

export function rewriteHeaders(
  content: string,
  values: Partial<Record<Header, string>>,
  complete = false,
  preferredAliases?: Partial<Record<Header, string>>,
) {
  const seen = new Set<Header>();
  const keptHeaders: Array<{ index: number; field: Header }> = [];
  let firstRemovedHeaderIndex: number | null = null;
  const lines: string[] = [];

  for (const line of content.replace(/\r\n/g, "\n").split("\n")) {
    const alias = known.exec(line)?.[1]?.toLowerCase();
    if (!alias) {
      lines.push(line);
      continue;
    }
    const field = (
      alias === "t" ? "title" : alias === "bpm" ? "tempo" : alias
    ) as Header;
    const value = values[field];
    if (value === undefined) {
      seen.add(field);
      keptHeaders.push({ index: lines.length, field });
      lines.push(line);
      continue;
    }
    if (seen.has(field)) {
      continue;
    }
    seen.add(field);
    if (value) {
      keptHeaders.push({ index: lines.length, field });
      lines.push(`{${alias}: ${value}}`);
    } else if (firstRemovedHeaderIndex === null) {
      firstRemovedHeaderIndex = lines.length;
    }
  }

  const trimOrphanedLeadingBlanks = () => {
    if (keptHeaders.length === 0 && firstRemovedHeaderIndex === 0) {
      while (lines.length > 0 && lines[0].trim() === "") {
        lines.shift();
      }
    }
  };

  if (!complete) {
    trimOrphanedLeadingBlanks();
    return lines.join("\n");
  }

  const missingEntries = HEADER_ORDER.filter(
    (field) => Boolean(values[field]) && !seen.has(field),
  );

  if (missingEntries.length === 0) {
    trimOrphanedLeadingBlanks();
    return lines.join("\n");
  }

  if (keptHeaders.length > 0) {
    for (const field of missingEntries) {
      const rank = HEADER_ORDER.indexOf(field);
      const tag = preferredAliases?.[field] ?? field;
      let insertAt = keptHeaders[0].index;
      for (const h of keptHeaders) {
        if (HEADER_ORDER.indexOf(h.field) < rank) {
          insertAt = h.index + 1;
        }
      }
      lines.splice(insertAt, 0, `{${tag}: ${values[field]}}`);
      for (const h of keptHeaders) {
        if (h.index >= insertAt) h.index += 1;
      }
      keptHeaders.push({ index: insertAt, field });
      keptHeaders.sort((a, b) => a.index - b.index);
    }
    return lines.join("\n");
  }

  const extraLines = missingEntries.map((field) => {
    const tag = preferredAliases?.[field] ?? field;
    return `{${tag}: ${values[field]}}`;
  });
  while (lines.length > 0 && lines[0].trim() === "") {
    lines.shift();
  }
  if (lines.length === 0) {
    return extraLines.join("\n");
  }
  return `${extraLines.join("\n")}\n\n${lines.join("\n")}`;
}

export function headerConflicts(song: ChartFields & { content: string }) {
  const meta = parseChordPro(song.content).metadata;
  const conflicts: string[] = [];
  for (const [name, value] of Object.entries(fields(song))) {
    const raw = meta[name as keyof typeof meta];
    if (raw === undefined) continue;
    if (name === "artist" && !/^\s*\{\s*artist\s*:/im.test(song.content))
      continue;
    if (
      name === "duration"
        ? parseDuration(String(raw)) !== song.durationSec
        : String(raw) !== value && !(name === "capo" && raw === 0 && !value)
    )
      conflicts.push(name);
  }
  return conflicts;
}

export function syncChart(song: ChartFields & { content: string }) {
  return stripGreekCapitalAccents(rewriteHeaders(song.content, fields(song)));
}
export function exportSongToChordPro(
  song: ChartFields & { content: string },
): string {
  return stripGreekCapitalAccents(
    rewriteHeaders(song.content, fields(song), true),
  );
}

export function parseImportedChordProFile(filename: string, rawText: string) {
  const cleanText = stripGreekCapitalAccents(rawText);
  const hasInlineChords = /\[[A-Ga-g][^\]]*\]/.test(cleanText);
  const content = hasInlineChords
    ? cleanText
    : convertChordsOverLyricsToChordPro(cleanText);
  const parsed = parseChordPro(content);
  const baseName = stripGreekCapitalAccents(
    filename
      .replace(/\.(cho|chopro|pro|crd|txt)$/i, "")
      .replace(/[_-]+/g, " ")
      .trim(),
  );

  return {
    title: stripGreekCapitalAccents(
      parsed.metadata.title || baseName || "Untitled Song",
    ),
    artist: stripGreekCapitalAccents(
      parsed.metadata.artist || parsed.metadata.subtitle || "",
    ),
    key: parsed.metadata.key || "C",
    capo: parsed.metadata.capo ?? 0,
    tempo: parsed.metadata.tempo ?? null,
    timeSignature: parsed.metadata.time || "4/4",
    durationSec: parsed.metadata.duration
      ? parseDuration(parsed.metadata.duration) || 210
      : 210,
    tags: [] as string[],
    notes: "",
    defaultScrollSpeed: 1.0,
    content: content.trim(),
  };
}
