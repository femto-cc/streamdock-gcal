// Generated from cc.femto.streamdock.gcal.sdPlugin/plugin/render.js via scripts/sync-site-render.js
const FONT_MONO = 'Menlo';
const FONT_SANS = 'Helvetica Neue';

const VALID_STYLES = ['herdr', 'signal', 'flood', 'minimal', 'pop', 'crt', 'neon'];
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
  CLEAR: '#2DD4BF',
  AUTH: '#F59E0B',
  OFFLINE: '#EF4444',
};

const NEON_ACCENTS = {
  UPCOMING: '#00D4FF',
  SOON: '#FFB800',
  FLASH: '#FF2E63',
  LIVE: '#00F5D4',
  CYCLED: '#C084FC',
  CLEAR: '#00F5D4',
  AUTH: '#FF6B00',
  OFFLINE: '#FF2E5B',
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

function fitFontSize(lines, baseSize, maxCharsBeforeShrink = 8, minSize = 17) {
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
  if (longest <= maxCharsBeforeShrink) return baseSize;
  const reduced = Math.round(baseSize * (maxCharsBeforeShrink / longest) * 1.08);
  return Math.max(minSize, Math.min(baseSize, reduced));
}

function providerColor(provider) {
  return PROVIDER_COLORS[provider] || '#94A3B8';
}

function stateBadgeLabel(state) {
  if (state.mode === 'CYCLED') return state.cycleLabel || 'NEXT';
  if (state.mode === 'FLASH') return state.flashAlert ? 'JOIN' : 'SOON';
  if (state.mode === 'LIVE') return 'LIVE';
  if (state.mode === 'SOON') return 'SOON';
  if (state.mode === 'UPCOMING') return 'NEXT';
  return state.mode;
}

function renderModeBadgeIcon(mode, color, cx, cy, s = 12, cutout = '#090D16') {
  if (mode === 'FLASH' || mode === 'SOON') {
    return `<g transform="translate(${cx},${cy})">
    <circle r="${s}" fill="${color}"/>
    <rect x="${(-s * 0.16).toFixed(1)}" y="${(-s * 0.56).toFixed(1)}" width="${(s * 0.32).toFixed(1)}" height="${(s * 0.68).toFixed(1)}" rx="${(s * 0.14).toFixed(1)}" fill="${cutout}"/>
    <circle cy="${(s * 0.42).toFixed(1)}" r="${(s * 0.18).toFixed(1)}" fill="${cutout}"/>
  </g>`;
  }
  if (mode === 'LIVE') {
    return `<g transform="translate(${cx},${cy})">
    <circle r="${s}" fill="${color}"/>
    <circle r="${(s * 0.4).toFixed(1)}" fill="${cutout}"/>
  </g>`;
  }
  const dr = (s * 0.16).toFixed(1);
  const dx = (s * 0.44).toFixed(1);
  return `<g transform="translate(${cx},${cy})">
    <circle r="${s}" fill="${color}"/>
    <circle cx="-${dx}" cy="0" r="${dr}" fill="${cutout}"/>
    <circle cx="0" cy="0" r="${dr}" fill="${cutout}"/>
    <circle cx="${dx}" cy="0" r="${dr}" fill="${cutout}"/>
  </g>`;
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
  const accent =
    style === 'neon'
      ? NEON_ACCENTS[state.mode] || '#00F5D4'
      : STATE_ACCENTS[state.mode] || '#64748B';
  const title =
    state.mode === 'AUTH' ? 'SIGN IN' : state.mode === 'OFFLINE' ? 'OFFLINE' : 'ALL CLEAR';
  const sub =
    state.mode === 'AUTH' ? 'SETTINGS' : state.mode === 'OFFLINE' ? 'NO NETWORK' : 'NO MEETINGS';
  const bg =
    style === 'crt'
      ? '#040905'
      : style === 'minimal'
        ? '#000000'
        : style === 'neon'
          ? '#05050A'
          : '#0A0B0F';
  const border =
    style === 'neon'
      ? `<rect x="5" y="5" width="134" height="134" rx="13" fill="none" stroke="${accent}" stroke-opacity="0.26" stroke-width="9"/>
  <rect x="5" y="5" width="134" height="134" rx="13" fill="none" stroke="${accent}" stroke-width="3.5"/>`
      : `<rect x="5" y="5" width="134" height="134" rx="12" fill="none" stroke="${style === 'crt' ? '#14532D' : '#1E293B'}" stroke-width="2.5"/>`;
  const fg = style === 'crt' ? '#4ADE80' : '#F8FAFC';
  const glyph =
    state.mode === 'CLEAR'
      ? `<circle cx="72" cy="44" r="14" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="3"/>
  <path d="M65 44 L70 49 L80 39" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<circle cx="72" cy="44" r="14" fill="none" stroke="${accent}" stroke-width="3.5"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  ${border}
  ${glyph}
  <text x="72" y="90" text-anchor="middle" fill="${fg}" font-family="${FONT_MONO}" font-size="19" font-weight="800">${escapeXml(title)}</text>
  <text x="72" y="116" text-anchor="middle" fill="${accent}" font-family="${FONT_MONO}" font-size="14" font-weight="700">${escapeXml(sub)}</text>
</svg>`;
}

// A. HERDR XL — Dark monospace with big status dot, countdown, title, and readable footer
function renderHerdr(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = STATE_ACCENTS[state.mode] || '#38BDF8';
  const bg = flash ? '#F97316' : '#0A0B0F';
  const fg = flash ? '#090D16' : '#F9FAFB';
  const muted = flash ? '#1E293B' : '#94A3B8';
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 11);
  const fs = fitFontSize(lines, 21, 8, 17);
  const yStart = lines.length === 1 ? 84 : 69;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="14" y="${yStart + i * 25}" fill="${fg}" font-family="${FONT_MONO}" font-size="${fs}" font-weight="700">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';
  const pColor = flash ? '#090D16' : providerColor(provider);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  <circle cx="21" cy="27" r="8" fill="${flash ? '#090D16' : accent}"/>
  <text x="35" y="33" fill="${flash ? '#090D16' : accent}" font-family="${FONT_MONO}" font-size="16" font-weight="800">${escapeXml(badge)}</text>
  <text x="132" y="33" text-anchor="end" fill="${fg}" font-family="${FONT_MONO}" font-size="17" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="14" y="128" fill="${pColor}" font-family="${FONT_MONO}" font-size="15" font-weight="800">${escapeXml(provider)}</text>
  <text x="132" y="128" text-anchor="end" fill="${muted}" font-family="${FONT_MONO}" font-size="15" font-weight="700">${escapeXml(state.startTimeText)}</text>
</svg>`;
}

// B. SIGNAL BAND — Full-width colored header band + big centered title + provider accent strip
function renderSignal(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = flash ? '#EF4444' : STATE_ACCENTS[state.mode] || '#38BDF8';
  const headerFg = flash ? '#FFFFFF' : '#090D16';
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const fs = fitFontSize(lines, 22, 8, 17);
  const yStart = lines.length === 1 ? 94 : 80;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 26}" text-anchor="middle" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="${fs}" font-weight="800">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="#0A0D14"/>
  <path d="M0 16 Q0 0 16 0 H128 Q144 0 144 16 V44 H0 Z" fill="${accent}"/>
  <text x="14" y="30" fill="${headerFg}" font-family="${FONT_SANS}" font-size="17" font-weight="900">${escapeXml(badge)}</text>
  <text x="130" y="30" text-anchor="end" fill="${headerFg}" font-family="${FONT_SANS}" font-size="18" font-weight="900">${escapeXml(rightText)}</text>
  ${titleEls}
  <rect x="20" y="130" width="104" height="7" rx="3.5" fill="${providerColor(provider)}"/>
</svg>`;
}

