# streamdock-gcal Design

## Intent & Why

Keep your next Google Calendar meeting visible at a glance on a programmable LCD deck (VSD Craft / StreamDock, Elgato Stream Deck, OpenDeck), with a live countdown, a 30-second pre-meeting flash so you don't lose track of time while coding, single-tap join for Google Meet or Zoom, and double-tap browsing of the rest of today's schedule.

## Goals

- Show the next upcoming (or currently active) Google Calendar meeting on a deck key with a live countdown (`2h 15m`, `14m`, `45s`, `LIVE`).
- **Single tap** opens the meeting's video conferencing link (Google Meet or Zoom, falling back to the Google Calendar event HTML link if none exists) in the default browser / native handler.
- **Double tap** cycles through the remaining meetings of the day (`2/5`, `3/5`, …) and automatically returns to the next/current meeting after ~10s of inactivity.
- **30-second pre-meeting flash**: starting 30 seconds before a meeting starts, alternate the tile between normal and high-contrast alert states at ~1 Hz until the user taps the key (or the meeting starts).
- Authenticate directly with the Google Calendar API via OAuth 2.0 (supporting work Google Workspace accounts, native `hangoutLink`/`conferenceData`, and RSVP status filtering).
- Match `streamdock-herdr`'s `.sdPlugin` architecture (Node 20, `ws`, SVG tile rendering, Property Inspector, browser preview server, static preview generator, interactive landing page in `site/`, and cross-platform install script).

## Non-Goals

- Creating, editing, declining, or RSVPing to calendar events from the deck.
- Multi-account OAuth aggregation in v1 (one Google account; multiple calendars within that account can be selected if needed).
- Push notifications / webhooks from Google Calendar (60s REST polling + 1s local tick is sufficient).
- Bundling a shared/verified Google OAuth app (each user supplies their own Google Cloud Desktop OAuth client).
- Oh My Pi (`omp`) integration (explicitly dropped).

## Anti-Goals

- **Stale or stuck key state**: double-tapping to check a 4pm meeting must not leave the key stuck on 4pm when an 11am meeting starts.
- **API rate-limit hammering**: countdown updates and flashing must tick locally every 1s without hitting Google's API more than once per minute (plus explicit refresh on wake/auth/settings change).
- **Declined or all-day noise**: all-day events (`start.date` without `dateTime`), declined events (`responseStatus === 'declined'`), and cancelled events must not crowd out real meetings or trigger 30s flashes.
- **Secret leakage**: OAuth tokens and client secrets must live outside the repo (`~/.config/streamdock-gcal/` with `0600` permissions), never committed or logged.

## Constraints

- **Target repo**: standalone sibling repository at `~/Code/streamdock-gcal`, bundle UUID `cc.femto.streamdock.gcal.sdPlugin`.
- **Runtime**: Node.js 20+ (matches StreamDock / Elgato `Nodejs.Version: "20"`). Only runtime dependency is `ws`; use Node built-ins (`fetch`, `node:http`, `node:crypto`, `node:child_process`, `node:fs`) for OAuth, Calendar API, and URL launching.
- **Host compatibility**: VSD Craft / StreamDock (macOS & Windows), Elgato Stream Deck 6.5+ (macOS & Windows), and OpenDeck (Linux, macOS, Windows).
- **SVG rendering**: 144×144 SVG keys sent via `setImage` (`data:image/svg+xml;base64,...`), with render-key deduplication so unchanged frames aren't resent over WebSocket.

## Approaches Considered

1. **Self-contained Node `.sdPlugin` with built-in OAuth 2.0 loopback *(selected)***
   - Uses Node 20 `fetch` + `http` + PKCE. User enters their Google Cloud Desktop OAuth Client ID & Secret once (via Property Inspector or `npm run auth`), clicks "Sign in with Google", completes consent in the browser against a temporary `127.0.0.1:<ephemeralPort>` loopback server, and persists tokens in `~/.config/streamdock-gcal/tokens.json` (`0600`).
   - Polls Google Calendar REST API (`events.list`) every 60s; ticks countdown and flash locally every 1s.
   - *Why selected:* Zero external CLI dependencies, cross-platform, native access to `hangoutLink`, `conferenceData`, and attendee `responseStatus`, and matches `streamdock-herdr`'s architecture.
2. **Shell out to an external Calendar CLI (`gcalcli` / `gog`)**
   - Mirrors `streamdock-herdr`'s `execFile` pattern.
   - *Rejected:* Adds Python/Go runtime dependencies, still requires a personal Google Cloud OAuth client, and parsing Meet/Zoom links from CLI text output is brittle.
3. **Pre-baked shared Google OAuth app**
   - Ship a shared Client ID so users never touch Google Cloud Console.
   - *Rejected:* `calendar.readonly` is a Google sensitive scope; unverified apps are capped at 100 test users and frequently blocked by Google Workspace admins.

## Decisions Made

