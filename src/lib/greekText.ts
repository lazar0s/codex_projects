/**
 * Greek-aware Unicode text helpers for tonos-insensitive search,
 * script detection, and diacritic stripping.
 */

const GREEK_SCRIPT_RE = /[\u0370-\u03ff\u1f00-\u1fff]/;

export function containsGreek(input: string): boolean {
  return GREEK_SCRIPT_RE.test(input);
}

/**
 * Strips combining diacritical marks (tonos, dialytika, polytonic accents)
 * while preserving base Greek and Latin letters.
 */
export function stripDiacritics(input: string): string {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Removes accents/tonos from Greek capital letters (Ά->Α, Έ->Ε, Ή->Η, Ί->Ι, Ό->Ο, Ύ->Υ, Ώ->Ω,
 * including polytonic capital diacritics) while preserving dialytika (Ϊ, Ϋ), lowercase Greek
 * accents, and all non-Greek scripts.
 */
export function stripGreekCapitalAccents(input: string): string {
  if (!input || !GREEK_SCRIPT_RE.test(input)) return input;
  return input
    .normalize("NFD")
    .replace(
      /([\u0391-\u03A9])([\u0300-\u0345]+)/g,
      (_match, base: string, marks: string) => {
        const keepDialytika = marks.includes("\u0308") ? "\u0308" : "";
        return base + keepDialytika;
      },
    )
    .normalize("NFC");
}

/**
 * Uppercases text following Greek typographic rules (all-caps Greek without tonos,
 * preserving dialytika Ϊ/Ϋ).
 */
export function toGreekUppercase(input: string): string {
  if (!input) return "";
  return stripGreekCapitalAccents(input.toLocaleUpperCase("el-GR"));
}

/**
 * Normalizes Greek & international strings for forgiving search:
 * - Lowercases and strips accents/tonos (Αθήνα -> αθηνα)
 * - Maps final sigma ς -> σ
 * - Normalizes apostrophes, quotes, and hyphens to spaces (Σ' αγαπώ -> σ αγαπω)
 * - Collapses consecutive whitespace
 */
export function normalizeForSearch(input: string): string {
  if (!input) return "";
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/['’ʼ`´"«»“”.,;:!?()[\]{}\-_/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
