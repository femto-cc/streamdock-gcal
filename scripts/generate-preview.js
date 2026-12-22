#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const {
  VALID_STYLES,
  renderTileSvg,
} = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/render');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'preview.html');

const sampleStates = [
  {
    label: 'UPCOMING (14m)',
    state: {
      mode: 'UPCOMING',
      meeting: { id: '1', title: 'Design Review', provider: 'Meet' },
      countdownText: '14m',
      startTimeText: '11:00',
      cycleLabel: '',
      flashAlert: false,
    },
  },
  {
    label: 'SOON (2m)',
    state: {
      mode: 'SOON',
      meeting: { id: '2', title: 'Architecture Sync', provider: 'Zoom' },
      countdownText: '2m',
      startTimeText: '11:30',
      cycleLabel: '',
      flashAlert: false,
    },
  },
  {
    label: 'FLASH (T-18s alert)',
    state: {
      mode: 'FLASH',
      meeting: { id: '3', title: 'Design Review', provider: 'Meet' },
      countdownText: '18s',
      startTimeText: '11:00',
      cycleLabel: '',
      flashAlert: true,
    },
  },
  {
    label: 'LIVE',
    state: {
      mode: 'LIVE',
      meeting: { id: '4', title: 'Daily Standup', provider: 'Zoom' },
      countdownText: 'LIVE',
      startTimeText: '10:00',
      cycleLabel: '',
      flashAlert: false,
    },
  },
  {
    label: 'CYCLED (2/5)',
    state: {
      mode: 'CYCLED',
      meeting: { id: '5', title: '1:1 w/ Alex', provider: 'Zoom' },
      countdownText: '2h 15m',
      startTimeText: '14:30',
      cycleLabel: '2/5',
      flashAlert: false,
    },
  },
  {
    label: 'CLEAR',
    state: {
      mode: 'CLEAR',
      meeting: null,
      countdownText: 'CLEAR',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
    },
  },
];

const rows = VALID_STYLES.map((style) => {
  const cells = sampleStates
    .map(
      ({ label, state }) => `
      <div class="tile">
        ${renderTileSvg(state, style)}
        <span>${label}</span>
      </div>`,
    )
    .join('');
  return `<section><h2>${style.toUpperCase()}</h2><div class="grid">${cells}</div></section>`;
}).join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>StreamDock GCal — Tile Matrix</title>
  <style>
    body { margin: 0; padding: 32px; background: #090D16; color: #E2E8F0; font-family: ui-monospace, monospace; }
    h1 { margin: 0 0 24px; font-size: 22px; }
    h2 { margin: 28px 0 12px; font-size: 14px; color: #94A3B8; letter-spacing: 0.08em; }
    .grid { display: flex; flex-wrap: wrap; gap: 16px; }
    .tile { display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .tile span { font-size: 11px; color: #94A3B8; }
  </style>
</head>
<body>
  <h1>StreamDock GCal — All 6 Tile Styles</h1>
  ${rows}
</body>
</html>`;

fs.writeFileSync(OUT, html, 'utf8');
console.log(`Generated ${path.relative(ROOT, OUT)}`);
