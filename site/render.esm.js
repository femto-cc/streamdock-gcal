// Generated from cc.femto.streamdock.gcal.sdPlugin/plugin/render.js via scripts/sync-site-render.js
const VALID_STYLES = ['herdr', 'flood', 'pop', 'cockpit', 'crt', 'neon'];
const DEFAULT_STYLE = 'herdr';

const PROVIDER_COLORS = {
  Meet: '#22C55E',
  Zoom: '#3B82F6',
  Cal: '#94A3B8',
};

const STATE_ACCENTS = {
  UPCOMING: '#38BDF8',
  SOON: '#F59E0B',
  FLASH: '#EF4444',
  LIVE: '#22C55E',
  CYCLED: '#A78BFA',
  CLEAR: '#64748B',
  AUTH: '#F59E0B',
  OFFLINE: '#EF4444',
};

function normalizeStyle(style) {
  const s = String(style || '').toLowerCase();
  return VALID_STYLES.includes(s) ? s : DEFAULT_STYLE;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTitle(title, maxPerLine = 11) {
  const clean = String(title || 'Meeting')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return ['Meeting'];
  if (clean.length <= maxPerLine) return [clean];

  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  for (const word of words) {
    if (!cur) {
      if (word.length > maxPerLine) {
        lines.push(word.slice(0, maxPerLine));
        cur = word.slice(maxPerLine);
      } else {
        cur = word;
      }
    } else if (`${cur} ${word}`.length <= maxPerLine) {
      cur = `${cur} ${word}`;
    } else {
      lines.push(cur);
      cur = word;
    }
    if (lines.length === 2) break;
  }
  if (lines.length < 2 && cur) lines.push(cur);
  if (lines.length > 2) lines.length = 2;

  const joined = lines.join(' ');
  if (joined.length < clean.length || lines[lines.length - 1].length > maxPerLine) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxPerLine
        ? `${last.slice(0, maxPerLine - 1)}…`
        : `${last.slice(0, Math.max(1, maxPerLine - 1))}…`;
  }
  return lines;
}

function providerColor(provider) {
  return PROVIDER_COLORS[provider] || '#64748B';
}

function stateBadgeLabel(state) {
  if (state.mode === 'CYCLED') return state.cycleLabel || 'NEXT';
  if (state.mode === 'FLASH') return state.flashAlert ? 'JOIN NOW' : 'SOON';
  if (state.mode === 'LIVE') return 'LIVE';
  if (state.mode === 'SOON') return 'SOON';
  if (state.mode === 'UPCOMING') return 'NEXT';
  return state.mode;
}

function renderKey(tileState, style = DEFAULT_STYLE) {
  const st = normalizeStyle(style);
  const s = tileState || { mode: 'CLEAR' };
  return [
    st,
    s.mode || 'CLEAR',
    s.flashAlert ? '1' : '0',
    s.countdownText || '',
    s.startTimeText || '',
    s.cycleLabel || '',
    s.meeting?.id || '',
    s.meeting?.title || '',
    s.meeting?.provider || '',
  ].join('|');
}

