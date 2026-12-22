import { describe, expect, it } from 'vitest';
import {
  computeTileState,
  extractJoinTarget,
  FLASH_WINDOW_MS,
  filterAndNormalizeEvents,
  formatClockTime,
  formatCountdown,
  SOON_WINDOW_MS,
  selectActiveList,
} from '../cc.femto.streamdock.gcal.sdPlugin/plugin/meetings.js';

describe('extractJoinTarget', () => {
  it('prefers conferenceData video entryPoint over hangoutLink and description', () => {
    const target = extractJoinTarget({
      conferenceData: {
        entryPoints: [
          { entryPointType: 'phone', uri: 'tel:+1-555-0100' },
          { entryPointType: 'video', uri: 'https://us02web.zoom.us/j/9988776655?pwd=abc' },
        ],
      },
      hangoutLink: 'https://meet.google.com/abc-defg-hij',
      htmlLink: 'https://calendar.google.com/calendar/event?eid=1',
    });
    expect(target).toEqual({
      url: 'https://us02web.zoom.us/j/9988776655?pwd=abc',
      provider: 'Zoom',
    });
  });

  it('uses hangoutLink when conferenceData has no video entryPoint', () => {
    const target = extractJoinTarget({
      hangoutLink: 'https://meet.google.com/xyz-abcd-efg',
      htmlLink: 'https://calendar.google.com/calendar/event?eid=2',
    });
    expect(target).toEqual({
      url: 'https://meet.google.com/xyz-abcd-efg',
      provider: 'Meet',
    });
  });

  it('extracts Zoom or Meet URL from location or HTML-wrapped description and strips trailing punctuation', () => {
    const zoomTarget = extractJoinTarget({
      description: 'Join here: <a href="https://acme.zoom.us/j/123456789?pwd=xyz">Zoom</a>.',
      htmlLink: 'https://calendar.google.com/calendar/event?eid=3',
    });
    expect(zoomTarget).toEqual({
      url: 'https://acme.zoom.us/j/123456789?pwd=xyz',
      provider: 'Zoom',
    });

    const meetTarget = extractJoinTarget({
      location: '(https://meet.google.com/aaa-bbbb-ccc),',
      htmlLink: 'https://calendar.google.com/calendar/event?eid=4',
    });
    expect(meetTarget).toEqual({
      url: 'https://meet.google.com/aaa-bbbb-ccc',
      provider: 'Meet',
    });
  });

  it('falls back to htmlLink with Cal provider and rejects non-HTTP schemes', () => {
    const fallback = extractJoinTarget({
      location: 'Conference Room B',
      description: 'javascript:alert(1)',
      htmlLink: 'https://calendar.google.com/calendar/event?eid=5',
    });
    expect(fallback).toEqual({
      url: 'https://calendar.google.com/calendar/event?eid=5',
      provider: 'Cal',
    });

    const unsafe = extractJoinTarget({
      conferenceData: {
        entryPoints: [{ entryPointType: 'video', uri: 'javascript:alert(1)' }],
      },
      htmlLink: 'file:///etc/passwd',
    });
    expect(unsafe).toEqual({ url: null, provider: null });
  });
});

describe('filterAndNormalizeEvents', () => {
  const now = Date.parse('2026-12-21T16:00:00Z');

  it('excludes cancelled, all-day, ended, and declined events, and sorts ascending by startMs', () => {
    const items = [
      {
        id: 'later',
        summary: 'Later Sync',
        start: { dateTime: '2026-12-21T18:00:00Z' },
        end: { dateTime: '2026-12-21T18:30:00Z' },
        hangoutLink: 'https://meet.google.com/lat-er00-001',
      },
      {
        id: 'cancelled',
        status: 'cancelled',
        summary: 'Cancelled',
        start: { dateTime: '2026-12-21T16:15:00Z' },
        end: { dateTime: '2026-12-21T16:45:00Z' },
      },
      {
        id: 'all-day',
        summary: 'PTO',
        start: { date: '2026-12-21' },
        end: { date: '2026-12-22' },
      },
      {
        id: 'ended',
        summary: 'Old Standup',
        start: { dateTime: '2026-12-21T15:00:00Z' },
        end: { dateTime: '2026-12-21T15:30:00Z' },
      },
      {
        id: 'declined',
        summary: 'Optional Coffee',
        start: { dateTime: '2026-12-21T16:10:00Z' },
        end: { dateTime: '2026-12-21T16:30:00Z' },
        attendees: [
          { email: 'a@b.com', responseStatus: 'accepted' },
          { email: 'me@b.com', self: true, responseStatus: 'declined' },
        ],
      },
      {
        id: 'sooner',
        summary: 'Design Review',
        start: { dateTime: '2026-12-21T16:15:00Z' },
        end: { dateTime: '2026-12-21T16:45:00Z' },
        attendees: [{ email: 'me@b.com', self: true, responseStatus: 'accepted' }],
        htmlLink: 'https://calendar.google.com/calendar/event?eid=sooner',
      },
    ];

    const out = filterAndNormalizeEvents(items, now);
    expect(out.map((m) => m.id)).toEqual(['sooner', 'later']);
    expect(out[0].title).toBe('Design Review');
    expect(out[0].provider).toBe('Cal');
    expect(out[1].provider).toBe('Meet');
  });
});

