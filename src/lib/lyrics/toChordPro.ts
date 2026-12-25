import {
  convertChordsOverLyricsToChordPro,
  isChordLine,
} from "../chordpro/converter";
import { formatDuration } from "../chordpro/format";
import {
  containsGreek,
  normalizeForSearch,
  stripGreekCapitalAccents,
} from "../greekText";
import type { FormattedLyricsResult } from "./types";

const LRC_TIMESTAMP_PREFIX_RE = /^\s*(?:\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\])+\s*/;

/**
 * Strips numeric LRC timestamps (e.g. `[01:14.32]`) from the start of lines
 * without touching ChordPro chords (`[Am]`, `[G7]`) or section headers (`[Ρεφρέν]`).
 */
export function stripLrcTimestamps(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(LRC_TIMESTAMP_PREFIX_RE, ""))
    .join("\n");
}

interface ExtractedMeta {
  title?: string;
  artist?: string;
  creditsNote?: string;
  cleanedBody: string;
}

const META_PATTERNS: Array<{
  kind: "title" | "lyricist" | "composer" | "performer" | "skip";
  re: RegExp;
}> = [
  { kind: "title", re: /^(?:τίτλος|τιτλος|title)\s*:\s*(.+)$/i },
  {
    kind: "lyricist",
    re: /^(?:στίχοι|στιχοι|στιχουργός|στιχουργος|lyrics)\s*:\s*(.+)$/i,
  },
  {
    kind: "composer",
    re: /^(?:μουσική|μουσικη|συνθέτης|συνθετης|music)\s*:\s*(.+)$/i,
  },
  {
    kind: "performer",
    re: /^(?:πρώτη\s+εκτέλεση|πρωτη\s+εκτελεση|ερμηνεία|ερμηνεια|ερμηνευτής|ερμηνευτης|καλλιτέχνης|καλλιτεχνης|τραγούδι|τραγουδι|artist)\s*:\s*(.+)$/i,
  },
  {
    kind: "skip",
    re: /^(?:άλλοι\s+ερμηνευτές|αλλοι\s+ερμηνευτες|δίσκος|δισκος|άλμπουμ|αλμπουμ|έτος|ετος)\s*:\s*(.+)$/i,
  },
];

export function extractPastedLyricsMetadata(rawText: string): ExtractedMeta {
  const lines = stripLrcTimestamps(rawText).split("\n");
  let title: string | undefined;
  let performer: string | undefined;
  let composer: string | undefined;
  let lyricist: string | undefined;

  const bodyLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    let matchedMeta = false;

    for (const { kind, re } of META_PATTERNS) {
      const m = trimmed.match(re);
      if (m) {
        const val = m[1].trim();
        if (kind === "title" && !title) title = val;
        if (kind === "performer" && !performer) performer = val;
        if (kind === "composer" && !composer) composer = val;
        if (kind === "lyricist" && !lyricist) lyricist = val;
        matchedMeta = true;
        break;
      }
    }

    if (!matchedMeta) {
      bodyLines.push(line);
    }
  }

  const creditsParts: string[] = [];
  if (performer) creditsParts.push(`Ερμηνεία: ${performer}`);
  if (composer) creditsParts.push(`Μουσική: ${composer}`);
  if (lyricist) creditsParts.push(`Στίχοι: ${lyricist}`);

  return {
    title: title ? stripGreekCapitalAccents(title) : undefined,
    artist:
      performer || composer
        ? stripGreekCapitalAccents((performer || composer)!)
        : undefined,
    creditsNote:
      creditsParts.length > 0
        ? stripGreekCapitalAccents(creditsParts.join(" • "))
        : undefined,
    cleanedBody: stripGreekCapitalAccents(bodyLines.join("\n").trim()),
  };
}

interface ExplicitHeader {
  sectionType: "verse" | "chorus" | "bridge";
  label: string;
}

function parseExplicitSectionHeader(
  line: string,
  isGreek: boolean,
): ExplicitHeader | null {
  const trimmed = line.trim();
  // Match `[Chorus]`, `(Ρεφρέν)`, `Ρεφρέν:`, `Verse 1:`, `[Στροφή 2]`, etc.
  const unwrapped = trimmed
    .replace(/^[[(]\s*/, "")
    .replace(/\s*[\])]$/, "")
    .replace(/\s*:\s*$/, "")
    .trim();

  // Only treat as header if the original line had brackets/colon OR matches standalone section word
  const hadWrapper = /^[[(].*[\])]$/.test(trimmed) || /:\s*$/.test(trimmed);

  if (
    /^(?:ρεφρέν|ρεφρεν|ρεφραίν|ρεφραιν|επωδός|επωδος|chorus|refrain)(?:\s*\d*|\s*x\d+)?$/i.test(
      unwrapped,
    )
  ) {
    return {
      sectionType: "chorus",
      label: isGreek ? "Ρεφρέν" : "Chorus",
    };
  }

  if (/^(?:στροφή|στροφη|κουπλέ|κουπλε|verse)(?:\s*\d+)?$/i.test(unwrapped)) {
    return {
      sectionType: "verse",
      label: unwrapped,
    };
  }

  if (/^(?:γέφυρα|γεφυρα|bridge)(?:\s*\d+)?$/i.test(unwrapped)) {
    return {
      sectionType: "bridge",
      label: isGreek ? "Γέφυρα" : "Bridge",
    };
  }

  if (
    hadWrapper &&
    /^(?:εισαγωγή|εισαγωγη|intro|outro|φινάλε|φιναλε)$/i.test(unwrapped)
  ) {
    return {
      sectionType: "verse",
      label: unwrapped,
    };
  }

  return null;
}

