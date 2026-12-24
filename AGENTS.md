# Setlist Studio handoff

## Start here

The reliability and architecture work is implemented. The next task is to complete the [physical rehearsal record](RELEASE-CHECKS.md#physical-rehearsal-record) on an Android tablet and an iPad with the Thomann Pageturn 602473. Both platforms have equal priority. Use a disposable library. Record the tested commit, platform, pedal mode, detected key and observed action. Reproduce failures in a focused test when possible.

See the [README](README.md) for setup. Use `git status -sb` and `git log -5 --oneline` to check the branch and recent work. The commit titled **Import Setlist Studio before the reliability and architecture changes** captures the original source. Compare it with **Harden offline performances, pedal controls and library recovery** to review the implementation.

## Decisions to preserve

| Area | Behavior | Start reading |
| --- | --- | --- |
| Performance order | Identify a setlist occurrence by item ID, including repeats. Keep old index links working. Handle missing charts explicitly. | [Queue and sessions](src/lib/performance.ts), [routes](src/hooks/useHashRoute.ts), [stage](src/features/stage/StageView.tsx) |
| Interruption | Offer to resume the last performance on this device. Restore relative progress, live transpose, capo and speed with scrolling paused. Handle changed charts and normal exits separately. | [Checkpoint](src/hooks/usePerformanceCheckpoint.ts), [app](src/App.tsx) |
| Hands-free input | Keep press state across renders. Check holds, simultaneous wake presses, focus loss and all three end-of-chart behaviors. | [Input](src/hooks/useStageControls.ts), [profiles](src/lib/footswitch.ts), [scroll](src/hooks/useAutoScroll.ts) |
| Offline upgrades | Let an active performance finish before a new service worker takes control. | [PWA configuration](vite.config.ts), [upgrade test](e2e/upgrade.spec.ts) |
| Persistence | Dexie owns the local library. Keep related writes atomic and preserve edits made while an operation is pending. | [Schema](src/db/database.ts), [repository](src/db/repository.ts), [recovery tests](src/sync/__tests__/recovery.test.ts) |
| Sharing | Validate incoming data before writing. Keep v1 gig and band shares separate from v2 personal backups with optional preferences. Session state stays local. Roster roles are labels. | [Validation](src/sync/validation.ts), [bundles](src/sync/bundleSync.ts), [adapter](src/sync/syncEngine.ts) |
| Charts and lyrics | Keep form metadata aligned with the chart. Retrying failed lookups should retain reviewed matches and order. | [Editor](src/features/songs/SongEditorView.tsx), [batch fetcher](src/lib/lyrics/batchFetcher.ts), [proxy](server/lyricsProxyCore.mjs) |

## Verification and follow-up

A clean local clone passed type checking, 55 Vitest tests, the production build and 26 Playwright checks on Windows. For an actual upgrade rehearsal, build the original source in a separate checkout with its own locked dependencies. Set `PREVIOUS_DIST` to the absolute path of that build's `dist` directory before running the current browser suite. The default simulation exercises a worker revision using the current build.

Desktop browser checks simulate pedal keys and use fixtures for provider results. Hardware delivery, wake and reconnect, OS media keys and live provider availability still need separate checks. Record new evidence in [RELEASE-CHECKS.md](RELEASE-CHECKS.md) and update [FEATURES.md](FEATURES.md) when user-visible behavior changes. Keep real libraries, backups, credentials and generated test artifacts out of commits.
