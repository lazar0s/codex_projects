/**
 * Cross-browser Fullscreen API & standalone PWA display-state helpers for Stage Mode.
 * Fullscreen requests must be triggered synchronously inside a click/tap gesture when possible.
 */

export type DevicePlatform = "ipad-ios" | "android" | "desktop";

export interface DisplayState {
  isStandalone: boolean;
  isFullscreen: boolean;
  canRequestFullscreen: boolean;
  canPromptInstall: boolean;
  isSecureContext: boolean;
  platform: DevicePlatform;
}

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface StandaloneNavigator extends Navigator {
  standalone?: boolean;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const installPromptListeners = new Set<() => void>();

function notifyInstallPromptListeners(): void {
  for (const listener of installPromptListeners) {
    listener();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event: Event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    notifyInstallPromptListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    notifyInstallPromptListeners();
  });
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  installPromptListeners.add(listener);
  return () => {
    installPromptListeners.delete(listener);
  };
}

export function canPromptPwaInstall(): boolean {
  return deferredInstallPrompt !== null;
}

export async function triggerPwaInstallPrompt(): Promise<
  "accepted" | "dismissed" | "unavailable"
> {
  const promptEvent = deferredInstallPrompt;
  if (!promptEvent || typeof promptEvent.prompt !== "function") {
    return "unavailable";
  }
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    deferredInstallPrompt = null;
    notifyInstallPromptListeners();
    return choice?.outcome === "accepted" ? "accepted" : "dismissed";
  } catch {
    deferredInstallPrompt = null;
    notifyInstallPromptListeners();
    return "dismissed";
  }
}

export function detectDevicePlatform(
  nav?: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">,
): DevicePlatform {
  const targetNav =
    nav ?? (typeof navigator !== "undefined" ? navigator : undefined);
  if (!targetNav) return "desktop";

  const ua = targetNav.userAgent || "";
  const platform = targetNav.platform || "";
  const maxTouchPoints = targetNav.maxTouchPoints ?? 0;

  // Detect iPhone, iPod, classic iPad UA, and modern iPadOS desktop-class UA (MacIntel + multi-touch)
  if (
    /iPad|iPhone|iPod/i.test(ua) ||
    ((/Macintosh/i.test(ua) || platform === "MacIntel") && maxTouchPoints > 1)
  ) {
    return "ipad-ios";
  }

  if (/Android/i.test(ua)) {
    return "android";
  }

  return "desktop";
}

/**
 * Checks whether Setlist Studio is running as an installed Home Screen / standalone web app.
 * Deliberately excludes `(display-mode: fullscreen)` because a normal browser tab entering
 * the Fullscreen API also matches `(display-mode: fullscreen)`.
 */
export function isStandaloneDisplayMode(win?: Window): boolean {
  const targetWin = win ?? (typeof window !== "undefined" ? window : undefined);
  if (!targetWin) return false;

  if (
    (targetWin.navigator as StandaloneNavigator | undefined)?.standalone ===
    true
  ) {
    return true;
  }

  if (typeof targetWin.matchMedia === "function") {
    if (
      targetWin.matchMedia("(display-mode: standalone)").matches ||
      targetWin.matchMedia("(display-mode: window-controls-overlay)").matches
    ) {
      return true;
    }
  }

  return false;
}

export function isSecureOrigin(win?: Window): boolean {
  const targetWin = win ?? (typeof window !== "undefined" ? window : undefined);
  if (!targetWin) return false;
  if (targetWin.isSecureContext) return true;
  const host = targetWin.location?.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

export function isFullscreenActive(doc?: Document): boolean {
  const targetDoc =
    doc ?? (typeof document !== "undefined" ? document : undefined);
  if (!targetDoc) return false;
  const fsDoc = targetDoc as FullscreenDocument;
  return Boolean(fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement);
}

export function isFullscreenSupported(doc?: Document): boolean {
  const targetDoc =
    doc ?? (typeof document !== "undefined" ? document : undefined);
  if (!targetDoc || !targetDoc.documentElement) return false;
  const el = targetDoc.documentElement as FullscreenElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

/**
 * 5-context Stage Mode automatic fullscreen policy:
 * - iPad standalone: false (already toolbar-free via Home Screen app; avoids Safari fullscreen overlay)
 * - iPad Safari: false (avoid intrusive system overlay; offer manual button + recommend Home Screen install)
 * - Android standalone: true (requests immersive navigationUI: 'hide' on user gesture)
 * - Android browser: true (requests immersive navigationUI: 'hide' with manual fallback)
 * - Desktop: true (preserves standard fullscreen behavior)
 */
export function shouldAutoEnterStageFullscreen(
  platform: DevicePlatform = detectDevicePlatform(),
): boolean {
  return platform !== "ipad-ios";
}

export function shouldShowManualFullscreenToggle(
  state: Pick<
    DisplayState,
    "canRequestFullscreen" | "platform" | "isStandalone"
  > = getDisplayState(),
): boolean {
  if (!state.canRequestFullscreen) return false;
  if (state.platform === "ipad-ios" && state.isStandalone) return false;
  return true;
}

export function getDisplayState(): DisplayState {
  return {
    isStandalone: isStandaloneDisplayMode(),
    isFullscreen: isFullscreenActive(),
    canRequestFullscreen: isFullscreenSupported(),
    canPromptInstall: canPromptPwaInstall(),
    isSecureContext: isSecureOrigin(),
    platform: detectDevicePlatform(),
  };
}

export function enterStageFullscreen(options?: { manual?: boolean }): void {
  if (typeof document === "undefined" || isFullscreenActive()) return;
  if (!options?.manual && !shouldAutoEnterStageFullscreen()) return;

  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === "function") {
      try {
        void Promise.resolve(
          el.requestFullscreen({ navigationUI: "hide" }),
        ).catch(() => {
          try {
            void Promise.resolve(el.requestFullscreen?.()).catch(() => {});
          } catch {
            // Ignore fallback rejection
          }
        });
      } catch {
        void Promise.resolve(el.requestFullscreen()).catch(() => {});
      }
    } else if (typeof el.webkitRequestFullscreen === "function") {
      void Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
    }
  } catch {
    // Gracefully ignore when browser disallows fullscreen (e.g. non-gesture bookmark load)
  }
}

export function exitStageFullscreen(): void {
  if (typeof document === "undefined" || !isFullscreenActive()) return;
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === "function") {
      void Promise.resolve(doc.exitFullscreen()).catch(() => {});
    } else if (typeof doc.webkitExitFullscreen === "function") {
      void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
    }
  } catch {
    // Ignore errors when exiting fullscreen
  }
}

export function toggleStageFullscreen(): void {
  if (isFullscreenActive()) {
    exitStageFullscreen();
  } else {
    enterStageFullscreen({ manual: true });
  }
}
