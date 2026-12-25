import { describe, expect, it } from "vitest";
import {
  computeCapoState,
  parseChord,
  shouldUseFlatsForKey,
  toNashvilleNumber,
  transposeChord,
  transposeKey,
} from "../musicTheory";

describe("musicTheory", () => {
  it("parses standard, extended, and slash chords", () => {
    expect(parseChord("G")).toEqual({
      root: "G",
      quality: "",
      bass: null,
      raw: "G",
    });
    expect(parseChord("F#m7b5")).toEqual({
      root: "F#",
      quality: "m7b5",
      bass: null,
      raw: "F#m7b5",
    });
    expect(parseChord("D/F#")).toEqual({
      root: "D",
      quality: "",
      bass: "F#",
      raw: "D/F#",
    });
    expect(parseChord("Bbadd9")).toEqual({
      root: "Bb",
      quality: "add9",
      bass: null,
      raw: "Bbadd9",
    });
    expect(parseChord("F♯m7♭5/C♯")).toEqual({
      root: "F#",
      quality: "m7b5",
      bass: "C#",
      raw: "F♯m7♭5/C♯",
    });
    expect(parseChord("C6/9")).toEqual({
      root: "C",
      quality: "6/9",
      bass: null,
      raw: "C6/9",
    });
    expect(parseChord("N.C.")).toBeNull();
    expect(parseChord("Chorus")).toBeNull();
  });

  it("detects flat keys accurately", () => {
    expect(shouldUseFlatsForKey("F")).toBe(true);
    expect(shouldUseFlatsForKey("Bb")).toBe(true);
    expect(shouldUseFlatsForKey("Dm")).toBe(true);
    expect(shouldUseFlatsForKey("G")).toBe(false);
    expect(shouldUseFlatsForKey("A")).toBe(false);
  });

  it("transposes chords and preserves slash bass & quality", () => {
    expect(transposeChord("G", 2)).toBe("A");
    expect(transposeChord("D/F#", 2, { preferFlats: false })).toBe("E/G#");
    expect(transposeChord("C", -2, { preferFlats: true })).toBe("Bb");
    expect(transposeChord("Am7", 3, { preferFlats: true })).toBe("Cm7");
    expect(transposeChord("E7", 1, { targetKey: "F" })).toBe("F7");
    expect(transposeChord("B♭maj7", 2)).toBe("Cmaj7");
    expect(transposeChord("F♯m", 1, { preferFlats: false })).toBe("Gm");
    expect(transposeKey("B♭", 2, "auto")).toBe("C");
    expect(shouldUseFlatsForKey("B♭")).toBe(true);
    expect(transposeChord("N.C.", 4)).toBe("N.C.");
  });

  it("transposes keys with smart enharmonics", () => {
    expect(transposeKey("G", -2, "auto")).toBe("F");
    expect(transposeKey("G", 3, "auto")).toBe("Bb");
    expect(transposeKey("G", 3, "sharps")).toBe("A#");
    expect(transposeKey("Am", 2, "auto")).toBe("Bm");
    expect(transposeKey("Em", 1, "auto")).toBe("Fm");
  });

  it("computes sounding and played keys for capo & transpose", () => {
    // Original key G, transpose +2 (sounding A), capo 2 -> guitar plays G shapes
    expect(computeCapoState("G", 2, 2, "auto")).toEqual({
      originalKey: "G",
      soundingKey: "A",
      playedKey: "G",
      chordShiftSteps: 0,
      capo: 2,
      transposeSteps: 2,
    });

    // Original key Am, transpose 0 (sounding Am), capo 2 -> guitar plays Gm shapes
    expect(computeCapoState("Am", 0, 2, "auto")).toEqual({
      originalKey: "Am",
      soundingKey: "Am",
      playedKey: "Gm",
      chordShiftSteps: -2,
      capo: 2,
      transposeSteps: 0,
    });
  });

  it("converts chords to Nashville numbers in major and minor keys", () => {
    expect(toNashvilleNumber("G", "G")).toBe("1");
    expect(toNashvilleNumber("C", "G")).toBe("4");
    expect(toNashvilleNumber("D", "G")).toBe("5");
    expect(toNashvilleNumber("Em", "G")).toBe("6m");
    expect(toNashvilleNumber("D/F#", "G")).toBe("5/7");

    // Relative major mapping for Am & superscripted numeric extensions (Bug 7)
    expect(toNashvilleNumber("Am", "Am")).toBe("6m");
    expect(toNashvilleNumber("C", "Am")).toBe("1");
    expect(toNashvilleNumber("F", "Am")).toBe("4");
    expect(toNashvilleNumber("E7", "Am")).toBe("3⁷");
    expect(toNashvilleNumber("G7", "C")).toBe("5⁷");
    expect(toNashvilleNumber("G13", "C")).toBe("5¹³");
    expect(toNashvilleNumber("C6/9", "C")).toBe("1⁶/9");
    expect(toNashvilleNumber("F7/A", "B♭")).toBe("5⁷/7");
    expect(toNashvilleNumber("Am7", "C")).toBe("6m7");
  });
});
