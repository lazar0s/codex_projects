import type { AccidentalPreference } from "../../types/models";

export const CHROMATIC_SHARPS = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export const CHROMATIC_FLATS = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

export const ALL_KEYS = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
  "Am",
  "Bbm",
  "Bm",
  "Cm",
  "C#m",
  "Dm",
  "Ebm",
  "Em",
  "Fm",
  "F#m",
  "Gm",
  "G#m",
] as const;

const NOTE_TO_INDEX: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  "E#": 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const FLAT_KEYS = new Set([
  "F",
  "Bb",
  "Eb",
  "Ab",
  "Db",
  "Gb",
  "Cb",
  "Dm",
  "Gm",
  "Cm",
  "Fm",
  "Bbm",
  "Ebm",
  "Abm",
]);

const MAJOR_SCALE_NASHVILLE = [
  "1",
  "b2",
  "2",
  "b3",
  "3",
  "4",
  "#4",
  "5",
  "b6",
  "6",
  "b7",
  "7",
];

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

export function normalizeAccidentals(input: string): string {
  return input.replace(/♯/g, "#").replace(/♭/g, "b");
}

function formatNashvilleQuality(quality: string): string {
  if (!/^\d/.test(quality)) return quality;
  return quality.replace(/^\d+/, (digits) =>
    digits
      .split("")
      .map((d) => SUPERSCRIPT_DIGITS[d] ?? d)
      .join(""),
  );
}

export interface ParsedChord {
  root: string;
  quality: string;
  bass: string | null;
  raw: string;
}

export function normalizeMod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

export function noteToSemitone(note: string): number | null {
  const normalized = normalizeAccidentals(note).trim();
  if (!normalized) return null;
  const canonical = normalized[0].toUpperCase() + normalized.slice(1);
  return Object.prototype.hasOwnProperty.call(NOTE_TO_INDEX, canonical)
    ? NOTE_TO_INDEX[canonical]
    : null;
}

