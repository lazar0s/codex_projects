import { useCallback, useEffect, useRef, useState } from "react";
import { enterStageFullscreen, exitStageFullscreen } from "../lib/fullscreen";

export type Route =
  | { view: "songs" }
  | { view: "song-new" }
  | { view: "song-edit"; songId: string; isNew?: boolean }
  | { view: "setlists" }
  | { view: "setlist-detail"; setlistId: string }
  | {
      view: "stage-setlist";
      setlistId: string;
      index?: number;
      itemId?: string;
    }
  | { view: "stage-song"; songId: string }
  | { view: "sync" }
  | { view: "settings" };

export function parseHash(rawHash: string): {
  route: Route;
  sharePayload: string | null;
} {
  const hash = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;

  if (hash.startsWith("share=")) {
    return {
      route: { view: "setlists" },
      sharePayload: hash.slice("share=".length),
    };
  }

  const [pathPart, queryPart] = hash.split("?");
  const segments = pathPart
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  const params = new URLSearchParams(queryPart ?? "");

  if (segments.length === 0 || segments[0] === "setlists") {
    if (segments[1]) {
      return {
        route: {
          view: "setlist-detail",
          setlistId: decodeURIComponent(segments[1]),
        },
        sharePayload: null,
      };
    }
    return { route: { view: "setlists" }, sharePayload: null };
  }

  if (segments[0] === "songs") {
    if (segments[1] === "new") {
      return { route: { view: "song-new" }, sharePayload: null };
    }
    if (segments[1]) {
      return {
        route: {
          view: "song-edit",
          songId: decodeURIComponent(segments[1]),
          isNew: params.get("new") === "1",
        },
        sharePayload: null,
      };
    }
    return { route: { view: "songs" }, sharePayload: null };
  }

  if (segments[0] === "stage") {
    if (segments[1] === "setlist" && segments[2]) {
      const idx = parseInt(params.get("index") ?? "0", 10);
      return {
        route: {
          view: "stage-setlist",
          setlistId: decodeURIComponent(segments[2]),
          ...(params.has("itemId")
            ? { itemId: params.get("itemId")! }
            : { index: idx }),
        },
        sharePayload: null,
      };
    }
    if (segments[1] === "song" && segments[2]) {
      return {
        route: {
          view: "stage-song",
          songId: decodeURIComponent(segments[2]),
        },
        sharePayload: null,
      };
    }
  }

  if (segments[0] === "sync") {
    return { route: { view: "sync" }, sharePayload: null };
  }

  if (segments[0] === "settings") {
    return { route: { view: "settings" }, sharePayload: null };
  }

  return { route: { view: "setlists" }, sharePayload: null };
}

export function routeToHash(route: Route): string {
  switch (route.view) {
    case "songs":
      return "#/songs";
    case "song-new":
      return "#/songs/new";
    case "song-edit":
      return `#/songs/${encodeURIComponent(route.songId)}${route.isNew ? "?new=1" : ""}`;
    case "setlists":
      return "#/setlists";
    case "setlist-detail":
      return `#/setlists/${encodeURIComponent(route.setlistId)}`;
    case "stage-setlist":
      return `#/stage/setlist/${encodeURIComponent(route.setlistId)}?${route.itemId !== undefined ? "itemId=" + encodeURIComponent(route.itemId) : "index=" + (route.index ?? 0)}`;
    case "stage-song":
      return `#/stage/song/${encodeURIComponent(route.songId)}`;
    case "sync":
      return "#/sync";
    case "settings":
      return "#/settings";
  }
}

export function useHashRoute(beforeNavigate?: (nextRoute: Route) => boolean) {
  const [state, setState] = useState(() => parseHash(window.location.hash));
  const activeHashRef = useRef(
    window.location.hash || routeToHash(parseHash(window.location.hash).route),
  );
  const guardRef = useRef(beforeNavigate);
  guardRef.current = beforeNavigate;

  useEffect(() => {
    const onHashChange = () => {
      const currentHash = window.location.hash;
      const parsed = parseHash(currentHash);
      if (
        currentHash !== activeHashRef.current &&
        guardRef.current &&
        !guardRef.current(parsed.route)
      ) {
        window.history.replaceState(null, "", activeHashRef.current);
        return;
      }
      activeHashRef.current = currentHash || routeToHash(parsed.route);
      setState(parsed);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((route: Route, replace = false) => {
    const nextHash = routeToHash(route);
    if (
      nextHash !== activeHashRef.current &&
      guardRef.current &&
      !guardRef.current(route)
    ) {
      return;
    }

    const enteringStage =
      route.view === "stage-setlist" || route.view === "stage-song";
    if (enteringStage) {
      // Trigger synchronously inside user click gesture so browsers allow Fullscreen
      enterStageFullscreen();
    } else {
      exitStageFullscreen();
    }

    activeHashRef.current = nextHash;
    if (replace) {
      window.history.replaceState(null, "", nextHash);
      setState({ route, sharePayload: null });
    } else if (window.location.hash === nextHash) {
      setState({ route, sharePayload: null });
    } else {
      window.location.hash = nextHash;
    }
  }, []);

  const clearSharePayload = useCallback(() => {
    setState((prev) => ({ ...prev, sharePayload: null }));
    if (window.location.hash.startsWith("#share=")) {
      activeHashRef.current = "#/setlists";
      window.history.replaceState(null, "", "#/setlists");
    }
  }, []);

  return {
    route: state.route,
    sharePayload: state.sharePayload,
    navigate,
    clearSharePayload,
  };
}
