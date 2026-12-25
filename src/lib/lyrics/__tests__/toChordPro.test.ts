import { describe, expect, it } from "vitest";
import {
  extractPastedLyricsMetadata,
  formatLyricsToChordPro,
  stripLrcTimestamps,
} from "../toChordPro";

describe("Greek & international lyrics to ChordPro formatter", () => {
  it("extracts stixoi.info style Greek credits and auto-detects repeated Ρεφρέν", () => {
    const pasted = `Στίχοι: Αλέκος Γκούβερης
Μουσική: Βασίλης Τσιτσάνης
Πρώτη εκτέλεση: Σωτηρία Μπέλλου
Άλλοι ερμηνευτές: Στέλιος Καζαντζίδης, Γιώργος Νταλάρας

Συννεφιασμένη Κυριακή,
μοιάζεις με την καρδιά μου

Είσαι μια μέρα σαν κι αυτή
που έχασα τη χαρά μου

Όταν σε βλέπω βροχερή,
στιγμή δεν ησυχάζω

Είσαι μια μέρα σαν κι αυτή
που έχασα τη χαρά μου`;

    const meta = extractPastedLyricsMetadata(pasted);
    expect(meta.artist).toBe("Σωτηρία Μπέλλου");
    expect(meta.creditsNote).toContain("Μουσική: Βασίλης Τσιτσάνης");
    expect(meta.creditsNote).toContain("Στίχοι: Αλέκος Γκούβερης");
    expect(meta.cleanedBody).not.toContain("Άλλοι ερμηνευτές");

    const formatted = formatLyricsToChordPro({
      rawText: pasted,
      title: "Συννεφιασμένη Κυριακή",
      key: "Dm",
      includeDirectives: true,
    });

    expect(formatted.chordPro).toContain("{title: Συννεφιασμένη Κυριακή}");
    expect(formatted.chordPro).toContain("{artist: Σωτηρία Μπέλλου}");
    expect(formatted.chordPro).toContain("{start_of_verse: Στροφή 1}");
    expect(formatted.chordPro).toContain("{start_of_chorus: Ρεφρέν}");
    expect(formatted.chordPro).toContain("Οταν σε βλέπω βροχερή,");
    expect(formatted.chordPro).not.toContain("Όταν");
  });

  it("strips LRC timestamps without stripping ChordPro chords or section headers", () => {
    const lrc = `[00:12.40]Συννεφιασμένη Κυριακή
[00:18.05][Am]μοιάζεις με την [Dm]καρδιά μου
[Ρεφρέν]
[00:25.00]Χριστέ και Παναγιά μου`;

    const stripped = stripLrcTimestamps(lrc);
    expect(stripped).not.toContain("[00:12.40]");
    expect(stripped).toContain("[Am]μοιάζεις με την [Dm]καρδιά μου");
    expect(stripped).toContain("[Ρεφρέν]");
  });

  it("converts chords-over-lyrics automatically when formatting pasted Greek charts", () => {
    const rawChart = `Am                 Dm
Συννεφιασμένη Κυριακή
E7                 Am
μοιάζεις με την καρδιά μου`;

    const res = formatLyricsToChordPro({
      rawText: rawChart,
      includeDirectives: false,
    });
    expect(res.chordPro).toContain("[Am]Συννεφιασμένη Κυρια[Dm]κή");
    expect(res.chordPro).toContain("[E7]μοιάζεις με την καρ[Am]διά μου");
  });
});
