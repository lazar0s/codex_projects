// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequest as handlePagesLyricsRequest } from "../../../functions/api/lyrics/[[path]].js";
import { StageReadinessCard } from "../../components/StageReadinessCard";
import { db } from "../../db/database";
import { updateSettings } from "../../db/repository";
import { createSeedData } from "../../db/seed";
import { portableSettings } from "../../sync/validation";
import { DEFAULT_SETTINGS } from "../../types/models";
import {
  detectDevicePlatform,
  enterStageFullscreen,
  isStandaloneDisplayMode,
  shouldAutoEnterStageFullscreen,
  shouldShowManualFullscreenToggle,
  toggleStageFullscreen,
} from "../fullscreen";

describe("fullscreen & standalone display-state helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps standalone installation strictly separate from (display-mode: fullscreen)", () => {
    const fullscreenTabWin = {
      navigator: { userAgent: "Mozilla/5.0 Chrome/131.0" },
      matchMedia: (query: string) => ({
        matches: query === "(display-mode: fullscreen)",
      }),
    } as unknown as Window;

    expect(isStandaloneDisplayMode(fullscreenTabWin)).toBe(false);

    const standaloneAndroidWin = {
      navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14)" },
      matchMedia: (query: string) => ({
        matches: query === "(display-mode: standalone)",
      }),
    } as unknown as Window;

    expect(isStandaloneDisplayMode(standaloneAndroidWin)).toBe(true);

    const standaloneIpadWin = {
      navigator: {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        standalone: true,
      },
      matchMedia: () => ({ matches: false }),
    } as unknown as Window;

    expect(isStandaloneDisplayMode(standaloneIpadWin)).toBe(true);
  });

  it("implements the 5-context Stage Mode fullscreen matrix accurately", () => {
    // 1. Modern iPadOS desktop-class UA (MacIntel + multi-touch)
    const ipadPlatform = detectDevicePlatform({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
      platform: "MacIntel",
      maxTouchPoints: 5,
    });
    expect(ipadPlatform).toBe("ipad-ios");

    // Context 1: iPad standalone -> skip auto-fullscreen, hide manual toggle
    expect(shouldAutoEnterStageFullscreen(ipadPlatform)).toBe(false);
    expect(
      shouldShowManualFullscreenToggle({
        canRequestFullscreen: true,
        platform: ipadPlatform,
        isStandalone: true,
      }),
    ).toBe(false);

    // Context 2: iPad Safari -> skip auto-fullscreen, show manual toggle
    expect(
      shouldShowManualFullscreenToggle({
        canRequestFullscreen: true,
        platform: ipadPlatform,
        isStandalone: false,
      }),
    ).toBe(true);

    // 2. Android tablet
    const androidPlatform = detectDevicePlatform({
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel Tablet) Chrome/131.0",
      platform: "Linux armv81",
      maxTouchPoints: 5,
    });
    expect(androidPlatform).toBe("android");

    // Context 3 & 4: Android standalone & Android browser -> auto-request + show manual fallback
    expect(shouldAutoEnterStageFullscreen(androidPlatform)).toBe(true);
    expect(
      shouldShowManualFullscreenToggle({
        canRequestFullscreen: true,
        platform: androidPlatform,
        isStandalone: true,
      }),
    ).toBe(true);
    expect(
      shouldShowManualFullscreenToggle({
        canRequestFullscreen: true,
        platform: androidPlatform,
        isStandalone: false,
      }),
    ).toBe(true);

    // Context 5: Desktop -> auto-request + show manual toggle
    const desktopPlatform = detectDevicePlatform({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
      platform: "Win32",
      maxTouchPoints: 0,
    });
    expect(desktopPlatform).toBe("desktop");
    expect(shouldAutoEnterStageFullscreen(desktopPlatform)).toBe(true);
    expect(
      shouldShowManualFullscreenToggle({
        canRequestFullscreen: true,
        platform: desktopPlatform,
        isStandalone: false,
      }),
    ).toBe(true);
  });

  it("requests { navigationUI: 'hide' } on Android/Desktop and skips auto-request on iPad", async () => {
    const reqFs = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: reqFs,
    });

    // Desktop / Android default in jsdom
    enterStageFullscreen();
    expect(reqFs).toHaveBeenCalledWith({ navigationUI: "hide" });

    reqFs.mockClear();

    // Simulate iPadOS UA: auto-fullscreen skips, manual toggle still invokes Fullscreen API
    const uaSpy = vi
      .spyOn(window.navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X)");
    enterStageFullscreen();
    expect(reqFs).not.toHaveBeenCalled();

    toggleStageFullscreen();
    expect(reqFs).toHaveBeenCalledWith({ navigationUI: "hide" });
    uaSpy.mockRestore();
  });
});

