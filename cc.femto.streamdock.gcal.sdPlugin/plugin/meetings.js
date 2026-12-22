const FLASH_WINDOW_MS = 30_000;
const SOON_WINDOW_MS = 5 * 60_000;

const VIDEO_URL_RE =
  /https?:\/\/(?:(?:[a-z0-9-]+\.)?zoom\.us\/(?:j|my|w|wc\/join)\/[^\s<>"')]+|meet\.google\.com\/[a-z0-9-]+(?:\?[^\s<>"')]*)?)/i;

function sanitizeHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim().replace(/[.,;:!?)>\]]+$/, '');
  const quoteIdx = cleaned.search(/["'<>]/);
  if (quoteIdx !== -1) {
    cleaned = cleaned.slice(0, quoteIdx);
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function detectProvider(url) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'meet.google.com') return 'Meet';
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Zoom';
    return 'Cal';
  } catch {
    return null;
  }
}

function extractJoinTarget(event) {
  if (!event || typeof event !== 'object') return { url: null, provider: null };

  const entryPoints = event.conferenceData?.entryPoints;
  if (Array.isArray(entryPoints)) {
    for (const ep of entryPoints) {
      if (ep?.entryPointType === 'video') {
        const url = sanitizeHttpUrl(ep.uri);
        if (url) return { url, provider: detectProvider(url) || 'Meet' };
      }
    }
  }

  const hangout = sanitizeHttpUrl(event.hangoutLink);
  if (hangout) return { url: hangout, provider: detectProvider(hangout) || 'Meet' };

  for (const field of [event.location, event.description]) {
    if (typeof field === 'string' && field) {
      const match = field.match(VIDEO_URL_RE);
      if (match) {
        const url = sanitizeHttpUrl(match[0]);
        if (url) return { url, provider: detectProvider(url) };
      }
    }
  }

  const html = sanitizeHttpUrl(event.htmlLink);
  if (html) return { url: html, provider: 'Cal' };

  return { url: null, provider: null };
}

function isDeclinedBySelf(event) {
  if (!Array.isArray(event?.attendees)) return false;
  return event.attendees.some((a) => a?.self === true && a?.responseStatus === 'declined');
}

function filterAndNormalizeEvents(items, nowMs = Date.now()) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const ev of items) {
    if (!ev || ev.status === 'cancelled') continue;
    if (!ev.start?.dateTime || !ev.end?.dateTime) continue;
    if (isDeclinedBySelf(ev)) continue;

    const startMs = Date.parse(ev.start.dateTime);
    const endMs = Date.parse(ev.end.dateTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
    if (endMs <= nowMs) continue;

    const target = extractJoinTarget(ev);
    out.push({
      id: String(ev.id || `${startMs}-${ev.summary || ''}`),
      title: String(ev.summary || 'Untitled Meeting').trim() || 'Untitled Meeting',
      startMs,
      endMs,
      url: target.url,
      provider: target.provider,
      htmlLink: sanitizeHttpUrl(ev.htmlLink),
    });
  }

  out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return out;
}

function selectActiveList(meetings, nowMs = Date.now()) {
  if (!Array.isArray(meetings)) return [];
  const remaining = meetings
    .filter((m) => m && Number.isFinite(m.startMs) && Number.isFinite(m.endMs) && m.endMs > nowMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  if (remaining.length <= 1) return remaining;

  const live = remaining.filter((m) => m.startMs <= nowMs && nowMs < m.endMs);
  if (live.length === 0) return remaining;

  const upcoming = remaining.filter((m) => m.startMs > nowMs);
  // Most recently started live meeting leads when meetings overlap
  live.sort((a, b) => b.startMs - a.startMs || a.endMs - b.endMs);
  const ordered = [...live, ...upcoming];

  const soonUpcomingIdx = ordered.findIndex(
    (m) => m.startMs > nowMs && m.startMs - nowMs <= SOON_WINDOW_MS,
  );
  if (soonUpcomingIdx === -1) return ordered;

  const promoted = ordered[soonUpcomingIdx];
  return [promoted, ...ordered.filter((_, i) => i !== soonUpcomingIdx)];
}

function formatCountdown(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 'NOW';
  const totalSec = Math.ceil(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function formatClockTime(ms) {
  if (!Number.isFinite(ms)) return '--:--';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function computeTileState(meetings, opts = {}) {
  const {
    nowMs = Date.now(),
    cycleIndex = 0,
    flashPhase = false,
    dismissedIds = null,
    authStatus = 'ok',
    offline = false,
  } = opts;

  if (authStatus !== 'ok') {
    return {
      mode: 'AUTH',
      meeting: null,
      countdownText: 'SIGN IN',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
      totalCount: 0,
    };
  }

  if (offline && !Array.isArray(meetings)) {
    return {
      mode: 'OFFLINE',
      meeting: null,
      countdownText: 'OFFLINE',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
      totalCount: 0,
    };
  }

  const ordered = selectActiveList(meetings || [], nowMs);
  if (ordered.length === 0) {
    return {
      mode: offline ? 'OFFLINE' : 'CLEAR',
      meeting: null,
      countdownText: offline ? 'OFFLINE' : 'CLEAR',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
      totalCount: 0,
    };
  }

  const safeIndex =
    ordered.length > 1 ? ((cycleIndex % ordered.length) + ordered.length) % ordered.length : 0;
  const meeting = ordered[safeIndex];
  const startsInMs = meeting.startMs - nowMs;
  const startTimeText = formatClockTime(meeting.startMs);

  if (safeIndex > 0) {
    return {
      mode: 'CYCLED',
      meeting,
      countdownText: formatCountdown(startsInMs),
      startTimeText,
      cycleLabel: `${safeIndex + 1}/${ordered.length}`,
      flashAlert: false,
      totalCount: ordered.length,
    };
  }

  if (startsInMs <= 0) {
    return {
      mode: 'LIVE',
      meeting,
      countdownText: 'LIVE',
      startTimeText,
      cycleLabel: ordered.length > 1 ? `1/${ordered.length}` : '',
      flashAlert: false,
      totalCount: ordered.length,
    };
  }

  const isDismissed = Boolean(
    dismissedIds && typeof dismissedIds.has === 'function' && dismissedIds.has(meeting.id),
  );
  if (startsInMs <= FLASH_WINDOW_MS && !isDismissed) {
    return {
      mode: 'FLASH',
      meeting,
      countdownText: formatCountdown(startsInMs),
      startTimeText,
      cycleLabel: '',
      flashAlert: Boolean(flashPhase),
      totalCount: ordered.length,
    };
  }

  if (startsInMs <= SOON_WINDOW_MS) {
    return {
      mode: 'SOON',
      meeting,
      countdownText: formatCountdown(startsInMs),
      startTimeText,
      cycleLabel: '',
      flashAlert: false,
      totalCount: ordered.length,
    };
  }

  return {
    mode: 'UPCOMING',
    meeting,
    countdownText: formatCountdown(startsInMs),
    startTimeText,
    cycleLabel: '',
    flashAlert: false,
    totalCount: ordered.length,
  };
}

module.exports = {
  FLASH_WINDOW_MS,
  SOON_WINDOW_MS,
  sanitizeHttpUrl,
  detectProvider,
  extractJoinTarget,
  filterAndNormalizeEvents,
  selectActiveList,
  formatCountdown,
  formatClockTime,
  computeTileState,
};
