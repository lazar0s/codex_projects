/**
 * Cross-browser Fullscreen API helpers for Stage Mode.
 * Must be triggered synchronously inside a click/tap gesture when possible.
 */

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as FullscreenElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

export function enterStageFullscreen(): void {
  if (typeof document === 'undefined' || isFullscreenActive()) return;
  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      void Promise.resolve(el.requestFullscreen()).catch(() => {});
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      void Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
    }
  } catch {
    // Gracefully ignore when browser disallows fullscreen (e.g. non-gesture bookmark load)
  }
}

export function exitStageFullscreen(): void {
  if (typeof document === 'undefined' || !isFullscreenActive()) return;
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      void Promise.resolve(doc.exitFullscreen()).catch(() => {});
    } else if (typeof doc.webkitExitFullscreen === 'function') {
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
    enterStageFullscreen();
  }
}
