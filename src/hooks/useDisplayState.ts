import { useCallback, useEffect, useState } from "react";
import {
  getDisplayState,
  subscribeInstallPrompt,
  triggerPwaInstallPrompt,
  type DisplayState,
} from "../lib/fullscreen";

export interface UseDisplayStateResult extends DisplayState {
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

export function useDisplayState(): UseDisplayStateResult {
  const [state, setState] = useState<DisplayState>(() => getDisplayState());

  const refresh = useCallback(() => {
    setState((prev) => {
      const next = getDisplayState();
      if (
        prev.isStandalone === next.isStandalone &&
        prev.isFullscreen === next.isFullscreen &&
        prev.canRequestFullscreen === next.canRequestFullscreen &&
        prev.canPromptInstall === next.canPromptInstall &&
        prev.isSecureContext === next.isSecureContext &&
        prev.platform === next.platform
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    refresh();

    const unsubscribePrompt = subscribeInstallPrompt(refresh);
    document.addEventListener("fullscreenchange", refresh);
    document.addEventListener("webkitfullscreenchange", refresh);

    const standaloneQuery =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;
    const overlayQuery =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: window-controls-overlay)")
        : null;

    standaloneQuery?.addEventListener?.("change", refresh);
    overlayQuery?.addEventListener?.("change", refresh);

    return () => {
      unsubscribePrompt();
      document.removeEventListener("fullscreenchange", refresh);
      document.removeEventListener("webkitfullscreenchange", refresh);
      standaloneQuery?.removeEventListener?.("change", refresh);
      overlayQuery?.removeEventListener?.("change", refresh);
    };
  }, [refresh]);

  const promptInstall = useCallback(async () => {
    const outcome = await triggerPwaInstallPrompt();
    refresh();
    return outcome;
  }, [refresh]);

  return {
    ...state,
    promptInstall,
  };
}