// C. FLOOD 2.0 — Full-bleed color flood + unified badge icon + big centered title
function renderFlood(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const themes = {
    UPCOMING: { bg: '#0C2438', accent: '#38BDF8', text: '#F0F9FF' },
    SOON: { bg: '#422006', accent: '#F59E0B', text: '#FEFCE8' },
    FLASH: flash
      ? { bg: '#EF4444', accent: '#FFFFFF', text: '#FFFFFF' }
      : { bg: '#450A0A', accent: '#EF4444', text: '#FEF2F2' },
    LIVE: { bg: '#052E16', accent: '#22C55E', text: '#F0FDF4' },
    CYCLED: { bg: '#2E1065', accent: '#A78BFA', text: '#F5F3FF' },
  };
  const t = themes[state.mode] || themes.UPCOMING;
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const fs = fitFontSize(lines, 22, 8, 17);
  const yStart = lines.length === 1 ? 88 : 73;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 26}" text-anchor="middle" fill="${t.text}" font-family="${FONT_SANS}" font-size="${fs}" font-weight="900">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${t.bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="13" fill="none" stroke="${t.accent}" stroke-width="3" opacity="0.7"/>
  ${renderModeBadgeIcon(state.mode, t.accent, 26, 28, 12, t.bg)}
  <text x="130" y="35" text-anchor="end" fill="${t.text}" font-family="${FONT_SANS}" font-size="19" font-weight="900">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="72" y="130" text-anchor="middle" fill="${t.accent}" font-family="${FONT_SANS}" font-size="15" font-weight="800">${escapeXml(`${provider.toUpperCase()} · ${state.startTimeText}`)}</text>
