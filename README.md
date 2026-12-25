# Setlist Studio

Setlist Studio is a local-first web app for preparing ChordPro charts, arranging a gig and performing hands-free. It runs in a browser or as an installed PWA. The library lives in IndexedDB on the current browser and device. Use **Personal Backup** before switching devices or clearing browser data.

## Run locally

Use Node.js and npm. The verified Windows setup used Node.js 26.12.1 and npm 11.20.0. From the directory containing `package.json`, run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Start with a demo song or import your own chart, add it to a setlist and enter Stage Mode. To try recovery, close the tab mid-song, reopen the same URL and choose Resume. Scrolling starts paused. A normal exit clears the checkpoint.

## Try the offline app

```sh
npm run build
npm run preview
```

Open the preview on localhost while online and let the service worker install. Reopen the same origin offline. Development and preview usually run on different ports and have separate libraries. For tablets, serve the production build from the root of an HTTPS origin. Close all app windows between sets to allow a waiting update to activate.

Vite includes the Greek lyrics proxy in development and preview. For production tablets, **Cloudflare Pages** is the recommended host: connect the repository with build command `npm run build` and output directory `dist`. Keeping a stable root HTTPS origin preserves each device's local IndexedDB repertoire, `public/_headers` configures Service Worker cache headers, and `functions/api/lyrics/[[path]].js` serves `/api/lyrics/*` directly on Cloudflare Pages so 1-click Greek lyrics fetching works on iPads and Android tablets without running `npm run proxy` on a laptop. Other static hosts need a separate route for `/api/lyrics` to `npm run proxy` (port 3001 by default). Provider lookups require connectivity. Band and gig sharing use files or links. The remote sync adapter is a stub.

## Tablet installation & Thomann Pageturn notes

- **iPad Home Screen migration:** iPadOS isolates storage when creating a Home Screen web app. Before tapping Safari **Share → Add to Home Screen**, export a **Personal Backup** (`.setlist.json`), then import it inside the installed Home Screen app and rehearse an offline restart. The installed app uses `apple-mobile-web-app-status-bar-style="black"` so battery and clock remain visible above the Stage HUD without overlapping controls.
- **Android fullscreen:** Entering Stage Mode requests `{ navigationUI: 'hide' }` immersive fullscreen with graceful fallback to standalone or browser chrome if the OS restores system bars.
- **Thomann Pageturn (602473) mode priority:** Prefer **Mode 1 (`PgUp`/`PgDn`)** as primary and **Mode 3 (`↑`/`↓`)** as secondary. Test **Mode 2** (`←`/`→` or `Q`/`E`) and **Mode 5** (`Space`/`Enter`) in **Stage Readiness Check → Test Pedal** before gigging. **Mode 4 (Multimedia)** carries the highest risk of OS media interception on iPadOS and Android.

## Continue development

- [Agent handoff](AGENTS.md) gives the architecture, decisions and first outstanding task.
- [Feature inventory](FEATURES.md) describes the eight feature areas and their limits.
- [Release checks](RELEASE-CHECKS.md) maps features to tests and includes the tablet rehearsal matrix.

Run `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e` in order. The browser suite uses local Chrome and Playwright WebKit. Install WebKit once with `npx playwright install webkit`.

**Stage readiness is pending.** The automated suite passed on Windows. The Thomann Pageturn still needs a full offline rehearsal on both an Android tablet and an iPad.
