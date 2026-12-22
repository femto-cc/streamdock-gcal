#!/usr/bin/env node
const http = require('node:http');
const { ensureValidAccessToken } = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/auth');
const {
  fetchTodayMeetings,
  openMeetingUrl,
} = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/gcal');
const { computeTileState } = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/meetings');
const {
  DEFAULT_STYLE,
  VALID_STYLES,
  normalizeStyle,
  renderTileSvg,
} = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/render');

const PORT = Number(process.env.PORT || 4848);
const FORCE_MOCK = process.argv.includes('--mock');

function buildMockMeetings(baseNow) {
  return [
    {
      id: 'mock-1',
      title: 'Design Review',
      startMs: baseNow + 45_000,
      endMs: baseNow + 30 * 60_000,
      url: 'https://meet.google.com/abc-defg-hij',
      provider: 'Meet',
    },
    {
      id: 'mock-2',
      title: '1:1 w/ Alex',
      startMs: baseNow + 90 * 60_000,
      endMs: baseNow + 120 * 60_000,
      url: 'https://us02web.zoom.us/j/9988776655',
      provider: 'Zoom',
    },
    {
      id: 'mock-3',
      title: 'Sprint Planning',
      startMs: baseNow + 180 * 60_000,
      endMs: baseNow + 240 * 60_000,
      url: 'https://meet.google.com/xyz-abcd-efg',
      provider: 'Meet',
    },
    {
      id: 'mock-4',
      title: 'Deploy Sync',
      startMs: baseNow + 300 * 60_000,
      endMs: baseNow + 330 * 60_000,
      url: 'https://calendar.google.com/calendar/event?eid=demo4',
      provider: 'Cal',
    },
  ];
}

let mockBaseNow = Date.now();
let cachedLiveMeetings = null;
let liveMode = false;
let lastPollAt = 0;

async function getMeetings() {
  if (FORCE_MOCK) {
    liveMode = false;
    return buildMockMeetings(mockBaseNow);
  }
  const now = Date.now();
  if (cachedLiveMeetings && now - lastPollAt < 30_000) {
    return cachedLiveMeetings;
  }
  try {
    const { accessToken } = await ensureValidAccessToken();
    cachedLiveMeetings = await fetchTodayMeetings({ accessToken, nowMs: now });
    liveMode = true;
    lastPollAt = now;
    return cachedLiveMeetings;
  } catch {
    liveMode = false;
    return buildMockMeetings(mockBaseNow);
  }
}

const HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>StreamDock GCal — Live Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #090D16;
      color: #E2E8F0;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      display: grid;
      place-items: center;
      padding: 24px;
    }
    .panel {
      width: min(760px, 100%);
      background: #0F172A;
      border: 1px solid #1E293B;
      border-radius: 20px;
      padding: 24px;
    }
    h1 { margin: 0 0 6px; font-size: 20px; }
    .sub { color: #94A3B8; font-size: 13px; margin: 0 0 18px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
    button, select {
      background: #1E293B;
      color: #F8FAFC;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 8px 12px;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    button:hover { border-color: #38BDF8; }
    .deck {
      display: flex;
      gap: 20px;
      align-items: center;
      flex-wrap: wrap;
      background: #020617;
      border: 1px solid #1E293B;
      border-radius: 16px;
      padding: 24px;
    }
    .key-btn {
      width: 144px;
      height: 144px;
      padding: 0;
      border: 2px solid #334155;
      border-radius: 18px;
      background: transparent;
      overflow: hidden;
      cursor: pointer;
      transition: transform 90ms ease;
    }
    .key-btn:active { transform: scale(0.96); }
    .meta { flex: 1; min-width: 240px; font-size: 12px; color: #94A3B8; line-height: 1.7; }
    .toast {
      margin-top: 14px;
      padding: 10px 12px;
      border-radius: 8px;
      background: #1E293B;
      color: #38BDF8;
      font-size: 12px;
      min-height: 38px;
    }
  </style>
</head>
<body>
  <div class="panel">
    <h1>StreamDock GCal Preview</h1>
    <p class="sub" id="modeLabel">Loading...</p>
    <div class="controls">
      <select id="styleSelect">
        ${VALID_STYLES.map((s) => `<option value="${s}">${s}</option>`).join('')}
      </select>
      <button id="flashBtn" type="button">Jump to T-35s (test flash)</button>
      <button id="liveBtn" type="button">Jump to LIVE</button>
      <button id="cycleBtn" type="button">Simulate double-tap</button>
    </div>
    <div class="deck">
      <button id="keyBtn" class="key-btn" type="button" title="Single tap: join · Double tap: cycle"></button>
      <div class="meta">
        <div><strong>Single tap</strong>: open Meet/Zoom URL + silence 30s flash</div>
        <div><strong>Double tap</strong> (within 300ms): cycle today's remaining meetings</div>
        <div><strong>Auto-return</strong>: snaps back to next meeting after 10s</div>
        <div id="stateInfo"></div>
      </div>
    </div>
    <div id="toast" class="toast">Click the key once to join, or double-click to cycle meetings.</div>
  </div>
  <script>
    let style = '${DEFAULT_STYLE}';
    let cycleIndex = 0;
    let flashPhase = false;
    let dismissedIds = [];
    let pendingTap = null;
    let cycleReset = null;
    let lastState = null;

    const keyBtn = document.getElementById('keyBtn');
    const styleSelect = document.getElementById('styleSelect');
    const toastEl = document.getElementById('toast');
    const modeLabel = document.getElementById('modeLabel');
    const stateInfo = document.getElementById('stateInfo');

    async function refresh() {
      const qs = new URLSearchParams({
        style,
        cycleIndex: String(cycleIndex),
        flashPhase: flashPhase ? '1' : '0',
        dismissed: dismissedIds.join(','),
      });
      const res = await fetch('/api/tile?' + qs.toString());
      const data = await res.json();
      lastState = data;
      keyBtn.innerHTML = data.svg;
      modeLabel.textContent = data.liveMode
        ? 'Connected to live Google Calendar'
        : 'Mock schedule mode (run npm run auth to preview your real calendar)';
      stateInfo.textContent = 'Mode: ' + data.state.mode + ' · Meetings remaining: ' + data.state.totalCount;
    }

    function scheduleReset() {
      clearTimeout(cycleReset);
      cycleReset = setTimeout(() => {
        cycleIndex = 0;
        refresh();
      }, 10000);
    }

    async function singleTap() {
      if (!lastState?.state?.meeting) return;
      const m = lastState.state.meeting;
      if (lastState.state.mode === 'FLASH' && !dismissedIds.includes(m.id)) {
        dismissedIds.push(m.id);
      }
      toastEl.textContent = 'Single tap → would open ' + (m.url || 'no URL');
      if (lastState.liveMode && m.url) {
        await fetch('/api/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: m.url }),
        });
      }
      refresh();
    }

    function doubleTap() {
      const total = lastState?.state?.totalCount || 0;
      if (total <= 1) return;
      cycleIndex = (cycleIndex + 1) % total;
      if (cycleIndex > 0) scheduleReset();
      else clearTimeout(cycleReset);
      toastEl.textContent = 'Double tap → cycled to meeting ' + (cycleIndex + 1) + '/' + total;
      refresh();
    }

    keyBtn.addEventListener('click', () => {
      if (pendingTap) {
        clearTimeout(pendingTap);
        pendingTap = null;
        doubleTap();
        return;
      }
      pendingTap = setTimeout(() => {
        pendingTap = null;
        singleTap();
      }, 300);
    });

    styleSelect.addEventListener('change', () => {
      style = styleSelect.value;
      refresh();
    });

    document.getElementById('flashBtn').addEventListener('click', async () => {
      dismissedIds = [];
      cycleIndex = 0;
      await fetch('/api/mock-jump?offsetSec=35', { method: 'POST' });
      toastEl.textContent = 'Jumped mock clock to T-35s — watch the 30s flash trigger in 5s.';
      refresh();
    });

    document.getElementById('liveBtn').addEventListener('click', async () => {
      dismissedIds = [];
      cycleIndex = 0;
      await fetch('/api/mock-jump?offsetSec=-60', { method: 'POST' });
      toastEl.textContent = 'Jumped mock clock into an active LIVE meeting.';
      refresh();
    });

    document.getElementById('cycleBtn').addEventListener('click', doubleTap);

    refresh();
    setInterval(() => {
      flashPhase = !flashPhase;
      refresh();
    }, 1000);
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/tile') {
    const style = normalizeStyle(url.searchParams.get('style') || DEFAULT_STYLE);
    const cycleIndex = Number(url.searchParams.get('cycleIndex') || 0);
    const flashPhase = url.searchParams.get('flashPhase') === '1';
    const dismissed = new Set(
      String(url.searchParams.get('dismissed') || '')
        .split(',')
        .filter(Boolean),
    );
    const meetings = await getMeetings();
    const state = computeTileState(meetings, {
      nowMs: Date.now(),
      cycleIndex,
      flashPhase,
      dismissedIds: dismissed,
      authStatus: 'ok',
    });
    const svg = renderTileSvg(state, style);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ liveMode, state, svg }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/mock-jump') {
    const offsetSec = Number(url.searchParams.get('offsetSec') || 35);
    mockBaseNow = Date.now() - (45 - offsetSec) * 1000;
    cachedLiveMeetings = null;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/open') {
    const origin = req.headers.origin;
    if (origin && origin !== `http://127.0.0.1:${PORT}` && origin !== `http://localhost:${PORT}`) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden origin' }));
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { url: targetUrl } = JSON.parse(body || '{}');
      await openMeetingUrl(targetUrl);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`StreamDock GCal preview running at http://127.0.0.1:${PORT}`);
});
