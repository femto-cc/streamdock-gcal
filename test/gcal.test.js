import { describe, expect, it } from 'vitest';
import {
  fetchTodayMeetings,
  getDayQueryWindow,
  openMeetingUrl,
} from '../cc.femto.streamdock.gcal.sdPlugin/plugin/gcal.js';

describe('getDayQueryWindow', () => {
  it('starts 4 hours before now and ends at local 23:59:59.999', () => {
    const now = new Date(2026, 11, 21, 10, 0, 0, 0).getTime();
    const { timeMin, timeMax } = getDayQueryWindow(now);
    expect(Date.parse(timeMin)).toBe(now - 4 * 3600_000);
    const maxDate = new Date(timeMax);
    expect(maxDate.getFullYear()).toBe(2026);
    expect(maxDate.getMonth()).toBe(11);
    expect(maxDate.getDate()).toBe(21);
    expect(maxDate.getHours()).toBe(23);
    expect(maxDate.getMinutes()).toBe(59);
  });
});

describe('fetchTodayMeetings', () => {
  it('queries Google Calendar API with singleEvents=true and returns normalized meetings', async () => {
    const now = Date.parse('2026-12-21T16:00:00Z');
    let requestedUrl = '';
    let authHeader = '';

    const meetings = await fetchTodayMeetings({
      accessToken: 'tok-123',
      calendarId: 'team@acme.com',
      nowMs: now,
      fetchFn: async (url, init) => {
        requestedUrl = url;
        authHeader = init.headers.Authorization;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              {
                id: 'e1',
                summary: 'Standup',
                start: { dateTime: '2026-12-21T16:15:00Z' },
                end: { dateTime: '2026-12-21T16:30:00Z' },
                hangoutLink: 'https://meet.google.com/abc-defg-hij',
              },
            ],
          }),
        };
      },
    });

    expect(requestedUrl).toContain('/calendars/team%40acme.com/events?');
    expect(requestedUrl).toContain('singleEvents=true');
    expect(requestedUrl).toContain('orderBy=startTime');
    expect(authHeader).toBe('Bearer tok-123');
    expect(meetings).toHaveLength(1);
    expect(meetings[0].provider).toBe('Meet');
  });

  it('throws AuthRevokedError on HTTP 401', async () => {
    await expect(
      fetchTodayMeetings({
        accessToken: 'bad',
        fetchFn: async () => ({ ok: false, status: 401, text: async () => 'Unauthorized' }),
      }),
    ).rejects.toMatchObject({ name: 'AuthRevokedError', code: 'AUTH_REVOKED' });
  });
});

describe('openMeetingUrl', () => {
  it('accepts https URLs and rejects non-HTTP schemes', async () => {
    const calls = [];
    await openMeetingUrl('https://meet.google.com/abc-defg-hij', async (cmd, args) => {
      calls.push({ cmd, args });
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].args.at(-1)).toBe('https://meet.google.com/abc-defg-hij');

    await expect(openMeetingUrl('javascript:alert(1)', async () => {})).rejects.toThrow();
    await expect(openMeetingUrl('file:///etc/passwd', async () => {})).rejects.toThrow();
  });

  it('uses rundll32 without cmd.exe on win32 so & query params cannot inject commands', async () => {
    const calls = [];
    const url = 'https://us02web.zoom.us/j/123?pwd=abc&calc.exe';
    await openMeetingUrl(
      url,
      async (cmd, args) => {
        calls.push({ cmd, args });
      },
      'win32',
    );
    expect(calls).toEqual([
      {
        cmd: 'rundll32',
        args: ['url.dll,FileProtocolHandler', url],
      },
    ]);
  });
});