</svg>`;
}

// D. HARDWARE MINIMAL — Pure black OLED + thick left rail + big title + provider dot
function renderMinimal(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = flash ? '#FFFFFF' : STATE_ACCENTS[state.mode] || '#38BDF8';
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 9);
  const fs = fitFontSize(lines, 22, 7, 17);
  const yStart = lines.length === 1 ? 86 : 70;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="28" y="${yStart + i * 26}" fill="#FFFFFF" font-family="${FONT_SANS}" font-size="${fs}" font-weight="800">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';
  const pColor = providerColor(provider);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="#000000"/>
  <rect x="8" y="14" width="11" height="116" rx="5.5" fill="${accent}"/>
  <text x="28" y="32" fill="${accent}" font-family="${FONT_MONO}" font-size="15" font-weight="800">${escapeXml(badge)}</text>
  <text x="132" y="32" text-anchor="end" fill="#FFFFFF" font-family="${FONT_MONO}" font-size="17" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <circle cx="35" cy="122" r="6" fill="${pColor}"/>
  <text x="48" y="128" fill="${pColor}" font-family="${FONT_MONO}" font-size="15" font-weight="800">${escapeXml(provider)}</text>
  <text x="132" y="128" text-anchor="end" fill="#94A3B8" font-family="${FONT_MONO}" font-size="14" font-weight="700">${escapeXml(state.startTimeText)}</text>
</svg>`;
}

// E. POP 2.0 — Saturated solid keycaps + monochrome badge icon + heavy centered typography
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
            : '#18181B';
  const fg = flash ? '#FFFFFF' : solid ? '#090D16' : '#F8FAFC';
  const sub = flash ? '#FEE2E2' : solid ? '#1F2937' : '#94A3B8';
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const fs = fitFontSize(lines, 23, 8, 18);
  const yStart = lines.length === 1 ? 88 : 73;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 26}" text-anchor="middle" fill="${fg}" font-family="${FONT_SANS}" font-size="${fs}" font-weight="900">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${fillBg}"/>
  ${renderModeBadgeIcon(state.mode, fg, 26, 28, 12, fillBg)}
  <text x="130" y="35" text-anchor="end" fill="${fg}" font-family="${FONT_SANS}" font-size="20" font-weight="900">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="72" y="130" text-anchor="middle" fill="${sub}" font-family="${FONT_SANS}" font-size="15" font-weight="800">${escapeXml(`${provider} · ${state.startTimeText}`)}</text>