describe('selectActiveList', () => {
  const base = Date.parse('2026-12-21T16:00:00Z');

  it('keeps an active LIVE meeting at index 0 when the next meeting is >5m away', () => {
    const meetings = [
      { id: 'live', title: 'Standup', startMs: base - 10 * 60_000, endMs: base + 20 * 60_000 },
      { id: 'next', title: '1:1', startMs: base + 20 * 60_000, endMs: base + 50 * 60_000 },
    ];
    expect(selectActiveList(meetings, base).map((m) => m.id)).toEqual(['live', 'next']);
  });

  it('hands off index 0 to the next meeting when it starts within 5m (back-to-back / overlapping)', () => {
    const meetings = [
      { id: 'live', title: 'Standup', startMs: base - 26 * 60_000, endMs: base + 4 * 60_000 },
      { id: 'next', title: 'Design Review', startMs: base + 4 * 60_000, endMs: base + 34 * 60_000 },
    ];
    expect(selectActiveList(meetings, base).map((m) => m.id)).toEqual(['next', 'live']);
  });

  it('keeps the newly started overlapping meeting at index 0 after handoff', () => {
    const meetings = [
      { id: 'older', title: 'All Hands', startMs: base - 30 * 60_000, endMs: base + 30 * 60_000 },
      { id: 'newer', title: '1:1 Sync', startMs: base - 5_000, endMs: base + 29 * 60_000 },
    ];
    expect(selectActiveList(meetings, base).map((m) => m.id)).toEqual(['newer', 'older']);
  });

  it('prunes ended meetings immediately after a clock jump (sleep/wake)', () => {
    const meetings = [
      { id: 'old', title: 'Old', startMs: base - 120 * 60_000, endMs: base - 60 * 60_000 },
      { id: 'future', title: 'Future', startMs: base + 10 * 60_000, endMs: base + 40 * 60_000 },
    ];
    expect(selectActiveList(meetings, base).map((m) => m.id)).toEqual(['future']);
  });
});

describe('formatCountdown & formatClockTime', () => {
  it('formats hours, minutes, seconds, and NOW', () => {
    expect(formatCountdown(2 * 3600_000 + 15 * 60_000)).toBe('2h 15m');
    expect(formatCountdown(2 * 3600_000)).toBe('2h');
    expect(formatCountdown(14 * 60_000 + 10_000)).toBe('14m');
    expect(formatCountdown(45_000)).toBe('45s');
    expect(formatCountdown(1_000)).toBe('1s');
    expect(formatCountdown(0)).toBe('NOW');
    expect(formatCountdown(-5_000)).toBe('NOW');
  });

  it('formats local HH:MM clock time', () => {
    const text = formatClockTime(Date.parse('2026-12-21T16:30:00Z'));
    expect(text).toMatch(/^\d{2}:\d{2}$/);
  });
});

describe('computeTileState', () => {
  const now = Date.parse('2026-12-21T16:00:00Z');
  const m1 = {
    id: 'm1',
    title: 'Design Review',
    startMs: now + 20_000,
    endMs: now + 30 * 60_000,
    url: 'https://meet.google.com/aaa-bbbb-ccc',
    provider: 'Meet',
  };
  const m2 = {
    id: 'm2',
    title: '1:1 w/ Alex',
    startMs: now + 90 * 60_000,
    endMs: now + 120 * 60_000,
    url: 'https://us02web.zoom.us/j/12345',
    provider: 'Zoom',
  };

  it('returns AUTH, OFFLINE, and CLEAR states appropriately', () => {
    expect(computeTileState([], { nowMs: now, authStatus: 'required' }).mode).toBe('AUTH');
    expect(computeTileState(null, { nowMs: now, authStatus: 'ok', offline: true }).mode).toBe(
      'OFFLINE',
    );
    expect(computeTileState([], { nowMs: now, authStatus: 'ok' }).mode).toBe('CLEAR');
  });

  it('flashes during T-30s unless dismissed, and supports SOON, UPCOMING, LIVE, and CYCLED', () => {
    expect(FLASH_WINDOW_MS).toBe(30_000);
    expect(SOON_WINDOW_MS).toBe(300_000);

    const flashOn = computeTileState([m1, m2], {
      nowMs: now,
      authStatus: 'ok',
      flashPhase: true,
    });
    expect(flashOn.mode).toBe('FLASH');
    expect(flashOn.flashAlert).toBe(true);
    expect(flashOn.countdownText).toBe('20s');

    const dismissed = computeTileState([m1, m2], {
      nowMs: now,
      authStatus: 'ok',
      flashPhase: true,
      dismissedIds: new Set(['m1']),
    });
    expect(dismissed.mode).toBe('SOON');
    expect(dismissed.flashAlert).toBe(false);

    const cycled = computeTileState([m1, m2], {
      nowMs: now,
      authStatus: 'ok',
      cycleIndex: 1,
    });
    expect(cycled.mode).toBe('CYCLED');
    expect(cycled.meeting.id).toBe('m2');
    expect(cycled.cycleLabel).toBe('2/2');

    const live = computeTileState([{ ...m1, startMs: now - 60_000, endMs: now + 29 * 60_000 }], {
      nowMs: now,
      authStatus: 'ok',
    });
    expect(live.mode).toBe('LIVE');
    expect(live.countdownText).toBe('LIVE');
  });
});
