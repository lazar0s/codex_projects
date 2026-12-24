import { useCallback, useEffect, useState } from "react";

export interface PwaUpdateState {
  updateAvailable: boolean;
  updating: boolean;
  applyUpdate: () => void;
  dismissUpdate: () => void;
}

/**
 * Watches the browser Service Worker registration for a waiting update without
 * ever forcing skipWaiting automatically. Only renders/triggers when the user
 * explicitly requests a reload outside Stage Mode.
 */
export function usePwaUpdate(
  reloadPage: () => void = () => window.location.reload(),
): PwaUpdateState {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(
    null,
  );
  const [dismissedWorker, setDismissedWorker] = useState<ServiceWorker | null>(
    null,
  );
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const swContainer = navigator.serviceWorker;
    if (!swContainer || typeof swContainer.getRegistration !== "function") {
      return;
    }

    let active = true;
    const cleanups: Array<() => void> = [];

    const watchWorkerState = (
      worker: ServiceWorker,
      reg: ServiceWorkerRegistration,
    ) => {
      const onStateChange = () => {
        if (!active) return;
        if (worker.state === "installed" && swContainer.controller) {
          setWaitingWorker(reg.waiting ?? worker);
        } else if (
          worker.state === "activated" ||
          worker.state === "redundant"
        ) {
          setWaitingWorker((curr) => (curr === worker ? null : curr));
        }
      };
      worker.addEventListener("statechange", onStateChange);
      cleanups.push(() =>
        worker.removeEventListener("statechange", onStateChange),
      );
    };

    const attachRegistration = (reg: ServiceWorkerRegistration | undefined) => {
      if (!active || !reg) return;

      if (reg.waiting && swContainer.controller) {
        setWaitingWorker(reg.waiting);
        watchWorkerState(reg.waiting, reg);
      }

      if (reg.installing) {
        watchWorkerState(reg.installing, reg);
      }

      const onUpdateFound = () => {
        if (!active || !reg.installing) return;
        watchWorkerState(reg.installing, reg);
      };
      reg.addEventListener("updatefound", onUpdateFound);
      cleanups.push(() =>
        reg.removeEventListener("updatefound", onUpdateFound),
      );
    };

    void swContainer
      .getRegistration()
      .then(attachRegistration)
      .catch(() => {});

    return () => {
      active = false;
      cleanups.forEach((fn) => fn());
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (
      !waitingWorker ||
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }

    setUpdating(true);
    const swContainer = navigator.serviceWorker;
    let reloaded = false;
    const triggerReload = () => {
      if (reloaded) return;
      reloaded = true;
      reloadPage();
    };

    swContainer.addEventListener("controllerchange", triggerReload, {
      once: true,
    });
    const onStateChange = () => {
      if (waitingWorker.state === "activated") {
        waitingWorker.removeEventListener("statechange", onStateChange);
        triggerReload();
      }
    };
    waitingWorker.addEventListener("statechange", onStateChange);
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }, [waitingWorker, reloadPage]);

  const dismissUpdate = useCallback(() => {
    if (waitingWorker) {
      setDismissedWorker(waitingWorker);
    }
  }, [waitingWorker]);

  return {
    updateAvailable: Boolean(
      waitingWorker && waitingWorker !== dismissedWorker,
    ),
    updating,
    applyUpdate,
    dismissUpdate,
  };
}
