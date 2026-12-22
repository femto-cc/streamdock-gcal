import { getInstallRecipe, HOSTS_BY_OS, OS_LIST } from './install-data.js';
import { DEFAULT_STYLE, renderTileSvg, VALID_STYLES } from './render.esm.js';

const STYLE_LABELS = {
  herdr: 'Herdr',
  flood: 'Flood',
  pop: 'Pop',
  cockpit: 'Cockpit',
  crt: 'CRT',
  neon: 'Neon',
};

let currentStyle = DEFAULT_STYLE;
const demoOffsetMs = 0;
let cycleIndex = 0;
let flashPhase = false;
const dismissedIds = new Set();
let pendingTapTimer = null;
let cycleResetTimer = null;
let selectedOs = 'macos';
let selectedHost = 'vsd';

const baseNow = Date.now();
const demoMeetings = [
  {
    id: 'm1',
    title: 'Design Review',
    startMs: baseNow + 42_000,
    endMs: baseNow + 30 * 60_000,
    url: 'https://meet.google.com/abc-defg-hij',
    provider: 'Meet',
  },
  {
    id: 'm2',
    title: '1:1 w/ Alex',
    startMs: baseNow + 90 * 60_000,
    endMs: baseNow + 120 * 60_000,
    url: 'https://us02web.zoom.us/j/9988776655',
    provider: 'Zoom',
  },
  {
    id: 'm3',
    title: 'Sprint Planning',
    startMs: baseNow + 185 * 60_000,
    endMs: baseNow + 245 * 60_000,
    url: 'https://meet.google.com/xyz-abcd-efg',
    provider: 'Meet',
  },
];

