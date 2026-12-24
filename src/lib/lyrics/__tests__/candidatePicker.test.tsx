// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BatchLyricsModal } from "../../../components/BatchLyricsModal";
import { LyricsFetcherModal } from "../../../components/LyricsFetcherModal";
import { DEFAULT_SETTINGS } from "../../../types/models";
import {
  dedupeLyricsCandidates,
  extractCandidateSnippet,
  formatCandidateOptionLabel,
} from "../candidates";
import { fetchSingleBatchItem, parseBatchSongLines } from "../batchFetcher";
import {
  searchGreekLyrics,
  resolveGreekProxyBaseUrl,
} from "../greekProxyProvider";
import { searchLrclib } from "../lrclibProvider";
import type { LyricsCandidate } from "../types";

vi.mock("../lrclibProvider", () => ({
  searchLrclib: vi.fn(),
}));

vi.mock("../greekProxyProvider", () => ({
  searchGreekLyrics: vi.fn(),
  fetchGreekLyricsDetail: vi.fn(),
  resolveGreekProxyBaseUrl: vi.fn(),
  isSupportedGreekSongUrl: () => false,
  buildExternalGreekSearchUrls: (q: string) => ({
    stixoiUrl: `https://www.stixoi.info/search?q=${encodeURIComponent(q)}`,
    greekLyricsUrl: `https://www.greeklyrics.gr/search?q=${encodeURIComponent(q)}`,
  }),
}));

const sampleCandidates: LyricsCandidate[] = [
  {
    id: "lrclib:101",
    source: "lrclib",
    title: "Losing My Religion",
    artist: "R.E.M.",
    album: "Out of Time",
    subtitle: "R.E.M. · Out of Time",
    durationSec: 268,
    plainLyrics: "Oh life is bigger\nIt is bigger than you\nAnd you are not me",
    syncedLyrics: "[00:12.00] Oh life is bigger",
  },
  {
    id: "lrclib:102",
    source: "lrclib",
    title: "Losing My Religion",
    artist: "R.E.M.",
    album: "Unplugged 1991",
    subtitle: "R.E.M. · Unplugged 1991",
    durationSec: 285,
    plainLyrics:
      "Live acoustic intro\nOh life is bigger (Live)\nIt is bigger than you",
  },
];

describe("lyrics candidate helpers & multi-candidate picking", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.mocked(resolveGreekProxyBaseUrl).mockResolvedValue(null);
    vi.mocked(searchGreekLyrics).mockResolvedValue({
      results: [],
      warnings: [],
      proxyAvailable: false,
    });
    vi.mocked(searchLrclib).mockResolvedValue(sampleCandidates);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("dedupes candidates and formats distinct labels and snippets", () => {
    expect(
      dedupeLyricsCandidates([...sampleCandidates, sampleCandidates[0]]),
    ).toHaveLength(2);

    const snippet = extractCandidateSnippet(
      "Στίχοι: Αλέκος Γκούβερης\nΜουσική: Βασίλης Τσιτσάνης\nΣυννεφιασμένη Κυριακή\nμοιάζεις με την καρδιά μου",
    );
    expect(snippet).toEqual({
      firstLine: "Συννεφιασμένη Κυριακή",
      lineCount: 2,
    });

    const label1 = formatCandidateOptionLabel(sampleCandidates[0], 0);
    const label2 = formatCandidateOptionLabel(sampleCandidates[1], 1);
    expect(label1).toContain(
      "#1 [LRCLIB] Losing My Religion — R.E.M. · Out of Time",
    );
    expect(label1).toContain("4:28 · LRC · 3 lines");
    expect(label2).toContain(
      "#2 [LRCLIB] Losing My Religion — R.E.M. · Unplugged 1991",
    );
    expect(label1).not.toBe(label2);
  });

  it("supports manual-pick mode in batchFetcher when multiple candidates exist", async () => {
    const parsed = parseBatchSongLines("Losing My Religion - R.E.M.")[0];

    const autoResult = await fetchSingleBatchItem(
      parsed,
      {
        strategy: "lrclib",
        defaultKey: "Am",
        existingLibraryTitlesNormalized: new Set(),
        multiCandidateMode: "auto-best",
      },
      () => {},
    );
    expect(autoResult.candidates).toHaveLength(2);
    expect(autoResult.selected).toBe(true);
    expect(autoResult.needsCandidateChoice).toBe(false);

    const manualResult = await fetchSingleBatchItem(
      parsed,
      {
        strategy: "lrclib",
        defaultKey: "Am",
        existingLibraryTitlesNormalized: new Set(),
        multiCandidateMode: "manual-pick",
      },
      () => {},
    );
    expect(manualResult.candidates).toHaveLength(2);
    expect(manualResult.selected).toBe(false);
    expect(manualResult.needsCandidateChoice).toBe(true);
    expect(manualResult.chordPro).toContain("Oh life is bigger");
  });

  it("lets users switch and pick between multiple candidates in single LyricsFetcherModal", async () => {
    const onApply = vi.fn();
    await act(async () => {
      root.render(
        <LyricsFetcherModal
          mode="editor"
          initialTitle="Losing My Religion"
          initialArtist="R.E.M."
          onApply={onApply}
          onClose={() => {}}
          notify={() => {}}
        />,
      );
    });

    const picker = container.querySelector(
      'select[aria-label="Pick lyrics candidate"]',
    ) as HTMLSelectElement | null;
    expect(picker).not.toBeNull();
    expect(picker!.options).toHaveLength(2);
    expect(container.textContent).toContain("Candidate 1 of 2");

    // Switch to manual-pick mode, which clears auto-selection and shows chooser cards
    const modeSelect = container.querySelector(
      'select[aria-label="When multiple candidates exist"]',
    ) as HTMLSelectElement;
    await act(async () => {
      modeSelect.value = "manual-pick";
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("2 lyrics candidates found.");

    // Pick candidate #2 via the candidate dropdown
    await act(async () => {
      picker!.value = "lrclib:102";
      picker!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("Candidate 2 of 2");
    expect(container.textContent).toContain("Live acoustic intro");
  });

  it("lets users require manual pick and switch candidates in BatchLyricsModal", async () => {
    await act(async () => {
      root.render(
        <BatchLyricsModal
          existingSongs={[]}
          settings={DEFAULT_SETTINGS}
          onClose={() => {}}
          navigate={() => {}}
          notify={() => {}}
        />,
      );
    });

    const modeSelect = container.querySelector(
      'select[aria-label="Multiple candidates behavior"]',
    ) as HTMLSelectElement;
    expect(modeSelect).not.toBeNull();
    await act(async () => {
      modeSelect.value = "manual-pick";
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value",
      )?.set;
      setter?.call(textarea, "Losing My Religion - R.E.M.");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const fetchBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Fetch 1 Song Lyrics"),
    )!;
    await act(async () => {
      fetchBtn.click();
    });

    expect(container.textContent).toContain("Pick 1 of 2 candidates");
    expect(container.textContent).toContain("1 to pick");

    // Pick candidate #2 in the row candidate selector
    const rowSelect = container.querySelector(
      'select[aria-label="Pick candidate for Losing My Religion"]',
    ) as HTMLSelectElement;
    expect(rowSelect).not.toBeNull();
    await act(async () => {
      rowSelect.value = "lrclib:102";
      rowSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(container.textContent).not.toContain("1 to pick");
    expect(container.textContent).toContain("Save 1 Song");
    expect(container.textContent).toContain("Live acoustic intro");
  });
});
