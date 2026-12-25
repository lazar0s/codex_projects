# Setlist Studio release checks

A build is ready for stage use when the automated checks and both tablet rehearsals pass. The physical rehearsals are still outstanding. Use a disposable library for import and interruption tests. Keep a verified personal backup of any real repertoire and a copy of the previous build.

## Verification record

The type checks and production build passed. Vitest passed 55 tests across 14 files. Playwright passed 13 scenarios in Chrome and the same 13 in WebKit on Windows. The browser scenarios included all three edge modes, closing a pedal binding mid-capture, offline recovery, restoring a downloaded personal backup, retrying failed rows with fixtures and undo in Zen mode.

The [upgrade check](e2e/upgrade.spec.ts) used a production build rebuilt from the original source archive. In both browsers, the new worker waited during Stage Mode. After closing the previous app and reopening the new build, the edited song remained available offline. This test used an isolated library.

## Repeat the automated checks

Use the locked project dependencies, a local Chrome installation and Playwright WebKit. Install WebKit once with `npx playwright install webkit`. Set `PLAYWRIGHT_SKIP_BROWSER_GC=1` before installation to retain browser caches from other Playwright versions.

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Set `PREVIOUS_DIST` to an older build directory containing `index.html` to repeat the previous-version upgrade. Without that setting, the upgrade test simulates a new worker revision on the current build.

The browser tests serve the production build on loopback port 4197. They use isolated browser contexts with a service worker, tablet viewports and touch enabled. They do not install the app on a physical tablet. They simulate keyboard input and use fixture data for provider tests. A desktop browser cannot verify Bluetooth delivery, hardware standby or the operating system’s treatment of media keys.

## Coverage by feature

| Feature reference      | Automated evidence                                                                                                                                                                            | Additional rehearsal                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. Library             | [Search and Unicode](src/lib/__tests__/performance.test.ts), [Greek normalization](src/lib/chordpro/__tests__/greekText.test.ts), [delete and undo](e2e/performance.spec.ts)                  | Import multiple charts, filter by band and check the intended repertoire.                                        |
| 2. ChordPro            | [Parser and conversion](src/lib/chordpro/__tests__/parser.test.ts), [pitch and capo](src/lib/chordpro/__tests__/musicTheory.test.ts), [editor](e2e/performance.spec.ts)                       | Inspect syllables on wrapped lines, both columns, a custom marker and printed charts.                            |
| 3. Lyrics              | [Lookup failures](src/lib/lyrics/__tests__/lookupFailures.test.ts), [provider fixtures](src/lib/lyrics/__tests__/proxyParsers.test.ts), [batch rollback](src/sync/__tests__/recovery.test.ts) | With authorized material, check proxy availability, cancel and retry, switch a match and confirm selected order. |
| 4. Setlists            | [Queue identity](src/lib/__tests__/performance.test.ts), [legacy links](e2e/performance.spec.ts)                                                                                              | Reorder across a break and compare the setlist, drawer, chart, Up Next and printed key.                          |
| 5. Stage               | [Scroll rate and recovery](src/lib/__tests__/performance.test.ts), [drop points](src/lib/__tests__/dropPoints.test.ts), [offline restart](e2e/performance.spec.ts)                            | Check screen wake, rotation, fullscreen and end banner on both tablets.                                          |
| 6. Pedals              | [Input timing](src/hooks/__tests__/stage.test.tsx), [profiles](src/lib/__tests__/footswitch.test.ts), [edge behavior](e2e/performance.spec.ts)                                                | Complete the physical mode matrix below.                                                                         |
| 7. Settings            | [Concurrent settings writes and restore](src/sync/__tests__/recovery.test.ts), [theme and routes](src/lib/__tests__/themeAndRoutes.test.ts)                                                   | Enable Zen, reject an invalid import, verify visible feedback and undo a deletion.                               |
| 8. Offline and sharing | [IndexedDB, bundles and test adapter](src/sync/__tests__/recovery.test.ts), [browser backup and restore](e2e/performance.spec.ts)                                                             | Restore a copy on the spare device and check the update path.                                                    |