</svg>`;
}

// F. CRT BOLD — Oversized phosphor monospace with ASCII glyphs
function renderCrt(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const bg = flash ? '#22C55E' : '#040905';
  const fg = flash ? '#040905' : '#4ADE80';
  const dim = flash ? '#052E16' : '#166534';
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
  const lines = wrapTitle(state.meeting?.title, 10);
  const fs = fitFontSize(lines, 20, 8, 17);
  const yStart = lines.length === 1 ? 86 : 71;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="14" y="${yStart + i * 25}" fill="${fg}" font-family="${FONT_MONO}" font-size="${fs}" font-weight="800">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="${bg}"/>
  <rect x="4" y="4" width="136" height="136" rx="12" fill="none" stroke="${dim}" stroke-width="2.5"/>
  <text x="14" y="34" fill="${fg}" font-family="${FONT_MONO}" font-size="18" font-weight="900">${escapeXml(glyph)}</text>
  <text x="130" y="34" text-anchor="end" fill="${fg}" font-family="${FONT_MONO}" font-size="18" font-weight="900">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="14" y="128" fill="${fg}" opacity="0.75" font-family="${FONT_MONO}" font-size="14" font-weight="700">${escapeXml(`> ${provider} ${state.startTimeText}`)}</text>
</svg>`;
}

// G. NEON XL — Pure dark OLED void + double glowing colored neon outline + big typography
function renderNeon(state) {
  const flash = state.mode === 'FLASH' && state.flashAlert;
  const accent = flash ? '#FF2E63' : NEON_ACCENTS[state.mode] || '#00D4FF';
  const strokeWidth = flash ? 5.5 : 3.5;
  const badge = stateBadgeLabel(state);
  const rightText = state.mode === 'CYCLED' ? state.startTimeText : state.countdownText;
  const lines = wrapTitle(state.meeting?.title, 10);
  const fs = fitFontSize(lines, 22, 8, 17);
  const yStart = lines.length === 1 ? 86 : 71;
  const titleEls = lines
    .map(
      (line, i) =>
        `<text x="72" y="${yStart + i * 26}" text-anchor="middle" fill="#FFFFFF" font-family="${FONT_SANS}" font-size="${fs}" font-weight="800">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const provider = state.meeting?.provider || 'Cal';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 144" width="144" height="144">
  <rect width="144" height="144" rx="16" fill="#05050A"/>
  <rect x="5" y="5" width="134" height="134" rx="13" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="9"/>
  <rect x="5" y="5" width="134" height="134" rx="13" fill="none" stroke="${accent}" stroke-width="${strokeWidth}"/>
  <text x="16" y="34" fill="${accent}" font-family="${FONT_MONO}" font-size="16" font-weight="800">${escapeXml(badge)}</text>
  <text x="128" y="34" text-anchor="end" fill="#FFFFFF" font-family="${FONT_MONO}" font-size="18" font-weight="800">${escapeXml(rightText)}</text>
  ${titleEls}
  <text x="72" y="128" text-anchor="middle" fill="${accent}" font-family="${FONT_MONO}" font-size="14" font-weight="800">${escapeXml(`${provider.toUpperCase()} · ${state.startTimeText}`)}</text>
</svg>`;
}

function renderTileSvg(tileState, style = DEFAULT_STYLE) {
  const st = normalizeStyle(style);
  const s = tileState || { mode: 'CLEAR' };
  if (!s.meeting || s.mode === 'CLEAR' || s.mode === 'AUTH' || s.mode === 'OFFLINE') {
    return renderNonMeeting(s, st);
  }
  if (st === 'signal') return renderSignal(s);
  if (st === 'flood') return renderFlood(s);
  if (st === 'minimal') return renderMinimal(s);
  if (st === 'pop') return renderPop(s);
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