function renderNonMeeting(state, style) {
  const accent = STATE_ACCENTS[state.mode] || '#64748B';
  const title =
    state.mode === 'AUTH' ? 'SIGN IN' : state.mode === 'OFFLINE' ? 'OFFLINE' : 'ALL CLEAR';
  const sub =
    state.mode === 'AUTH'
      ? 'OPEN SETTINGS'
      : state.mode === 'OFFLINE'
        ? 'CHECK NETWORK'
        : 'NO MEETINGS';
  const bg = style === 'crt' ? '#04110A' : style === 'neon' ? '#000000' : '#0B0F17';
  const border =
    style === 'neon'
      ? `<rect x="4" y="4" width="136" height="136" rx="14" fill="none" stroke="${accent}" stroke-width="3"/>`
      : '';
  const fg = style === 'crt' ? '#4ADE80' : '#F8FAFC';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  ${border}
  <circle cx="72" cy="44" r="10" fill="none" stroke="${accent}" stroke-width="3.5"/>
  <text x="72" y="84" text-anchor="middle" fill="${fg}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="18" font-weight="800">${escapeXml(title)}</text>
  <text x="72" y="108" text-anchor="middle" fill="${accent}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="700">${escapeXml(sub)}</text>
</svg>`;
}

function renderHerdr(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = STATE_ACCENTS[state.mode] || '#38BDF8';
  const bg = flash ? '#F97316' : '#090D16';
  const fg = flash ? '#090D16' : '#F8FAFC';
  const muted = flash ? '#1E293B' : '#94A3B8';
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 11);
  const yStart = lines.length === 1 ? 82 : 68;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="14" y="${yStart + i * 24}" fill="${fg}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="18" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join('');
  const provider = state.meeting?.provider || 'Cal';
  const pColor = flash ? '#090D16' : providerColor(provider);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  <circle cx="20" cy="24" r="6" fill="${flash ? '#090D16' : accent}"/>
  <text x="32" y="29" fill="${flash ? '#090D16' : accent}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" font-weight="800">${escapeXml(badge)}</text>
  <text x="132" y="29" text-anchor="end" fill="${fg}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="15" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <rect x="14" y="112" width="48" height="20" rx="6" fill="${flash ? '#090D16' : '#1E293B'}"/>
  <text x="38" y="126" text-anchor="middle" fill="${flash ? '#F97316' : pColor}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="800">${escapeXml(provider)}</text>
  <text x="132" y="126" text-anchor="end" fill="${muted}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" font-weight="700">${escapeXml(state.startTimeText)}</text>
</svg>`;
}

function renderFlood(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const themes = {
    UPCOMING: { bg: '#0C2438', accent: '#38BDF8', text: '#F0F9FF' },
    SOON: { bg: '#422006', accent: '#F59E0B', text: '#FEFCE8' },
    FLASH: flash
      ? { bg: '#EF4444', accent: '#FEF2F2', text: '#FFFFFF' }
      : { bg: '#450A0A', accent: '#EF4444', text: '#FEF2F2' },
    LIVE: { bg: '#052E16', accent: '#22C55E', text: '#F0FDF4' },
    CYCLED: { bg: '#2E1065', accent: '#A78BFA', text: '#F5F3FF' },
  };
  const t = themes[state.mode] || themes.UPCOMING;
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const yStart = lines.length === 1 ? 84 : 69;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 24}" text-anchor="middle" fill="${t.text}" font-family="system-ui, -apple-system, sans-serif" font-size="19" font-weight="800">${escapeXml(line)}</text>`,
    )
    .join('');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="12" y="12" width="66" height="24" rx="12" fill="${t.accent}"/>
  <text x="45" y="29" text-anchor="middle" fill="${flash ? '#450A0A' : '#090D16'}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="900">${escapeXml(badge)}</text>
  <text x="132" y="29" text-anchor="end" fill="${t.text}" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="72" y="130" text-anchor="middle" fill="${t.accent}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="800">${escapeXml(`${provider.toUpperCase()} · ${state.startTimeText}`)}</text>
</svg>`;
}

function renderPop(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const solid = flash || state.mode === 'LIVE' || state.mode === 'SOON' || state.mode === 'FLASH';
  const fillBg = flash
    ? '#EF4444'
    : state.mode === 'FLASH'
      ? '#F97316'
      : state.mode === 'SOON'
        ? '#F59E0B'
        : state.mode === 'LIVE'
          ? '#22C55E'
          : state.mode === 'CYCLED'
            ? '#1E1B4B'
            : '#111827';
  const fg = solid ? '#090D16' : '#E2E8F0';
  const sub = solid ? '#1F2937' : '#94A3B8';
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const yStart = lines.length === 1 ? 84 : 69;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 24}" text-anchor="middle" fill="${fg}" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="900">${escapeXml(line)}</text>`,
    )
    .join('');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${fillBg}"/>
  <text x="14" y="28" fill="${fg}" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="900">${escapeXml(badge)}</text>
  <text x="130" y="28" text-anchor="end" fill="${fg}" font-family="system-ui, -apple-system, sans-serif" font-size="17" font-weight="900">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="72" y="130" text-anchor="middle" fill="${sub}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="800">${escapeXml(`${provider} · ${state.startTimeText}`)}</text>