## Physical rehearsal record

Use the same set and the Thomann Pageturn 602473 on each platform (deployed on a stable HTTPS origin such as Cloudflare Pages). Prioritize **Mode 1 (`PgUp`/`PgDn`)** as primary and **Mode 3 (`↑`/`↓`)** as preferred alternative; treat **Mode 4 (Multimedia)** as high risk for OS media interception. Record model, OS version, browser version, installed app or tab, build, date and tester. Mark each result Pass, Fail, Unsupported or Untested. Record a working fallback for each unsupported feature. Attach the pedal tester’s detected key and observed action to each failure.

| Scenario                                                                 | Android tablet | iPad     |
| ------------------------------------------------------------------------ | -------------- | -------- |
| Device and software details                                              | Pending        | Pending  |
| Stage Readiness Check (8/8 indicators + iPad backup migration)           | Untested       | Untested |
| Mode 1, Page Up and Page Down (Primary)                                  | Untested       | Untested |
| Mode 3, vertical arrows (Preferred alternative)                          | Untested       | Untested |
| Mode 2, horizontal arrows or Q and E                                     | Untested       | Untested |
| Mode 5, Space and Enter (check accidental button activation)             | Untested       | Untested |
| Mode 4, media track controls (OS interception check)                     | Untested       | Untested |
| Universal Auto, modes 1–4                                                | Untested       | Untested |
| Long press, standby wake chord and Bluetooth reconnect                   | Untested       | Untested |
| Offline full set in installed Home Screen app                            | Untested       | Untested |
| Fullscreen / standalone / browser fallback & orientation                 | Untested       | Untested |
| Interruptions (notifications, app switch, lock/unlock, wake lock revoke) | Untested       | Untested |
| Interrupted session and spare tablet restore                             | Untested       | Untested |
| Upgrade between sets                                                     | Untested       | Untested |

1. Install online and let the cache finish. Close the app. Disable networking while keeping Bluetooth available. Reopen, select the intended gig and play through the complete set with a working profile on each tablet.
2. With the pulse and scrolling active, alternate taps and 500 ms holds. Expect one assigned action per press. Check the two-tap guard, instant advance and stop modes. Try closing Settings during key capture. The first subsequent press must work.
3. Wake the pedal with both switches after standby. Expect no page turn, including with holds off. Disconnect, reconnect and verify a deliberate press. Check supported profiles and record unavailable keys. Repeat critical controls in a browser tab.
4. Rotate the screen during auto-scroll. Check manual touch interruption, hidden drop markers, fullscreen (`Immersive`, `Standalone`, and `Browser` states), incoming notification banners, app switching, screen lock/unlock, wake lock revocation, and Android system navigation reappearing. Use the visible Exit button if Escape leaves fullscreen only. For a four-minute scrollable chart at 1×, expect the bottom near 3:24 on both layouts.
5. Interrupt song 12 halfway through a long enough set, with temporary transpose +2, capo 3 and speed 1.2×. Reopen offline. Resume should return near the last saved position with scrolling paused. Confirm no master or gig edits. Repeat with a changed or removed chart and verify that the app offers a choice. Exit normally and verify the offer disappears.
6. Restore a personal backup on a spare device. Review matching starter songs, select preference recovery and verify the charts, pedal settings and fonts. Check that sharing a band pack leaves device preferences private.
7. With a previous build open, make the next build available at the same origin. Check that the active chart stays visible. Close all app windows between sets, reopen online and verify the new build and retained data. Repeat the offline start.

Hold the release if there is a wrong chart, unexplained missed or duplicate pedal action, lost edit, incomplete restore or failed upgrade. Keep the known working build available until both platforms pass.