export interface FormatLyricsOptions {
  rawText: string;
  title?: string;
  artist?: string;
  key?: string;
  durationSec?: number;
  creditsNote?: string;
  includeDirectives?: boolean;
}

export function formatLyricsToChordPro(
  options: FormatLyricsOptions,
): FormattedLyricsResult {
  const meta = extractPastedLyricsMetadata(options.rawText);
  const effectiveTitle = stripGreekCapitalAccents(
    (options.title || meta.title || "").trim(),
  );
  const effectiveArtist = stripGreekCapitalAccents(
    (options.artist || meta.artist || "").trim(),
  );
  const effectiveCredits = stripGreekCapitalAccents(
    (options.creditsNote || meta.creditsNote || "").trim(),
  );

  let body = meta.cleanedBody;

  // If the text already contains ChordPro section directives, preserve structure cleanly
  const alreadyHasDirectives =
    /\{\s*(?:soc|start_of_chorus|sov|start_of_verse|t|title)\b/i.test(body);

  // Convert chords-over-lyrics lines into inline [Chord] tokens if detected
  const hasInlineChords = /\[[A-Ga-g][#b]?[^\]]*\]/.test(body);
  if (!hasInlineChords && body.split("\n").some((l) => isChordLine(l))) {
    body = convertChordsOverLyricsToChordPro(body);
  }

  const isGreek = containsGreek(`${effectiveTitle} ${effectiveArtist} ${body}`);

  const headerLines: string[] = [];
  if (options.includeDirectives !== false && !alreadyHasDirectives) {
    if (effectiveTitle) headerLines.push(`{title: ${effectiveTitle}}`);
    if (effectiveArtist) headerLines.push(`{artist: ${effectiveArtist}}`);
    if (options.key) headerLines.push(`{key: ${options.key}}`);
    if (options.durationSec && options.durationSec > 0) {
      headerLines.push(`{duration: ${formatDuration(options.durationSec)}}`);
    }
  }

  if (effectiveCredits && !body.includes(effectiveCredits)) {
    headerLines.push(`{comment: ${effectiveCredits}}`);
  }

  if (alreadyHasDirectives) {
    const combined =
      headerLines.length > 0 ? `${headerLines.join("\n")}\n\n${body}` : body;
    return {
      chordPro: combined.trim(),
      detectedTitle: meta.title,
      detectedArtist: meta.artist,
      detectedCreditsNote: effectiveCredits || undefined,
    };
  }

  // Split body into stanzas separated by 1+ blank lines
  const rawStanzas = body
    .split(/\n\s*\n+/)
    .map((block) =>
      block
        .split("\n")
        .map((l) => l.trimEnd())
        .filter((l) => l.trim().length > 0),
    )
    .filter((lines) => lines.length > 0);

  // First pass: check explicit section headers and count normalized stanza frequencies
  const parsedStanzas = rawStanzas.map((lines) => {
    const explicit = parseExplicitSectionHeader(lines[0], isGreek);
    if (explicit && lines.length > 1) {
      const contentLines = lines.slice(1);
      return {
        explicit,
        lines: contentLines,
        fingerprint: normalizeForSearch(contentLines.join(" ")),
      };
    }
    return {
      explicit: null,
      lines,
      fingerprint: normalizeForSearch(lines.join(" ")),
    };
  });

  // Merge standalone header stanza (e.g. `[Ρεφρέν]` followed by blank line then lyrics)
  const mergedStanzas: typeof parsedStanzas = [];
  for (let i = 0; i < parsedStanzas.length; i++) {
    const curr = parsedStanzas[i];
    if (!curr.explicit && curr.lines.length === 1) {
      const headerOnly = parseExplicitSectionHeader(curr.lines[0], isGreek);
      if (
        headerOnly &&
        i + 1 < parsedStanzas.length &&
        !parsedStanzas[i + 1].explicit
      ) {
        const next = parsedStanzas[i + 1];
        mergedStanzas.push({
          explicit: headerOnly,
          lines: next.lines,
          fingerprint: next.fingerprint,
        });
        i += 1;
        continue;
      }
    }
    mergedStanzas.push(curr);
  }

  const freqMap = new Map<string, number>();
  for (const st of mergedStanzas) {
    if (!st.explicit && st.lines.length >= 2 && st.fingerprint.length >= 16) {
      freqMap.set(st.fingerprint, (freqMap.get(st.fingerprint) ?? 0) + 1);
    }
  }

  let verseNumber = 1;
  const formattedBlocks = mergedStanzas.map((st) => {
    const isRepeatedChorus =
      !st.explicit && (freqMap.get(st.fingerprint) ?? 0) >= 2;

    if (st.explicit?.sectionType === "chorus" || isRepeatedChorus) {
      const label = st.explicit?.label || (isGreek ? "Ρεφρέν" : "Chorus");
      return `{start_of_chorus: ${label}}\n${st.lines.join("\n")}\n{end_of_chorus}`;
    }

    if (st.explicit?.sectionType === "bridge") {
      return `{start_of_bridge: ${st.explicit.label}}\n${st.lines.join("\n")}\n{end_of_bridge}`;
    }

    const verseLabel =
      st.explicit?.label ||
      (isGreek ? `Στροφή ${verseNumber++}` : `Verse ${verseNumber++}`);
    return `{start_of_verse: ${verseLabel}}\n${st.lines.join("\n")}\n{end_of_verse}`;
  });

  const sectionsOut = formattedBlocks.join("\n\n");
  const chordPro =
    headerLines.length > 0
      ? `${headerLines.join("\n")}\n\n${sectionsOut}`.trim()
      : sectionsOut.trim();

  return {
    chordPro: stripGreekCapitalAccents(chordPro),
    detectedTitle: meta.title,
    detectedArtist: meta.artist,
    detectedCreditsNote: effectiveCredits || undefined,
  };
}
