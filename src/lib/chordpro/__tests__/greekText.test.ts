import { describe, expect, it } from "vitest";
import { slugifyFilename } from "../format";
import {
  containsGreek,
  normalizeForSearch,
  stripGreekCapitalAccents,
  toGreekUppercase,
} from "../../greekText";

describe("Greek text normalization & filenames", () => {
  it("matches Greek queries regardless of tonos, capitalization, apostrophes, or final sigma", () => {
    expect(normalizeForSearch("Αθήνα")).toBe(normalizeForSearch("αθηνα"));
    expect(normalizeForSearch("Σ' αγαπώ!")).toBe(normalizeForSearch("σ αγαπω"));
    expect(normalizeForSearch("Συννεφιασμένη Κυριακή")).toBe(
      normalizeForSearch("συννεφιασμενη κυριακη"),
    );
    expect(normalizeForSearch("Τσιτσάνης Βασίλης")).toContain(
      normalizeForSearch("τσιτσανης"),
    );
  });

  it("detects Greek Unicode characters accurately", () => {
    expect(containsGreek("Συννεφιασμένη Κυριακή")).toBe(true);
    expect(containsGreek("Amazing Grace")).toBe(false);
  });

  it("preserves Greek Unicode letters in exported filenames", () => {
    expect(slugifyFilename("Συννεφιασμένη Κυριακή!")).toBe(
      "συννεφιασμένη-κυριακή",
    );
    expect(slugifyFilename("Whiskey in the Jar")).toBe("whiskey-in-the-jar");
    expect(slugifyFilename("   ")).toBe("setlist-export");
  });

  it("removes accents from Greek capital letters while preserving lowercase accents, dialytika, and Latin scripts", () => {
    expect(stripGreekCapitalAccents("Ά Έ Ή Ί Ό Ύ Ώ")).toBe("Α Ε Η Ι Ο Υ Ω");
    expect(stripGreekCapitalAccents("Άνοιξη κι Όμορφη πόλη, Έλα ξανά!")).toBe(
      "Ανοιξη κι Ομορφη πόλη, Ελα ξανά!",
    );
    // Preserves dialytika on capitals (Ϊ, Ϋ) while removing tonos
    expect(stripGreekCapitalAccents("ΜΆΪΟΣ · ΑΫΠΝΙΑ")).toBe("ΜΑΪΟΣ · ΑΫΠΝΙΑ");
    // Preserves non-Greek accented capitals
    expect(stripGreekCapitalAccents("Café Ballad — Ångström & Édith")).toBe(
      "Café Ballad — Ångström & Édith",
    );
    // Greek uppercase removes tonos across all-caps labels (e.g. Ρεφρέν -> ΡΕΦΡΕΝ, Μαΐου -> ΜΑΪΟΥ)
    expect(toGreekUppercase("Ρεφρέν")).toBe("ΡΕΦΡΕΝ");
    expect(toGreekUppercase("Στροφή 1")).toBe("ΣΤΡΟΦΗ 1");
    expect(toGreekUppercase("Μαΐου")).toBe("ΜΑΪΟΥ");
  });
});