function formatCountdown(ms) {
  if (ms <= 0) return 'NOW';
  const sec = Math.ceil(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatClock(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getRemainingDemoMeetings(now) {
  const remaining = demoMeetings.filter((m) => m.endMs > now);
  if (remaining.length <= 1) return remaining;
  const live = remaining
    .filter((m) => m.startMs <= now && now < m.endMs)
    .sort((a, b) => b.startMs - a.startMs);
  if (live.length === 0) return remaining;
  const upcoming = remaining.filter((m) => m.startMs > now);
  const ordered = [...live, ...upcoming];
  const soonIdx = ordered.findIndex((m) => m.startMs > now && m.startMs - now <= 300_000);
  if (soonIdx === -1) return ordered;
  return [ordered[soonIdx], ...ordered.filter((_, i) => i !== soonIdx)];
}

function getLivePrimaryState() {
  const now = Date.now() + demoOffsetMs;
  const ordered = getRemainingDemoMeetings(now);
  if (ordered.length === 0) {
    return {
      mode: 'CLEAR',
      meeting: null,
      countdownText: 'CLEAR',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
    };
  }
  const safeIndex = ordered.length > 1 ? cycleIndex % ordered.length : 0;
  const meeting = ordered[safeIndex];
  const startsIn = meeting.startMs - now;
  const startTimeText = formatClock(meeting.startMs);

  if (safeIndex > 0) {
    return {
      mode: 'CYCLED',
      meeting,
      countdownText: formatCountdown(startsIn),
      startTimeText,
      cycleLabel: `${safeIndex + 1}/${ordered.length}`,
      flashAlert: false,
    };
  }
  if (startsIn <= 0) {
    return {
      mode: 'LIVE',
      meeting,
      countdownText: 'LIVE',
      startTimeText,
      cycleLabel: '',
      flashAlert: false,
    };
  }
  if (startsIn <= 30_000 && !dismissedIds.has(meeting.id)) {
    return {
      mode: 'FLASH',
      meeting,
      countdownText: formatCountdown(startsIn),
      startTimeText,
      cycleLabel: '',
      flashAlert: flashPhase,
    };
  }
  if (startsIn <= 300_000) {
    return {
      mode: 'SOON',
      meeting,
      countdownText: formatCountdown(startsIn),
      startTimeText,
      cycleLabel: '',
      flashAlert: false,
    };
  }
  return {
    mode: 'UPCOMING',
    meeting,
    countdownText: formatCountdown(startsIn),
    startTimeText,
    cycleLabel: '',
    flashAlert: false,
  };
}

const showcaseStates = [
  () => getLivePrimaryState(),
  () => ({
    mode: 'FLASH',
    meeting: {
      id: 'f',
      title: 'Sprint Sync',
      provider: 'Zoom',
      url: 'https://us02web.zoom.us/j/112233',
    },
    countdownText: '18s',
    startTimeText: '11:30',
    cycleLabel: '',
    flashAlert: flashPhase,
  }),
  () => ({
    mode: 'LIVE',
    meeting: {
      id: 'l',
      title: 'Daily Standup',
      provider: 'Meet',
      url: 'https://meet.google.com/live-demo-123',
    },
    countdownText: 'LIVE',
    startTimeText: '10:00',
    cycleLabel: '',
    flashAlert: false,
  }),
  () => ({
    mode: 'SOON',
    meeting: {
      id: 's',
      title: 'Arch Review',
      provider: 'Zoom',
      url: 'https://us02web.zoom.us/j/445566',
    },
    countdownText: '3m',
    startTimeText: '13:00',
    cycleLabel: '',
    flashAlert: false,
  }),
  () => ({
    mode: 'CYCLED',
    meeting: demoMeetings[1],
    countdownText: '1h 30m',
    startTimeText: formatClock(demoMeetings[1].startMs),
    cycleLabel: '2/3',
    flashAlert: false,
  }),
  () => ({
    mode: 'CLEAR',
    meeting: null,
    countdownText: 'CLEAR',
    startTimeText: '',
    cycleLabel: '',
    flashAlert: false,
  }),
];

const deckCanvas = document.getElementById('deckCanvas');
const deckShell = document.getElementById('deckShell');
const deckGrid = document.getElementById('deckGrid');
const styleSelect = document.getElementById('styleSelect');
const deckCaption = document.getElementById('deckCaption');
const osPills = document.getElementById('osPills');
const hostPills = document.getElementById('hostPills');
const installTitle = document.getElementById('installTitle');
const installCmd = document.getElementById('installCmd');
const installDest = document.getElementById('installDest');
const installNote = document.getElementById('installNote');
const copyBtn = document.getElementById('copyBtn');

let deck3d = null;

function setCaption(text) {
  if (deckCaption) deckCaption.textContent = text;
}

function handleKeyPress(idx) {
  if (idx !== 0) {
    const st = showcaseStates[idx]();
    setCaption(
      st.meeting
        ? `Example key → would open ${st.meeting.provider}: ${st.meeting.url}`
        : 'All clear — no remaining meetings today.',
    );
    return;
  }
  if (pendingTapTimer) {
    clearTimeout(pendingTapTimer);
    pendingTapTimer = null;
    const ordered = getRemainingDemoMeetings(Date.now() + demoOffsetMs);
    if (ordered.length <= 1) return;
    cycleIndex = (cycleIndex + 1) % ordered.length;
    clearTimeout(cycleResetTimer);
    if (cycleIndex > 0) {
      cycleResetTimer = setTimeout(() => {
        cycleIndex = 0;
        setCaption('Auto-returned to your next meeting after 10s.');
        renderDeck();
      }, 10_000);
    }
    setCaption(
      `Double tap → cycled to ${cycleIndex + 1}/${ordered.length}: ${ordered[cycleIndex].title}`,
    );
    renderDeck();
    return;
  }
  pendingTapTimer = setTimeout(() => {
    pendingTapTimer = null;
    const st = getLivePrimaryState();
    if (!st.meeting) {
      setCaption('All clear — no remaining meetings today.');
      return;
    }
    if (st.mode === 'FLASH' || st.mode === 'SOON') dismissedIds.add(st.meeting.id);
    setCaption(`Single tap → opening ${st.meeting.provider}: ${st.meeting.url}`);
    renderDeck();
  }, 300);
}

function renderDeck() {
  const svgs = showcaseStates.map((fn) => renderTileSvg(fn(), currentStyle));
  if (deck3d) {
    deck3d.setKeys(svgs);
  }
  if (!deckGrid) return;
  const buttons = deckGrid.querySelectorAll('.deck-key');
  buttons.forEach((btn, idx) => {
    btn.innerHTML = svgs[idx];
  });
}

function buildDeckButtons() {
  if (!deckGrid) return;
  deckGrid.innerHTML = '';
  showcaseStates.forEach((_, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = idx === 0 ? 'deck-key primary-key' : 'deck-key';
    btn.setAttribute(
      'aria-label',
      idx === 0 ? 'Primary interactive next-meeting key' : `Example calendar key ${idx + 1}`,
    );
    btn.addEventListener('click', () => handleKeyPress(idx));
    deckGrid.appendChild(btn);
  });
}

function initStyleSelect() {
  if (!styleSelect) return;
  styleSelect.innerHTML = '';
  for (const style of VALID_STYLES) {
    const opt = document.createElement('option');
    opt.value = style;
    opt.textContent = STYLE_LABELS[style] || style;
    styleSelect.appendChild(opt);
  }
  styleSelect.value = currentStyle;
  styleSelect.addEventListener('change', () => {
    currentStyle = styleSelect.value;
    renderDeck();
  });
}

function renderInstall() {
  if (!osPills || !hostPills) return;
  const recipe = getInstallRecipe(selectedOs, selectedHost);
  selectedOs = recipe.osId;
  selectedHost = recipe.hostId;

  osPills.innerHTML = '';
  for (const os of OS_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn';
    btn.textContent = os.label;
    btn.setAttribute('aria-pressed', String(os.id === selectedOs));
    btn.addEventListener('click', () => {
      selectedOs = os.id;
      renderInstall();
    });
    osPills.appendChild(btn);
  }

  hostPills.innerHTML = '';
  for (const host of HOSTS_BY_OS[selectedOs]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn';
    btn.textContent = host.label;
    btn.setAttribute('aria-pressed', String(host.id === selectedHost));
    btn.addEventListener('click', () => {
      selectedHost = host.id;
      renderInstall();
    });
    hostPills.appendChild(btn);
  }

  const osLabel = OS_LIST.find((o) => o.id === selectedOs)?.label || selectedOs;
  const hostLabel =
    HOSTS_BY_OS[selectedOs].find((h) => h.id === selectedHost)?.label || selectedHost;
  if (installTitle) installTitle.textContent = `${osLabel} · ${hostLabel}`;
  const fullCommands = [
    'git clone https://github.com/femto-cc/streamdock-gcal.git',
    'cd streamdock-gcal',
    ...recipe.commands,
  ];
  installCmd.textContent = fullCommands.join('\n');
  installDest.textContent = recipe.destPath;
  installNote.textContent = recipe.note;
}

if (copyBtn) {
  let copyTimer = null;
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(installCmd?.textContent || '');
      copyBtn.textContent = 'Copied';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1600);
    } catch {}
  });
}

async function init3D() {
  if (!deckCanvas) return;
  try {
    const { createDeck3D } = await import('./deck3d.js?v=10');
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    deck3d = createDeck3D(deckCanvas, {
      reducedMotion,
      onKeyPress: (idx) => handleKeyPress(idx),
    });
  } catch {
    deck3d = null;
  }
  if (deckCanvas) deckCanvas.hidden = !deck3d;
  if (deckShell) deckShell.hidden = Boolean(deck3d);
  renderDeck();
}

buildDeckButtons();
initStyleSelect();
renderInstall();
renderDeck();
init3D();

setInterval(() => {
  flashPhase = !flashPhase;
  renderDeck();
}, 1000);
