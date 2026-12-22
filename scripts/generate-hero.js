#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const {
  VALID_STYLES,
  renderTileSvg,
} = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/render');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'hero-preview.svg');

const states = [
  {
    mode: 'UPCOMING',
    meeting: { id: '1', title: 'Design Review', provider: 'Meet' },
    countdownText: '14m',
    startTimeText: '11:00',
    cycleLabel: '',
    flashAlert: false,
  },
  {
    mode: 'FLASH',
    meeting: { id: '2', title: 'Sprint Sync', provider: 'Zoom' },
    countdownText: '18s',
    startTimeText: '11:30',
    cycleLabel: '',
    flashAlert: true,
  },
  {
    mode: 'LIVE',
    meeting: { id: '3', title: 'Standup', provider: 'Meet' },
    countdownText: 'LIVE',
    startTimeText: '10:00',
    cycleLabel: '',
    flashAlert: false,
  },
  {
    mode: 'SOON',
    meeting: { id: '4', title: 'Arch Review', provider: 'Zoom' },
    countdownText: '3m',
    startTimeText: '13:00',
    cycleLabel: '',
    flashAlert: false,
  },
  {
    mode: 'CYCLED',
    meeting: { id: '5', title: '1:1 w/ Alex', provider: 'Zoom' },
    countdownText: '2h',
    startTimeText: '14:30',
    cycleLabel: '2/5',
    flashAlert: false,
  },
  {
    mode: 'CLEAR',
    meeting: null,
    countdownText: 'CLEAR',
    startTimeText: '',
    cycleLabel: '',
    flashAlert: false,
  },
];

const tileSize = 128;
const gap = 16;
const pad = 24;
const width = pad * 2 + VALID_STYLES.length * tileSize + (VALID_STYLES.length - 1) * gap;
const height = pad * 2 + tileSize + 28;

const tiles = VALID_STYLES.map((style, i) => {
  const x = pad + i * (tileSize + gap);
  const inner = renderTileSvg(states[i], style)
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>$/, '');
  return `<g transform="translate(${x}, ${pad}) scale(${(tileSize / 144).toFixed(4)})">${inner}</g>
  <text x="${x + tileSize / 2}" y="${pad + tileSize + 22}" text-anchor="middle" fill="#94A3B8" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" font-weight="700">${style.toUpperCase()}</text>`;
}).join('\n');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect width="${width}" height="${height}" rx="20" fill="#090D16"/>
  ${tiles}
</svg>\n`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, svg, 'utf8');
console.log(`Generated ${path.relative(ROOT, OUT)}`);
