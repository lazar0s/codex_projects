// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSeedData } from "../../../db/seed";
import { useHashRoute, type Route } from "../../../hooks/useHashRoute";
import { headerConflicts } from "../../../lib/chordpro/converter";
import { DEFAULT_SETTINGS } from "../../../types/models";
import { SongEditorView } from "../SongEditorView";

function setInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("SongEditorView metadata header preservation (Bug 1)", () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it("restores ChordPro headers cleanly after clearing and retyping form fields", () => {
    const song = createSeedData().songs[0];

    act(() => {
      root.render(
        <SongEditorView
          song={song}
          bands={[]}
          settings={DEFAULT_SETTINGS}
          navigate={() => {}}
          notify={() => {}}
        />,
      );
    });

    const titleInput = host.querySelector(
      'input[placeholder="Song title"]',
    ) as HTMLInputElement;
    const artistInput = host.querySelector(
      'input[placeholder="Artist / Composer"]',
    ) as HTMLInputElement;
    const bpmInput = host.querySelector(
      'input[placeholder="120"]',
    ) as HTMLInputElement;
    const durationInput = host.querySelector(
      'input[placeholder="3:30"]',
    ) as HTMLInputElement;
    const capoInput = host.querySelector(
      'input[type="number"][max="11"]',
    ) as HTMLInputElement;
    const rawTextarea = host.querySelector("textarea") as HTMLTextAreaElement;

    // Clear title & artist completely, then type new values
    act(() => setInputValue(titleInput, ""));
    expect(rawTextarea.value).not.toContain("{title:");
    act(() => setInputValue(titleInput, "Restored Title"));
    expect(rawTextarea.value).toContain("{title: Restored Title}");

    act(() => setInputValue(artistInput, ""));
    expect(rawTextarea.value).not.toContain("{artist:");
    act(() => setInputValue(artistInput, "New Composer"));
    expect(rawTextarea.value).toContain("{artist: New Composer}");

    // Capo 2 -> 0 (removes header, no {capo: 0}) -> 3 (re-inserts {capo: 3})
    act(() => setInputValue(capoInput, "2"));
    expect(rawTextarea.value).toContain("{capo: 2}");
    act(() => setInputValue(capoInput, "0"));
    expect(rawTextarea.value).not.toContain("{capo:");
    act(() => setInputValue(capoInput, "3"));
    expect(rawTextarea.value).toContain("{capo: 3}");

    // BPM clear -> retype
    act(() => setInputValue(bpmInput, ""));
    expect(rawTextarea.value).not.toContain("{tempo:");
    act(() => setInputValue(bpmInput, "108"));
    expect(rawTextarea.value).toContain("{tempo: 108}");

    // Duration clear -> intermediate partial typing ("4:") -> complete ("4:12")
    act(() => setInputValue(durationInput, ""));
    expect(rawTextarea.value).not.toContain("{duration:");
    act(() => setInputValue(durationInput, "4:"));
    expect(rawTextarea.value).not.toContain("{duration: 4:}");
    act(() => setInputValue(durationInput, "4:12"));
    expect(rawTextarea.value).toContain("{duration: 4:12}");

    expect(
      headerConflicts({
        title: "Restored Title",
        artist: "New Composer",
        key: song.key,
        capo: 3,
        tempo: 108,
        timeSignature: song.timeSignature,
        durationSec: 252,
        content: rawTextarea.value,
      }),
    ).toEqual([]);
  });

  it("guards unsaved drafts on beforeunload and navigation, and clears the guard on Save (Bug 4)", async () => {
    const song = createSeedData().songs[0];
    let externalDirty = false;
    const navigate = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm");

    act(() => {
      root.render(
        <SongEditorView
          song={song}
          bands={[]}
          settings={{ ...DEFAULT_SETTINGS, returnToLibraryOnSave: "always" }}
          navigate={(route) => {
            if (externalDirty && !window.confirm("Leave?")) return;
            navigate(route);
          }}
          notify={() => {}}
          onDirtyChange={(d) => {
            externalDirty = d;
          }}
        />,
      );
    });

    // Clean editor: beforeunload is not blocked
    const cleanUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanUnload);
    expect(cleanUnload.defaultPrevented).toBe(false);

    // Edit title -> marks editor dirty
    const titleInput = host.querySelector(
      'input[placeholder="Song title"]',
    ) as HTMLInputElement;
    act(() => setInputValue(titleInput, "Unsaved Draft Title"));
    expect(externalDirty).toBe(true);

    // Dirty editor: beforeunload is prevented
    const dirtyUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyUnload);
    expect(dirtyUnload.defaultPrevented).toBe(true);

    // Clicking Back and declining confirm keeps draft open with only 1 prompt
    confirmSpy.mockReturnValueOnce(false);
    const backBtn = host.querySelector(
      '[title="Back to Songs"]',
    ) as HTMLButtonElement;
    act(() => backBtn.click());
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(externalDirty).toBe(true);

    // Saving clears dirty guard synchronously and redirects without any discard prompt
    confirmSpy.mockClear();
    const saveBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save",
    )!;
    await act(async () => {
      saveBtn.click();
      await vi.waitFor(() => {
        expect(navigate).toHaveBeenCalledWith({ view: "songs" });
      });
    });
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(externalDirty).toBe(false);
  });

  it("blocks and reverts browser hashchange navigation when beforeNavigate declines (Bug 4)", () => {
    window.history.replaceState(null, "", "#/songs/song-amazing-grace");
    let allowLeave = false;
    let latestRoute: Route | null = null;

    function RouteHarness() {
      const { route } = useHashRoute(() => allowLeave);
      latestRoute = route;
      return null;
    }

    act(() => {
      root.render(<RouteHarness />);
    });
    expect(latestRoute).toMatchObject({
      view: "song-edit",
      songId: "song-amazing-grace",
    });

    // Simulate browser Back changing hash while guard blocks
    act(() => {
      window.history.replaceState(null, "", "#/setlists");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(window.location.hash).toBe("#/songs/song-amazing-grace");
    expect(latestRoute).toMatchObject({
      view: "song-edit",
      songId: "song-amazing-grace",
    });

    // Once guard allows, hashchange proceeds normally
    allowLeave = true;
    act(() => {
      window.history.replaceState(null, "", "#/setlists");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(latestRoute).toEqual({ view: "setlists" });
  });
});
