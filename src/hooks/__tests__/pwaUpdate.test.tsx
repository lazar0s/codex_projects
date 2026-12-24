// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePwaUpdate, type PwaUpdateState } from "../usePwaUpdate";

type ListenerMap = Record<string, Set<EventListener>>;

function createEventHub() {
  const listeners: ListenerMap = {};
  return {
    addEventListener(
      type: string,
      cb: EventListener,
      opts?: AddEventListenerOptions,
    ) {
      if (!listeners[type]) listeners[type] = new Set();
      const wrapped: EventListener = (ev) => {
        if (opts?.once) listeners[type]?.delete(wrapped);
        cb(ev);
      };
      listeners[type].add(wrapped);
    },
    removeEventListener(type: string, cb: EventListener) {
      listeners[type]?.delete(cb);
    },
    dispatch(type: string) {
      listeners[type]?.forEach((cb) => cb(new Event(type)));
    },
  };
}

describe("usePwaUpdate", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let latest: PwaUpdateState | null = null;

  function Harness({ reload }: { reload: () => void }) {
    latest = usePwaUpdate(reload);
    return null;
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    root = createRoot(container);
    latest = null;
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("surfaces a waiting service worker without auto-reloading, and reloads only on applyUpdate", async () => {
    const workerHub = createEventHub();
    const swHub = createEventHub();
    const regHub = createEventHub();
    const postMessage = vi.fn();

    const waitingWorker = {
      state: "installed",
      postMessage,
      addEventListener: workerHub.addEventListener,
      removeEventListener: workerHub.removeEventListener,
    } as unknown as ServiceWorker;

    const registration = {
      waiting: waitingWorker,
      installing: null,
      addEventListener: regHub.addEventListener,
      removeEventListener: regHub.removeEventListener,
    } as unknown as ServiceWorkerRegistration;

    vi.stubGlobal("navigator", {
      onLine: true,
      serviceWorker: {
        controller: {} as ServiceWorker,
        getRegistration: vi.fn().mockResolvedValue(registration),
        addEventListener: swHub.addEventListener,
        removeEventListener: swHub.removeEventListener,
      },
    });

    const reload = vi.fn();
    await act(async () => {
      root.render(<Harness reload={reload} />);
    });

    expect(latest?.updateAvailable).toBe(true);
    expect(postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();

    act(() => {
      latest?.applyUpdate();
    });
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();

    act(() => {
      swHub.dispatch("controllerchange");
    });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("allows dismissing a waiting worker notice until a newer worker arrives", async () => {
    const workerHub = createEventHub();
    const regHub = createEventHub();
    const swHub = createEventHub();

    const waitingWorker = {
      state: "installed",
      postMessage: vi.fn(),
      addEventListener: workerHub.addEventListener,
      removeEventListener: workerHub.removeEventListener,
    } as unknown as ServiceWorker;

    const registration = {
      waiting: waitingWorker,
      installing: null,
      addEventListener: regHub.addEventListener,
      removeEventListener: regHub.removeEventListener,
    } as unknown as ServiceWorkerRegistration;

    vi.stubGlobal("navigator", {
      onLine: true,
      serviceWorker: {
        controller: {} as ServiceWorker,
        getRegistration: vi.fn().mockResolvedValue(registration),
        addEventListener: swHub.addEventListener,
        removeEventListener: swHub.removeEventListener,
      },
    });

    await act(async () => {
      root.render(<Harness reload={() => {}} />);
    });

    expect(latest?.updateAvailable).toBe(true);
    act(() => {
      latest?.dismissUpdate();
    });
    expect(latest?.updateAvailable).toBe(false);
  });
});
