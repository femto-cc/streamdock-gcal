const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { AuthRevokedError } = require('./auth');
const { filterAndNormalizeEvents, sanitizeHttpUrl } = require('./meetings');

const execFileAsync = promisify(execFile);
const GCAL_API_BASE = 'https://www.googleapis.com/calendar/v3';
const LOOKBACK_MS = 4 * 3600_000;

function getDayQueryWindow(nowMs = Date.now()) {
  const timeMin = new Date(nowMs - LOOKBACK_MS).toISOString();
  const endOfDay = new Date(nowMs);
  endOfDay.setHours(23, 59, 59, 999);
  const timeMax = endOfDay.toISOString();
  return { timeMin, timeMax };
}

async function fetchTodayMeetings({
  accessToken,
  calendarId = 'primary',
  nowMs = Date.now(),
  fetchFn = globalThis.fetch,
}) {
  const { timeMin, timeMax } = getDayQueryWindow(nowMs);
  const encodedId = encodeURIComponent(calendarId || 'primary');
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin,
    timeMax,
    maxResults: '50',
  });
  const url = `${GCAL_API_BASE}/calendars/${encodedId}/events?${params.toString()}`;

  const res = await fetchFn(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    throw new AuthRevokedError('Google Calendar API returned 401 Unauthorized');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Google Calendar API error (${res.status}): ${detail.slice(0, 200)}`);
  }

  const data = await res.json();
  return filterAndNormalizeEvents(data?.items || [], nowMs);
}

async function openMeetingUrl(rawUrl, execFn = execFileAsync, platform = process.platform) {
  const safeUrl = sanitizeHttpUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('Refused to open invalid or non-HTTP meeting URL');
  }

  if (platform === 'darwin') {
    await execFn('open', [safeUrl]);
  } else if (platform === 'win32') {
    await execFn('rundll32', ['url.dll,FileProtocolHandler', safeUrl]);
  } else {
    await execFn('xdg-open', [safeUrl]);
  }
}

module.exports = {
  getDayQueryWindow,
  fetchTodayMeetings,
  openMeetingUrl,
};
