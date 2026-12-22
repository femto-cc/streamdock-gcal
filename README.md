# streamdock-gcal

![StreamDock GCal tile styles](docs/hero-preview.svg)

A `.sdPlugin` (`cc.femto.streamdock.gcal.sdPlugin`) that puts your next Google Calendar meeting on programmable LCD keys with a live countdown, 30-second pre-meeting flash, one-tap Google Meet / Zoom join, and double-tap cycling through the rest of your day.

## Supported devices and hosts

- VSD Craft and StreamDock on macOS and Windows (Mirabox / VSDinside / TreasLin / Ajazz / FHOOU `.sdPlugin` decks)
- Elgato Stream Deck 6.5+ on macOS and Windows
- OpenDeck on Linux, macOS, and Windows

## What it does

- Polls Google Calendar REST API (`events.list`) every 60 seconds and ticks countdowns locally every 1 second.
- Excludes all-day, cancelled, ended, and declined (`responseStatus: declined`) events.
- **Single tap**: opens the meeting's Google Meet or Zoom URL directly (falling back to the Google Calendar event link) and silences any active 30-second flash.
- **Double tap** (within 300ms): cycles through today's remaining meetings (`2/5`, `3/5`, ...) and automatically returns to your next meeting after 10 seconds of inactivity.
- **30-second pre-meeting flash**: alternates between normal and high-contrast alert frames at 1 Hz starting 30 seconds before start time.
- **In-progress handoff**: keeps an active meeting `LIVE` on the key until it ends or another meeting starts within 5 minutes.
- **6 built-in tile styles**: `Herdr`, `Flood`, `Pop`, `Cockpit`, `CRT`, and `Neon` — switchable from the Property Inspector.

## Google Calendar OAuth setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or pick a project.
2. Enable the **Google Calendar API** under *APIs & Services -> Library*.
3. Under *APIs & Services -> Credentials*, create an **OAuth client ID** of type **Desktop app**.
4. Sign in either from the terminal:

```bash
npm run auth
```

or by pasting your Client ID and Client Secret into the key's Property Inspector and clicking **Sign in with Google**.

Tokens are stored locally at `~/.config/streamdock-gcal/auth.json` with `0600` permissions.

## Install

```bash
# macOS — VSD Craft (default)
npm run install-plugin

# macOS — Elgato Stream Deck
bash scripts/install.sh elgato

# Linux or macOS — OpenDeck
bash scripts/install.sh opendeck

# All applicable hosts on current OS
bash scripts/install.sh all
```

Restart your deck host, find **Google Calendar -> GCal Next Meeting**, and drag it onto a key.

## Preview without hardware

```bash
npm run preview
# or mock mode without OAuth:
node scripts/preview-server.js --mock
```

Generate a standalone static tile matrix (`preview.html`):

```bash
node scripts/generate-preview.js
open preview.html
```

## Tests & lint

```bash
npm run sync:site
npm test
npm run lint
```