export function parseChord(symbol: string): ParsedChord | null {
  const raw = symbol.trim();
  if (!raw) return null;
  const normalized = normalizeAccidentals(raw);
  if (/^N\.?C\.?$/i.test(normalized) || normalized === "%") return null;

  const match = normalized.match(
    /^([A-Ga-g][#b]?)([^/]*?(?:\/\d+[^/]*)?)(?:\/([A-Ga-g][#b]?))?$/,
  );
  if (!match) return null;

  const root = match[1][0].toUpperCase() + (match[1][1] ?? "");
  if (noteToSemitone(root) === null) return null;

  const quality = match[2] ?? "";
  const bassRaw = match[3] ?? null;
  const bass = bassRaw ? bassRaw[0].toUpperCase() + (bassRaw[1] ?? "") : null;

  // Guard against arbitrary words like "Intro" or "Chorus" matching 'I' etc. (already restricted to A-G)
  // Reject lowercase-heavy English words that happen to start with A-G (e.g. "Bridge", "Chorus")
  if (
    quality &&
    !/^(?:m|min|maj|M|dim|aug|sus|add|no|alt|ø|°|\+|-|\d|\(|\)|#|b|\/|\s)*$/i.test(
      quality,
    )
  ) {
    return null;
  }
  if (
    /^[a-z]{4,}$/.test(quality) &&
    !/^(?:maj\d*|min\d*|dim\d*|aug\d*|sus[24]?|add\d*)$/.test(quality)
  ) {
    return null;
  }

  return { root, quality, bass, raw };
}

export function shouldUseFlatsForKey(key: string): boolean {
  const trimmed = normalizeAccidentals(key).trim();
  if (!trimmed) return false;
  const m = trimmed.match(/^([A-Ga-g][#b]?)(m|min)?/);
  if (!m) return false;
  const canonical = m[1][0].toUpperCase() + (m[1][1] ?? "") + (m[2] ? "m" : "");
  return FLAT_KEYS.has(canonical);
}

export function resolvePreferFlats(
  targetKey: string,
  accidentalPreference: AccidentalPreference = "auto",
): boolean {
  if (accidentalPreference === "flats") return true;
  if (accidentalPreference === "sharps") return false;
  return shouldUseFlatsForKey(targetKey);
}

export function transposeNote(
  note: string,
  semitones: number,
  preferFlats = false,
): string {
  const index = noteToSemitone(note);
  if (index === null) return note;
  const next = normalizeMod12(index + semitones);
  return preferFlats ? CHROMATIC_FLATS[next] : CHROMATIC_SHARPS[next];
}

export function transposeKey(
  key: string,
  semitones: number,
  accidentalPreference: AccidentalPreference = "auto",
): string {
  const trimmed = normalizeAccidentals(key).trim();
  if (!trimmed) return "";
  const m = trimmed.match(/^([A-Ga-g][#b]?)(m|min)?$/i);
  if (!m) return trimmed;
  const root = m[1][0].toUpperCase() + (m[1][1] ?? "");
  const isMinor = Boolean(m[2]);
  const suffix = isMinor ? "m" : "";

  const rootIdx = noteToSemitone(root);
  if (rootIdx === null) return trimmed;
  const nextIdx = normalizeMod12(rootIdx + semitones);

  if (accidentalPreference === "sharps") {
    return `${CHROMATIC_SHARPS[nextIdx]}${suffix}`;
  }
  if (accidentalPreference === "flats") {
    return `${CHROMATIC_FLATS[nextIdx]}${suffix}`;
  }

  // Auto: pick standard key signature spelling
  const flatCandidate = `${CHROMATIC_FLATS[nextIdx]}${suffix}`;
  const sharpCandidate = `${CHROMATIC_SHARPS[nextIdx]}${suffix}`;
  if (FLAT_KEYS.has(flatCandidate)) return flatCandidate;
  if (
    sharpCandidate === "F#" ||
    sharpCandidate === "C#m" ||
    sharpCandidate === "F#m" ||
    sharpCandidate === "G#m"
  ) {
    return sharpCandidate;
  }
  return FLAT_KEYS.has(flatCandidate) ? flatCandidate : sharpCandidate;
}

export function transposeChord(
  symbol: string,
  semitones: number,
  options?: {
    preferFlats?: boolean;
    targetKey?: string;
    accidentalPreference?: AccidentalPreference;
  },
): string {
  const parsed = parseChord(symbol);
  if (!parsed) return symbol;

  const preferFlats =
    options?.preferFlats ??
    resolvePreferFlats(
      options?.targetKey ?? "",
      options?.accidentalPreference ?? "auto",
    );

  const newRoot = transposeNote(parsed.root, semitones, preferFlats);
  const newBass = parsed.bass
    ? `/${transposeNote(parsed.bass, semitones, preferFlats)}`
    : "";
  return `${newRoot}${parsed.quality}${newBass}`;
}

export interface CapoState {
  originalKey: string;
  soundingKey: string;
  playedKey: string;
  chordShiftSteps: number; // applied to written chords
  capo: number;
  transposeSteps: number;
}

/**
 * Given a song's written key, a desired transpose offset (sounding pitch change),
 * and a capo fret position, compute both the sounding key (for bass/keys/horns)
 * and the played chord shape key (for guitarists using a capo).
 */
export function computeCapoState(
  originalKey: string,
  transposeSteps: number,
  capo: number,
  accidentalPreference: AccidentalPreference = "auto",
): CapoState {
  const safeCapo = Math.max(0, Math.min(11, Math.round(capo || 0)));
  const soundingKey = originalKey
    ? transposeKey(originalKey, transposeSteps, accidentalPreference)
    : "";
  const chordShiftSteps = transposeSteps - safeCapo;
  const playedKey = originalKey
    ? transposeKey(originalKey, chordShiftSteps, accidentalPreference)
    : "";

  return {
    originalKey,
    soundingKey,
    playedKey,
    chordShiftSteps,
    capo: safeCapo,
    transposeSteps,
  };
}

/**
 * Converts a chord symbol into Nashville Number notation relative to referenceKey.
 * Handles major and minor keys (maps minor key to its relative major for standard numbering,
 * e.g., in Am: Am -> 6m, C -> 1, F -> 4, G -> 5, E7 -> 3⁷) and superscripts leading numeric
 * extensions so degree numbers never collide with chord qualities.
 */
export function toNashvilleNumber(
  symbol: string,
  referenceKey: string,
): string {
  const parsed = parseChord(symbol);
  if (!parsed) return symbol;

  const keyTrimmed = normalizeAccidentals(referenceKey).trim();
  const keyMatch = keyTrimmed.match(/^([A-Ga-g][#b]?)(m|min)?$/i);
  if (!keyMatch) return symbol;

  const keyRootIdx = noteToSemitone(keyMatch[1]);
  if (keyRootIdx === null) return symbol;
  const isMinorKey = Boolean(keyMatch[2]);
  const tonicIdx = isMinorKey ? normalizeMod12(keyRootIdx + 3) : keyRootIdx;

  const chordRootIdx = noteToSemitone(parsed.root);
  if (chordRootIdx === null) return symbol;
  const degree = MAJOR_SCALE_NASHVILLE[normalizeMod12(chordRootIdx - tonicIdx)];

  let bassPart = "";
  if (parsed.bass) {
    const bassIdx = noteToSemitone(parsed.bass);
    if (bassIdx !== null) {
      bassPart = `/${MAJOR_SCALE_NASHVILLE[normalizeMod12(bassIdx - tonicIdx)]}`;
    }
  }

  return `${degree}${formatNashvilleQuality(parsed.quality)}${bassPart}`;
}