### User-Confirmed Behavior & Product Shape
- **Primary action**: `GCal Next Meeting` (`cc.femto.streamdock.gcal.next`) showing next/current meeting + live countdown.
- **Single tap**: opens the displayed meeting's Google Meet or Zoom URL (fallback: event's `htmlLink` in Google Calendar). If currently flashing, tapping also acknowledges/silences the flash for that meeting.
- **Double tap** (using the same 300ms double-press detection window as `streamdock-herdr`'s overflow cycler): cycles forward through today's remaining meetings (`index = (index + 1) % meetings.length`).
- **Auto-return from cycling** *(proposed & confirmed)*: after 10 seconds with no tap, reset the cycle index back to `0` (the next/current meeting).
- **30-second pre-meeting flash**: when `0 < startsInMs <= 30_000` (and not yet dismissed by tap), toggle flash phase every 1 second between normal and high-contrast alert rendering.
- **In-progress (`LIVE`) meetings** *(proposed & confirmed)*: keep an active meeting at index `0` as `LIVE` while it is in progress so a late single tap still joins it, while double-tap lets you peek at the next meeting. (Exact handoff rule below.)
- **Auth**: Google Calendar API OAuth 2.0 (`https://www.googleapis.com/auth/calendar.readonly` scope).

### Concrete Contracts & Proposals (Our Calls)
- **Meeting link extraction priority**:
  1. `event.conferenceData?.entryPoints` where `entryPointType === 'video'` (covers native Google Meet and Zoom add-on).
  2. `event.hangoutLink`.
  3. First Zoom (`https://*.zoom.us/j/...`, `https://*.zoom.us/my/...`) or Google Meet (`https://meet.google.com/...`) URL matched in `event.location` or `event.description`.
  4. Fallback: `event.htmlLink`.
  - Detect provider badge (`Meet`, `Zoom`, or `Cal`) from the chosen URL.
- **Event filtering & time zone** *(our call)*:
  - Use the host machine's local time zone to define "today" (`23:59:59.999` local time) and compare event start/end timestamps in UTC epoch milliseconds.
  - Query `singleEvents=true&orderBy=startTime` from `now - 4h` (to catch long in-progress meetings) through end of the host machine's local day.
  - Exclude `status === 'cancelled'`, all-day events (`!start.dateTime`), and events where the authenticated user's attendee entry (`self === true`) has `responseStatus === 'declined'`.
  - Exclude events that have already ended (`endTime <= now`).
- **In-progress handoff rule** *(our call)*: an active (`LIVE`) meeting stays at index `0` until either (a) it ends (`now >= endTime`), or (b) another meeting starts within 5 minutes (`0 < nextStart - now <= 5 * 60_000`), at which point the upcoming meeting takes index `0` so back-to-back or overlapping meetings always get their 5-minute warning and 30-second flash.
- **URL opening**: cross-platform via `open <url>` (macOS), `cmd /c start "" <url>` (Windows), `xdg-open <url>` (Linux), validating that the URL starts with `https://` or `http://` before exec.
- **OAuth & token storage**:
  - Store credentials & tokens in `~/.config/streamdock-gcal/auth.json` (mode `0600`), containing `{ clientId, clientSecret, accessToken, refreshToken, expiryDate }`.
  - Support both Property Inspector sign-in (plugin sends `openUrl` to StreamDock host or spawns local loopback server and opens browser) and a standalone `npm run auth` CLI helper for headless/quick setup.
  - Refresh expired access tokens automatically before API calls; on `invalid_grant` / revoked token, surface a clean `AUTH` state on the tile so the user knows to re-authenticate.
- **Tile visual states & styles**:
  - States: `UPCOMING` (>5m away), `SOON` (30s–5m away, subtle warning tint), `FLASH` (≤30s away, alternates normal/alert at 1 Hz), `LIVE` (in progress), `CYCLED` (showing `2/5` badge + start clock time), `CLEAR` (no more meetings today), `AUTH` (not signed in / token expired), `OFFLINE` (API/network error).
  - Reuse `streamdock-herdr`'s 6 tile styles (`herdr`, `flood`, `pop`, `cockpit`, `crt`, `neon`) selectable in the Property Inspector so calendar keys match Herdr agent keys on the same deck.
- **Local preview, landing page & testing**:
  - Include `npm run preview` (local browser preview server with mock & live modes, mirroring `streamdock-herdr/scripts/preview-server.js`) so countdown, 30s flash, single-tap, and double-tap can be verified without physical hardware, plus `scripts/generate-preview.js` for a standalone mock `preview.html`.
  - Include a landing page in `site/` (mirroring `streamdock-herdr/site/` with `index.html`, `styles.css`, `app.js`, `deck3d.js`, `render.esm.js`, `install-data.js`, `favicon.svg`, `netlify.toml`, and `scripts/sync-site-render.js` + `scripts/generate-hero.js`) showcasing the interactive 3D/flat deck preview, style switcher, simulated countdown/flash/double-tap, and install guide.
  - Include `scripts/install.sh` supporting `vsdcraft` (default on macOS), `elgato`, `opendeck` (`~/.config/opendeck/plugins/` on Linux, `~/Library/Application Support/opendeck/plugins/` on macOS), and `all` (all targets applicable to the current OS), matching `streamdock-herdr`.

## What's Left to the Builder

- Exact SVG typography, color tokens, and layout coordinates for each of the 6 tile styles (following `streamdock-herdr/cc.femto.streamdock.herdr.sdPlugin/plugin/render.js` as visual reference).
- Exact Property Inspector HTML/CSS layout (Client ID/Secret fields, Sign in / Sign out button, Calendar ID field defaulting to `primary`, tile style selector, status indicator).
- Optional secondary actions if trivially supported (e.g., `calendarId` per key or multi-slot `slot` action) — keep the primary `cc.femto.streamdock.gcal.next` action first-class and self-contained.
- Unit tests (Vitest, matching `streamdock-herdr`) covering event filtering, link extraction, countdown formatting, in-progress handoff, 30s flash/dismissal, double-tap cycling + 10s auto-return, and OAuth token refresh.
- Step-by-step Google Cloud OAuth setup instructions in `README.md`.
