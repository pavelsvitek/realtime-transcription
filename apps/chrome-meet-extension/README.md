# Amie for meetings

Multi-portal Chromium extension (Chrome and Brave) for speaker tracking, mic mute syncing, and automatic call-end stopping in Amie. The extension reads who is speaking from supported browser meeting portals and streams those remote display names and lifecycle events to Amie over a loopback WebSocket (`speakers::meet_bridge`). Native desktop apps (Zoom, Teams, Slack) still use macOS Accessibility.

## Supported portals

| Portal | Host matches | Frame mode | Speaking signal | Self detection | Mic mute | Call-end signal |
| --- | --- | --- | --- | --- | --- | --- |
| **Google Meet** | `https://meet.google.com/*` | `all_frames: false` | `[jsname="QgSmzd"]` class-token flicker + learned idle baseline | `(You)` / self-only tile icons / toolbar meter correlation | `data-is-muted` / English label fallback | `call_end` button click, post-call screen (`Rejoin` / `Return to home screen`), or 5s tile disappearance |
| **Cal.com Video / Daily.co** | `https://*.daily.co/*` | `all_frames: true` (runs inside Cal.com's cross-origin Daily Prebuilt iframe) | Primary: `div.tile div.mic > div.volume` (`style="transform: scaleY(...)"` ≥ `0.02`, 500ms hangover). Fallback: `div.tile > div.content > div.activeBorder` when no `.volume` nodes exist | `div.tile.local`, `video[data-local="true"]`, or `(You)` suffix | `div.tile.local div.mic.muted` + bottom-tray `Mute`/`Unmute` fallback | `Leave` tray button click, post-call screen (`You've left the call` / `Rejoin`), iframe unmount, or 5s call-root disappearance |

Amie Dev (`com.pavel.amie.dev`) and production Amie (`com.pavel.amie`, `/Applications/Amie.app`) both listen on `127.0.0.1`, ports `47821–47825`. Origin is any `chrome-extension://*` until a Chrome Web Store id is pinned — unpacked DEV extension ids change, so no Chrome Web Store developer account is required. The extension opens that socket only while at least one supported call is in progress. A lobby / haircheck tab stays disconnected.

## Installed Amie + unpacked DEV extension

Usual path while there is no Store listing: production Amie talks to the DEV (unpacked) extension. Localhost matches in the DEV build are fine for this.

1. Open installed Amie: `/Applications/Amie.app` (`com.pavel.amie`, from `pnpm -F amie tauri build`).
2. Confirm the log line `meet_bridge listening on ws://127.0.0.1:4782x` (Console.app, or `log stream --predicate 'process == "amie"'`).
3. Build the DEV extension: `pnpm -F chrome-meet-extension build` (not `--store` / `build:prod`).
4. Chrome or Brave → `chrome://extensions` → Developer mode → Load unpacked → select `apps/chrome-meet-extension/dist`.
5. Join a Google Meet or Cal.com Video call (the lobby / haircheck screen is not enough). Open the **Amie for meetings** popup: it should say **Connected**, with the Amie version and active portal (`Google Meet`, `Cal.com`, or `Daily`).
6. When someone else talks, the popup shows their display name. Your own tile is not listed as a remote speaker.
7. Leave the call: Amie receives an explicit `call: left (reason: "ended")` event, shows a brief countdown notice with a **Keep recording** button, and stops recording automatically after ~3 seconds (configurable in Settings).

## Local fake-call harness (no live account needed)

Requires the DEV build (`pnpm -F chrome-meet-extension build`, not `--store`):

```bash
pnpm -F chrome-meet-extension fake-calls
```

This serves both portals on `127.0.0.1:47921`:
- **Fake Google Meet:** `http://127.0.0.1:47921/abc-defg-hij`
- **Fake Cal.com / Daily:** `http://127.0.0.1:47921/daily/cal-test-room?embHref=https%3A%2F%2Fapp.cal.com%2Fvideo%2Ffake-cal-room`

1. Load unpacked `apps/chrome-meet-extension/dist`, then reload the fake tab if it was already open.
2. With Amie running, the popup says **Connected** and shows the active portal (`Google Meet` or `Cal.com`).
3. Toggle speakers (**Ada talks**, **Faiz talks**, **Pavel talks**), **Mute self**, Speaker/Grid layout (on fake Daily), and **Leave** to exercise speaker labelling, mute gating, and automatic call-end stopping end to end.

## Automatic call-end stopping

When a recording session in Amie has observed at least one live browser call tab and **all** browser call tabs leave:
- **Explicit leave (`reason: "ended"` or `"left"`):** Amie waits **3 seconds** (draining the final spoken words through ASR) and then automatically stops recording, finalizes the meeting, and runs auto-summary when eligible.
- **Tab close / reload / abrupt disconnect (`reason: "closed"` or stale heartbeat):** Amie waits **10 seconds** so hitting `Cmd+R` to refresh a glitchy call or a Chrome MV3 service-worker restart does not cut the recording short. Rejoining within the grace window immediately cancels auto-stop.
- **Safety guards:**
  - Recordings that never saw a browser call (e.g. in-person notes or Zoom/Teams/Slack calls) never auto-stop.
  - Closing 1 of 2 open browser call tabs does not stop until the last tab leaves.
  - While the countdown is visible, clicking **Keep recording** cancels auto-stop for the rest of that recording session.
  - Users can disable automatic stopping globally in **Settings → System access → Amie for meetings extension → Automatically stop recording when browser call ends** (persisted in `extension_settings.json`, default ON).
- **Flush guarantee:** The service worker delays WebSocket teardown by 200ms after sending `call: left` so the explicit leave frame is delivered to Amie instead of racing with TCP close.

## Implementation details & known risks (Cal.com / Daily.co)

The Cal.com / Daily portal (`src/content/portals/daily/`) was built from live DOM inspection of `app.cal.com/video/...` (`meetco.daily.co` Daily Prebuilt iframe). Key design choices and risks to watch when iterating:

1. **Speaking detection (`div.volume` primary + `div.activeBorder` fallback):**
   - **Choice:** Primary signal is `div.tile[id] div.mic div.volume`'s inline `style="transform: scaleY(<float>)"` (`VOLUME_THRESHOLD = 0.02`, `DAILY_HANGOVER_MS = 500`, `DAILY_HELD_MAX_MS = 1500`). Observed values on a live call were `0` (muted), `~0.0002–0.0003` (quiet mic floor), and `0.08–0.18+` (speech). Using `.volume` supports **simultaneous/overlapping remote speakers** and drops immediately when speech ends without waiting for Daily's gold active-speaker border to release.
   - **Fallback:** If Daily removes or hides `.volume` nodes (`hasVolumeMeters === false`), the detector automatically falls back to `div.tile[id] div.activeBorder` presence.
   - **Risks to monitor:**
     - Quiet microphones or heavy noise suppression could produce `scaleY` peaks below `0.02` (or loud background noise could exceed `0.02`). If labels miss soft speakers or false-trigger on room noise, tune `VOLUME_THRESHOLD` in `src/content/portals/daily/detector.ts` using a downloaded popup meter trace (`amie-meetings-trace.json`).
     - In backgrounded/occluded tabs, Chromium may throttle CSS animation/style updates on `.volume` (same risk as Google Meet).
     - Daily Prebuilt uses Next.js `styled-jsx` (`jsx-<hash>` classes). All selectors deliberately avoid `jsx-*` hashes and target semantic class names (`.call`, `.haircheck`, `.tile`, `.local`, `.noVideo`, `.tile-info`, `.mic`, `.muted`, `.volume`, `.name`, `.activeBorder`, `.participant-row`, `.robots-display-name`), which could still shift in a future Daily Prebuilt release.
2. **Speaker view duplicate tiles:**
   - In Speaker view (`div.speaker`), Daily renders the featured remote speaker in *two* `div.tile` nodes with the same session UUID `id` (`div.speaker > div.active` and `div.speaker > div.sidebar > div.participants`). `readDailyRoster` deduplicates by `id`.
3. **Self mic mute fallback:**
   - Primary check reads `div.tile.local div.mic.muted`. When self-view is hidden, it falls back to scanning tray buttons for `Mute` / `Unmute` labels while ignoring `"No mic"` and device-picker buttons. Because the initial DOM inspection ran in a device-less VM (which rendered `"No mic"`), verify the live tray button's `aria-label`/text in Brave on macOS if you regularly hide self-view.
4. **Large calls / off-screen tiles:**
   - Participants outside the visible grid may not have a `div.tile` unless the People sidebar is open (`div.participant-row`). If a remote speaker speaks while off-screen without a tile, Daily's Speaker view swaps them into `div.speaker > div.active > div.tile`, which the observer picks up immediately.
5. **Cross-origin iframe lifecycle (`all_frames: true`):**
   - Cal.com Video mounts Daily inside `https://meetco.daily.co/...`, so the manifest runs `content.js` with `all_frames: true` on `https://*.daily.co/*` (and `all_frames: false` on `https://meet.google.com/*`).
   - Service worker tabs are keyed by `${tabId}:${frameId}` (`wireTabKey`: `<instanceId>:<tabId>:<frameId>` for subframes) so reloading the Daily iframe inside the same Cal.com tab never collides with the parent frame.
   - If Cal.com switches to a custom Daily domain outside `*.daily.co`, add that host pattern to `scripts/portals-manifest.mjs` and `src/content/portals/daily/call.ts`.

## Adding a new call portal

1. Create `src/content/portals/<portal>/` implementing `CallPortal` (`src/content/portals/types.ts`): `matches`, `detectCall` (with optional `ended: true` for explicit hang-ups), `readRoster`, `speakingIds`, `readMicMuted`, `health`, and optional `leaveReasonOnUnload`.
2. Register the portal in `src/content/portals/registry.ts` and add its `PortalId` + display label in `src/protocol.ts` (and `formatPortalLabel` in `apps/amie/src/lib/transcript-types.ts`).
3. Add the portal's minimal host `matches` and `all_frames` flag to `PORTAL_MANIFEST_ENTRIES` in `scripts/portals-manifest.mjs`.
4. Add unit tests under `test/` and an optional DEV fake-call HTML harness.

## Chrome Web Store package

Production / Store builds omit `localhost` / `127.0.0.1` **content-script** matches (`host_permissions` still includes `http://127.0.0.1/*` so the service worker can open `meet_bridge`).

```bash
pnpm -F chrome-meet-extension pack:prod
```

Writes a gitignored zip at `apps/chrome-meet-extension/release/amie-for-meetings-v<version>.zip` with `manifest.json` at the zip root.

Related scripts:
- `pnpm -F chrome-meet-extension build` — DEV `dist/` (includes localhost matches)
- `pnpm -F chrome-meet-extension build:prod` — Store `dist/` only (`--store`)
- `pnpm -F chrome-meet-extension pack:prod` — Build Store `dist/` and zip it
- `pnpm -F chrome-meet-extension test` — Run all Vitest suites
- `pnpm -F chrome-meet-extension typecheck` — Strict TypeScript check