</svg>`;
}

function renderCockpit(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = STATE_ACCENTS[state.mode] || '#38BDF8';
  const bg = flash ? '#2A0A0A' : '#0D1117';
  const bar = flash ? '#FFFFFF' : accent;
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 11);
  const yStart = lines.length === 1 ? 84 : 70;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="14" y="${yStart + i * 22}" fill="#F1F5F9" font-family="ui-monospace, SFMono-Regular, monospace" font-size="17" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join('');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  <rect x="12" y="10" width="120" height="8" rx="4" fill="${bar}"/>
  <text x="14" y="36" fill="${accent}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="800">${escapeXml(badge)}</text>
  <text x="130" y="36" text-anchor="end" fill="#F8FAFC" font-family="ui-monospace, SFMono-Regular, monospace" font-size="15" font-weight="800">${escapeXml(rightText)}</text>
  <line x1="12" y1="45" x2="132" y2="45" stroke="#1E293B" stroke-width="1.5"/>
  ${titleEls}
  <text x="14" y="128" fill="${providerColor(provider)}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="800">${escapeXml(provider.toUpperCase())}</text>
  <text x="130" y="128" text-anchor="end" fill="#64748B" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="700">${escapeXml(state.startTimeText)}</text>
</svg>`;
}

function renderCrt(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const bg = flash ? '#22C55E' : '#031208';
  const fg = flash ? '#031208' : '#4ADE80';
  const dim = flash ? '#052E16' : '#15803D';
  const glyph =
    state.mode === 'FLASH'
      ? '[!!]'
      : state.mode === 'LIVE'
        ? '[>>]'
        : state.mode === 'SOON'
          ? '[!]'
          : state.mode === 'CYCLED'
            ? `[${state.cycleLabel || '++'}]`
            : '[--]';
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 11);
  const yStart = lines.length === 1 ? 82 : 68;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="14" y="${yStart + i * 22}" fill="${fg}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="16" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join('');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  <rect x="6" y="6" width="132" height="132" rx="11" fill="none" stroke="${dim}" stroke-width="2"/>
  <text x="14" y="28" fill="${fg}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" font-weight="800">${escapeXml(glyph)}</text>
  <text x="130" y="28" text-anchor="end" fill="${fg}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="15" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="14" y="126" fill="${dim}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="700">${escapeXml(`> ${provider} ${state.startTimeText}`)}</text>
</svg>`;
}

function renderNeon(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = flash ? '#FF2E63' : STATE_ACCENTS[state.mode] || '#38BDF8';
  const strokeWidth = flash ? 6 : 3;
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const yStart = lines.length === 1 ? 82 : 68;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 24}" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="800">${escapeXml(line)}</text>`,
    )
    .join('');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="#000000"/>
  <rect x="4" y="4" width="136" height="136" rx="13" fill="none" stroke="${accent}" stroke-width="${strokeWidth}"/>
  <text x="16" y="29" fill="${accent}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" font-weight="800">${escapeXml(badge)}</text>
  <text x="128" y="29" text-anchor="end" fill="#FFFFFF" font-family="ui-monospace, SFMono-Regular, monospace" font-size="15" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="72" y="126" text-anchor="middle" fill="${accent}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" font-weight="800">${escapeXml(`${provider.toUpperCase()} · ${state.startTimeText}`)}</text>
</svg>`;
}

function renderTileSvg(tileState, style = DEFAULT_STYLE) {
  const st = normalizeStyle(style);
  const s = tileState || { mode: 'CLEAR' };
  if (!s.meeting || s.mode === 'CLEAR' || s.mode === 'AUTH' || s.mode === 'OFFLINE') {
    return renderNonMeeting(s, st);
  }
  if (st === 'flood') return renderFlood(s);
  if (st === 'pop') return renderPop(s);
  if (st === 'cockpit') return renderCockpit(s);
  if (st === 'crt') return renderCrt(s);
  if (st === 'neon') return renderNeon(s);
  return renderHerdr(s);
}

function renderTileDataUri(tileState, style = DEFAULT_STYLE) {
  const svg = renderTileSvg(tileState, style);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export {
  DEFAULT_STYLE,
  escapeXml,
  normalizeStyle,
  renderKey,
  renderTileDataUri,
  renderTileSvg,
  VALID_STYLES,
  wrapTitle,
};
