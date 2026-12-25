import type { AccidentalPreference } from "../../types/models";
import {
  resolvePreferFlats,
  transposeChord,
  transposeKey,
} from "./musicTheory";

export interface ChordSegment {
  chord: string | null;
  lyric: string;
}

export type SectionType = "default" | "verse" | "chorus" | "bridge" | "tab";

export interface ParsedLine {
  kind: "lyric" | "comment" | "tab" | "drop" | "empty";
  segments: ChordSegment[];
  text?: string;
}

export interface ParsedSection {
  id: string;
  type: SectionType;
  label: string;
  lines: ParsedLine[];
}

export interface ChordProMetadata {
  title?: string;
  subtitle?: string;
  artist?: string;
  key?: string;
  capo?: number;
  tempo?: number;
  time?: string;
  duration?: string;
}

export interface ParsedChordPro {
  metadata: ChordProMetadata;
  sections: ParsedSection[];
}

const DIRECTIVE_RE = /^\{\s*([a-zA-Z_]+)(?:\s*:\s*([^}]*))?\s*\}$/;
const CHORD_TOKEN_RE = /\[([^\]]+)\]/g;

export function parseLyricLine(line: string): ChordSegment[] {
  const segments: ChordSegment[] = [];
  let lastIndex = 0;
  let pendingChord: string | null = null;
  let match: RegExpExecArray | null;

  CHORD_TOKEN_RE.lastIndex = 0;
  while ((match = CHORD_TOKEN_RE.exec(line)) !== null) {
    const before = line.slice(lastIndex, match.index);
    if (before.length > 0 || pendingChord !== null) {
      segments.push({ chord: pendingChord, lyric: before });
    }
    pendingChord = match[1].trim();
    lastIndex = CHORD_TOKEN_RE.lastIndex;
  }

  const remainder = line.slice(lastIndex);
  if (remainder.length > 0 || pendingChord !== null) {
    segments.push({ chord: pendingChord, lyric: remainder });
  }

  return segments;
}

export function parseChordPro(source: string): ParsedChordPro {
  const metadata: ChordProMetadata = {};
  const sections: ParsedSection[] = [];

  let currentSection: ParsedSection = {
    id: "sec-0",
    type: "default",
    label: "",
    lines: [],
  };
  let sectionCounter = 1;
  let inTabBlock = false;

  const pushCurrentSection = () => {
    // Trim leading/trailing empty lines inside default section
    const hasContent = currentSection.lines.some((l) => l.kind !== "empty");
    if (hasContent || currentSection.label) {
      while (
        currentSection.lines.length > 0 &&
        currentSection.lines[0].kind === "empty"
      ) {
        currentSection.lines.shift();
      }
      while (
        currentSection.lines.length > 0 &&
        currentSection.lines[currentSection.lines.length - 1].kind === "empty"
      ) {
        currentSection.lines.pop();
      }
      sections.push(currentSection);
    }
  };

  const startNewSection = (type: SectionType, label: string) => {
    pushCurrentSection();
    currentSection = {
      id: `sec-${sectionCounter++}`,
      type,
      label,
      lines: [],
    };
  };

  const lines = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const dirMatch = trimmed.match(DIRECTIVE_RE);

    if (dirMatch) {
      const name = dirMatch[1].toLowerCase();
      const value = (dirMatch[2] ?? "").trim();

      switch (name) {
        case "t":
        case "title":
          metadata.title = value;
          continue;
        case "st":
        case "subtitle":
          metadata.subtitle = value;
          continue;
        case "composer":
          metadata.artist ??= value;
          continue;
        case "artist":
          metadata.artist = value;
          continue;
        case "key":
          metadata.key = value;
          continue;
        case "capo": {
          const parsedCapo = parseInt(value, 10);
          if (!Number.isNaN(parsedCapo)) metadata.capo = parsedCapo;
          continue;
        }
        case "tempo":
        case "bpm": {
          const parsedTempo = parseInt(value, 10);
          if (!Number.isNaN(parsedTempo)) metadata.tempo = parsedTempo;
          continue;
        }
        case "time":
          metadata.time = value;
          continue;
        case "duration":
          metadata.duration = value;
          continue;
        case "c":
        case "comment":
        case "comment_italic":
        case "ci":
        case "cb":
        case "comment_box":
          currentSection.lines.push({
            kind: "comment",
            segments: [],
            text: value,
          });
          continue;
        case "drop":
        case "drop_to_here":
        case "scroll_stop":
        case "stop":
          currentSection.lines.push({
            kind: "drop",
            segments: [],
            text: value,
          });
          continue;
        case "soc":
        case "start_of_chorus":
          startNewSection("chorus", value || "Chorus");
          continue;
        case "eoc":
        case "end_of_chorus":
          startNewSection("default", "");
          continue;
        case "sov":
        case "start_of_verse":
          startNewSection("verse", value || "Verse");
          continue;
        case "eov":
        case "end_of_verse":
          startNewSection("default", "");
          continue;
        case "sob":
        case "start_of_bridge":
          startNewSection("bridge", value || "Bridge");
          continue;
        case "eob":
        case "end_of_bridge":
          startNewSection("default", "");
          continue;
        case "sot":
        case "start_of_tab":
          inTabBlock = true;
          startNewSection("tab", value || "Tab");
          continue;
        case "eot":
        case "end_of_tab":
          inTabBlock = false;
          startNewSection("default", "");
          continue;
        default:
          // Ignore unknown directives cleanly
          continue;
      }
    }

    if (inTabBlock) {
      currentSection.lines.push({ kind: "tab", segments: [], text: rawLine });
      continue;
    }

    if (trimmed.length === 0) {
      if (currentSection.lines.length > 0) {
        const last = currentSection.lines[currentSection.lines.length - 1];
        if (last.kind !== "empty") {
          currentSection.lines.push({ kind: "empty", segments: [] });
        }
      }
      continue;
    }

    currentSection.lines.push({
      kind: "lyric",
      segments: parseLyricLine(rawLine),
    });
  }

  pushCurrentSection();
  return { metadata, sections };
}