describe("Cloudflare Pages Greek lyrics function & device-local readiness telemetry", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await db.settings.put(DEFAULT_SETTINGS);
  });

  it("handles same-origin /api/lyrics/health on Cloudflare Pages and blocks third-party origins", async () => {
    const healthRes = await handlePagesLyricsRequest({
      request: new Request(
        "https://setlist-studio.pages.dev/api/lyrics/health",
      ),
    });
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as { ok: boolean };
    expect(body.ok).toBe(true);

    const blockedRes = await handlePagesLyricsRequest({
      request: new Request(
        "https://setlist-studio.pages.dev/api/lyrics/health",
        {
          headers: { Origin: "https://untrusted-site.example" },
        },
      ),
    });
    expect(blockedRes.status).toBe(403);
  });

  it("keeps backup & pedal verification timestamps strictly device-local", async () => {
    const nowIso = "2026-12-25T12:00:00.000Z";
    const saved = await updateSettings({
      lastPersonalBackupAt: nowIso,
      lastPedalVerifiedAt: nowIso,
      lastPedalVerifiedProfile: "Thomann Mode 1 (PgDn)",
    });

    expect(saved.lastPersonalBackupAt).toBe(nowIso);
    expect(saved.lastPedalVerifiedProfile).toBe("Thomann Mode 1 (PgDn)");

    const exported = portableSettings(saved);
    expect(exported).not.toHaveProperty("lastPersonalBackupAt");
    expect(exported).not.toHaveProperty("lastPedalVerifiedAt");
    expect(exported).not.toHaveProperty("lastPedalVerifiedProfile");
  });

  it("renders measured StageReadinessCard diagnostics, missing chart warnings, and inline pedal test", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { songs, setlists } = createSeedData();
    await db.songs.bulkPut(songs);
    await db.setlists.bulkPut(setlists);

    const brokenSetlist = {
      ...setlists[0],
      name: "Saturday Encore",
      items: [
        ...setlists[0].items,
        { id: "missing-row", type: "song" as const, songId: "deleted-song-99" },
      ],
    };

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const notify = vi.fn();

    try {
      await act(async () => {
        root.render(
          <StageReadinessCard
            songs={songs}
            setlists={[brokenSetlist]}
            settings={DEFAULT_SETTINGS}
            notify={notify}
          />,
        );
      });

      expect(host.textContent).toContain("Stage Readiness Check");
      expect(host.textContent).toContain(
        `${songs.length} songs · 1 setlists available`,
      );
      expect(host.textContent).toContain(
        "1 missing chart ref(s) in: Saturday Encore",
      );
      expect(host.textContent).toContain(
        "No backup exported on this device yet",
      );

      // Dispatch beforeinstallprompt and confirm Install App button appears
      const promptSpy = vi.fn().mockResolvedValue(undefined);
      const installEvent = new Event("beforeinstallprompt", {
        cancelable: true,
      });
      Object.assign(installEvent, {
        prompt: promptSpy,
        userChoice: Promise.resolve({
          outcome: "accepted",
          platform: "web",
        }),
      });
      await act(async () => {
        window.dispatchEvent(installEvent);
      });
      expect(host.textContent).toContain("Install App");

      // Click Test Pedal and press PageDown to record measured pedal readiness
      const testPedalBtn = Array.from(host.querySelectorAll("button")).find(
        (b) => b.textContent?.includes("Test Pedal"),
      )!;
      expect(testPedalBtn).toBeTruthy();

      await act(async () => {
        testPedalBtn.click();
      });
      expect(host.textContent).toContain("Step on Pedal Now...");

      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "PageDown",
            code: "PageDown",
            cancelable: true,
          }),
        );
      });

      // Allow IndexedDB settings write to settle
      await new Promise((r) => setTimeout(r, 30));
      const updated = await db.settings.get("singleton");
      expect(updated?.lastPedalVerifiedAt).toBeTruthy();
      expect(updated?.lastPedalVerifiedProfile).toContain("Mode 1");
      expect(notify).toHaveBeenCalledWith(
        expect.stringContaining("Pedal verified"),
        "success",
      );
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  });
});
