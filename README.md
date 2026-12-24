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

Vite includes the Greek lyrics proxy in development and preview. A static host needs a separate route for `/api/lyrics` to the server started by `npm run proxy` (port 3001 by default). Provider lookups require connectivity. Band and gig sharing use files or links. The remote sync adapter is a stub.

## Continue development

- [Agent handoff](AGENTS.md) gives the architecture, decisions and first outstanding task.
- [Feature inventory](FEATURES.md) describes the eight feature areas and their limits.
- [Release checks](RELEASE-CHECKS.md) maps features to tests and includes the tablet rehearsal matrix.

Run `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e` in order. The browser suite uses local Chrome and Playwright WebKit. Install WebKit once with `npx playwright install webkit`.

**Stage readiness is pending.** The automated suite passed on Windows. The Thomann Pageturn still needs a full offline rehearsal on both an Android tablet and an iPad.