const COMMENT_DIRECTIVES = new Set([
  "c",
  "comment",
  "ci",
  "comment_italic",
  "cb",
  "comment_box",
]);

export function transposeChordProText(
  source: string,
  semitones: number,
  accidentalPreference: AccidentalPreference = "auto",
  fallbackOriginalKey = "",
): string {
  if (semitones === 0) return source;

  const parsed = parseChordPro(source);
  const originalKey = parsed.metadata.key || fallbackOriginalKey;
  const targetKey = originalKey
    ? transposeKey(originalKey, semitones, accidentalPreference)
    : "";
  const preferFlats = resolvePreferFlats(targetKey, accidentalPreference);

  let inTabBlock = false;

  return source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      const dirMatch = trimmed.match(DIRECTIVE_RE);

      if (dirMatch) {
        const name = dirMatch[1].toLowerCase();
        const rawValue = (dirMatch[2] ?? "").trim();

        if (name === "sot" || name === "start_of_tab") {
          inTabBlock = true;
          return line;
        }
        if (name === "eot" || name === "end_of_tab") {
          inTabBlock = false;
          return line;
        }
        if (name === "key") {
          const baseKey = rawValue || originalKey;
          if (!baseKey) return line;
          const newKey = transposeKey(baseKey, semitones, accidentalPreference);
          return `{key: ${newKey}}`;
        }
        if (COMMENT_DIRECTIVES.has(name)) {
          return line.replace(/\[([^\]]+)\]/g, (_full, chordText: string) => {
            const transposed = transposeChord(chordText, semitones, {
              preferFlats,
              targetKey,
            });
            return `[${transposed}]`;
          });
        }
        // Leave all other directives ({title: ...}, {start_of_verse: ...}, {drop: ...}, etc.) untouched
        return line;
      }

      if (inTabBlock) {
        return line;
      }

      return line.replace(/\[([^\]]+)\]/g, (_full, chordText: string) => {
        const transposed = transposeChord(chordText, semitones, {
          preferFlats,
          targetKey,
        });
        return `[${transposed}]`;
      });
    })
    .join("\n");
}

export function searchableLyrics(content: string) {
  return parseChordPro(content)
    .sections.flatMap((section) => section.lines)
    .filter((line) => line.kind === "lyric")
    .map((line) => line.segments.map((segment) => segment.lyric).join(""))
    .join(" ");
}
