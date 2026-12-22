#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'cc.femto.streamdock.gcal.sdPlugin', 'plugin', 'render.js');
const DEST = path.join(ROOT, 'site', 'render.esm.js');

const raw = fs.readFileSync(SRC, 'utf8');

const browserSafe = raw
  .replace(
    /return `data:image\/svg\+xml;base64,\$\{Buffer\.from\(svg, 'utf8'\)\.toString\('base64'\)\}`;/g,
    ['return `data:image/svg+xml;charset=utf-8,$', '{encodeURIComponent(svg)}`;'].join(''),
  )
  .replace(/module\.exports\s*=\s*\{([\s\S]*?)\};/, 'export {$1};');

const banner =
  '// Generated from cc.femto.streamdock.gcal.sdPlugin/plugin/render.js via scripts/sync-site-render.js\n';

fs.mkdirSync(path.dirname(DEST), { recursive: true });
fs.writeFileSync(DEST, `${banner}${browserSafe}`, 'utf8');
console.log(`Synced ${path.relative(ROOT, DEST)}`);
