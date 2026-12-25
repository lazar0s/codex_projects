// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../../db/database";
import { createSeedData } from "../../../db/seed";
import {
  DEFAULT_SETTINGS,
  type Setlist,
  type SetlistSongItem,
} from "../../../types/models";
import { SetlistDetailView } from "../SetlistDetailView";

describe("SetlistDetailView external sync & serialized writes (Bug 3)", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await Promise.all(db.tables.map((t) => t.clear()));
    const seed = createSeedData();
    await db.bands.put(seed.band);
    await db.songs.bulkPut(seed.songs);
    await db.setlists.bulkPut(seed.setlists);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("refreshes displayed name and rows when the setlist updates externally (import/restore)", async () => {
    const { songs, band, setlists } = createSeedData();
    const initial = setlists[0];

    act(() => {
      root.render(
        <SetlistDetailView
          setlist={initial}
          songs={songs}
          bands={[band]}
          settings={DEFAULT_SETTINGS}
          navigate={() => {}}
          notify={() => {}}
        />,
      );
    });

    expect(host.querySelector("h1")?.textContent).toBe(initial.name);

    // Simulate an external backup restore or merge updating the same setlist ID
    const restored: Setlist = {
      ...initial,
      name: "Restored Encore Setlist",
      venue: "Harbor Stage",
      items: initial.items.slice(0, 2),
      version: 1,
      updatedAt: "2025-01-01T00:00:00.000Z",
    };

    act(() => {
      root.render(
        <SetlistDetailView
          setlist={restored}
          songs={songs}
          bands={[band]}
          settings={DEFAULT_SETTINGS}
          navigate={() => {}}
          notify={() => {}}
        />,
      );
    });

    expect(host.querySelector("h1")?.textContent).toBe(
      "Restored Encore Setlist",
    );
    expect(host.textContent).toContain("1 song");
  });

  it("serializes rapid consecutive transpose clicks without losing increments or flickering on intermediate echoes", async () => {
    const { songs, band, setlists } = createSeedData();
    const initial = setlists[0];
    const realPut = db.setlists.put.bind(db.setlists);

    const callOrder: number[] = [];

    vi.spyOn(db.setlists, "put").mockImplementation((async (
      record: Setlist,
    ) => {
      const firstSong = record.items.find(
        (i): i is SetlistSongItem => i.type === "song",
      );
      callOrder.push(firstSong?.transposeOverride ?? 0);
      return realPut(record);
    }) as typeof db.setlists.put);

    const renderWith = (sl: Setlist) => {
      root.render(
        <SetlistDetailView
          setlist={sl}
          songs={songs}
          bands={[band]}
          settings={DEFAULT_SETTINGS}
          navigate={() => {}}
          notify={() => {}}
        />,
      );
    };

    act(() => renderWith(initial));

    // Open per-setlist overrides on the first song row
    const overrideToggle = host.querySelector(
      '[title="Per-setlist key, capo & stage note overrides"]',
    ) as HTMLButtonElement;
    act(() => overrideToggle.click());

    const raiseBtn = host.querySelector(
      'button[aria-label="Raise setlist song key"]',
    ) as HTMLButtonElement;
    expect(raiseBtn).not.toBeNull();

    // Click + three times rapidly in one synchronous burst before React re-renders or DB writes finish!
    await act(async () => {
      raiseBtn.click();
      raiseBtn.click();
      raiseBtn.click();
    });

    expect(host.textContent).toContain("+3 st");

    await vi.waitFor(async () => {
      expect(callOrder).toEqual([1, 2, 3]);
      const finalSaved = (await db.setlists.get(initial.id))!;
      const finalFirstSong = finalSaved.items.find(
        (i): i is SetlistSongItem => i.type === "song",
      );
      expect(finalFirstSong?.transposeOverride).toBe(3);
    });
  });
});
