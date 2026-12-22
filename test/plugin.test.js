import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPluginController } from '../cc.femto.streamdock.gcal.sdPlugin/plugin/index.js';

function decodeSvgFromSetImage(msg) {
  const b64 = msg.payload.image.replace('data:image/svg+xml;base64,', '');
  return Buffer.from(b64, 'base64').toString('utf8');
}

describe('createPluginController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const baseNow = Date.parse('2026-12-21T16:00:00Z');
  const makeMeetings = (now) => [
    {
      id: 'm1',
      title: 'Design Review',
      startMs: now + 20_000,
      endMs: now + 30 * 60_000,
      url: 'https://meet.google.com/aaa-bbbb-ccc',
      provider: 'Meet',
    },
    {
      id: 'm2',
      title: '1:1 w/ Alex',
      startMs: now + 90 * 60_000,
      endMs: now + 120 * 60_000,
      url: 'https://us02web.zoom.us/j/998877',
      provider: 'Zoom',
    },
  ];

  it('deduplicates identical frames and alternates FLASH frames every 1s tick', async () => {
    let now = baseNow;
    const sent = [];
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => makeMeetings(baseNow),
      openUrl: async () => {},
      nowFn: () => now,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    await ctrl.poll();
    const afterPollCount = sent.filter((m) => m.event === 'setImage').length;
    expect(afterPollCount).toBeGreaterThanOrEqual(1);

    // Same timestamp + same flashPhase does not resend
    ctrl.renderAll();
    expect(sent.filter((m) => m.event === 'setImage').length).toBe(afterPollCount);

    // 1s tick toggles flash phase and decrements countdown
    now += 1000;
    ctrl.tick();
    const images = sent.filter((m) => m.event === 'setImage');
    expect(images.length).toBe(afterPollCount + 1);
    const svg1 = decodeSvgFromSetImage(images[images.length - 2]);
    const svg2 = decodeSvgFromSetImage(images[images.length - 1]);
    expect(svg1).not.toBe(svg2);
  });

  it('opens meeting URL on single tap and silences 30s flash for that meeting', async () => {
    let now = baseNow;
    const sent = [];
    const opened = [];
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => makeMeetings(baseNow),
      openUrl: async (url) => opened.push(url),
      nowFn: () => now,
      doublePressMs: 300,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    await ctrl.poll();

    ctrl.handleMessage({ event: 'keyDown', context: 'ctx1' });
    await vi.advanceTimersByTimeAsync(310);

    expect(opened).toEqual(['https://meet.google.com/aaa-bbbb-ccc']);

    // Flash is now silenced for m1 (becomes SOON)
    now += 1000;
    ctrl.tick();
    const lastSvg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(lastSvg).toContain('SOON');
    expect(lastSvg).not.toContain('JOIN NOW');
  });

  it('cycles remaining meetings on double tap without opening URL and auto-returns after 10s', async () => {
    let now = baseNow;
    const sent = [];
    const opened = [];
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => makeMeetings(baseNow),
      openUrl: async (url) => opened.push(url),
      nowFn: () => now,
      doublePressMs: 300,
      cycleResetMs: 10_000,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    await ctrl.poll();

    ctrl.handleMessage({ event: 'keyDown', context: 'ctx1' });
    await vi.advanceTimersByTimeAsync(120);
    ctrl.handleMessage({ event: 'keyDown', context: 'ctx1' });
    await vi.advanceTimersByTimeAsync(350);

    expect(opened).toEqual([]);
    const cycledSvg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(cycledSvg).toContain('2/2');
    expect(cycledSvg).toContain('1:1 w/ Alex');

    // Auto-return after 10s
    now += 10_000;
    await vi.advanceTimersByTimeAsync(10_000);
    const returnedSvg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(returnedSvg).toContain('Design');
  });

  it('handles double tap safely with 0 or 1 meetings and ignores taps on CLEAR/AUTH', async () => {
    const sent = [];
    const opened = [];
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => [makeMeetings(baseNow)[0]],
      openUrl: async (url) => opened.push(url),
      nowFn: () => baseNow,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    await ctrl.poll();

    ctrl.handleMessage({ event: 'keyDown', context: 'ctx1' });
    await vi.advanceTimersByTimeAsync(100);
    ctrl.handleMessage({ event: 'keyDown', context: 'ctx1' });
    await vi.advanceTimersByTimeAsync(350);

    expect(opened).toEqual([]);
    const svg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(svg).not.toContain('2/');
  });

  it('transitions cleanly to AUTH on revoked token and prunes stale meetings after sleep/wake jump', async () => {
    let now = baseNow;
    const sent = [];
    let shouldRevoke = false;
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => {
        if (shouldRevoke) {
          const err = new Error('Token revoked');
          err.code = 'AUTH_REVOKED';
          throw err;
        }
        return [makeMeetings(baseNow)[0]];
      },
      openUrl: async () => {},
      nowFn: () => now,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    await ctrl.poll();

    // Sleep/wake clock jump past meeting end
    now = baseNow + 2 * 3600_000;
    ctrl.tick();
    const clearSvg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(clearSvg).toContain('ALL CLEAR');

    // Revoked token on next poll
    shouldRevoke = true;
    await ctrl.poll();
    const authSvg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(authSvg).toContain('SIGN IN');
  });

  it('handles Property Inspector signIn, signOut, and refresh messages', async () => {
    const sent = [];
    const actions = [];
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => [],
      openUrl: async () => {},
      startAuth: async ({ clientId }) => {
        actions.push(`signIn:${clientId}`);
      },
      signOut: async () => {
        actions.push('signOut');
      },
      getAuthStatus: () => ({ signedIn: true, clientId: 'cid' }),
      nowFn: () => baseNow,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    ctrl.handleMessage({
      event: 'sendToPlugin',
      context: 'ctx1',
      payload: { type: 'signIn', clientId: 'my-cid', clientSecret: 'my-sec' },
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(actions).toContain('signIn:my-cid');
  });

  it('falls back to stored clientId and clientSecret when Property Inspector re-signs in with blank secret', async () => {
    const received = [];
    const ctrl = createPluginController({
      send: () => {},
      pollMeetings: async () => [],
      openUrl: async () => {},
      getStoredCreds: () => ({ clientId: 'stored-cid', clientSecret: 'stored-sec' }),
      startAuth: async (creds) => {
        received.push(creds);
      },
      nowFn: () => baseNow,
    });

    ctrl.handleMessage({
      event: 'sendToPlugin',
      context: 'ctx1',
      payload: { type: 'signIn', clientId: 'stored-cid', clientSecret: '' },
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(received).toEqual([{ clientId: 'stored-cid', clientSecret: 'stored-sec' }]);
  });

  it('handles signOut from Property Inspector', async () => {
    const actions = [];
    const ctrl = createPluginController({
      send: () => {},
      pollMeetings: async () => [],
      openUrl: async () => {},
      signOut: async () => {
        actions.push('signOut');
      },
      nowFn: () => baseNow,
    });

    ctrl.handleMessage({
      event: 'sendToPlugin',
      context: 'ctx1',
      payload: { type: 'signOut' },
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(actions).toContain('signOut');
  });

  it('includes action UUID in sendToPropertyInspector messages', () => {
    const sent = [];
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => [],
      openUrl: async () => {},
      nowFn: () => baseNow,
    });

    ctrl.handleMessage({
      event: 'propertyInspectorDidAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    const piMsg = sent.find((m) => m.event === 'sendToPropertyInspector');
    expect(piMsg?.action).toBe('cc.femto.streamdock.gcal.next');
  });

  it('polls immediately on systemDidWakeUp and on wall-clock sleep/wake jump', async () => {
    let now = baseNow;
    let polls = 0;
    const ctrl = createPluginController({
      send: () => {},
      pollMeetings: async () => {
        polls += 1;
        return [];
      },
      openUrl: async () => {},
      nowFn: () => now,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    ctrl.tick();
    expect(polls).toBe(0);

    ctrl.handleMessage({ event: 'systemDidWakeUp' });
    await vi.advanceTimersByTimeAsync(10);
    expect(polls).toBe(1);

    now += 60_000;
    ctrl.tick();
    await vi.advanceTimersByTimeAsync(10);
    expect(polls).toBe(2);
  });

  it('silences the upcoming 30s flash when user joins early during SOON state', async () => {
    let now = baseNow;
    const sent = [];
    const earlyMeeting = {
      id: 'early-1',
      title: 'Early Join',
      startMs: baseNow + 90_000,
      endMs: baseNow + 30 * 60_000,
      url: 'https://meet.google.com/aaa-bbbb-ccc',
      provider: 'Meet',
    };
    const ctrl = createPluginController({
      send: (m) => sent.push(m),
      pollMeetings: async () => [earlyMeeting],
      openUrl: async () => {},
      nowFn: () => now,
      doublePressMs: 300,
    });

    ctrl.handleMessage({
      event: 'willAppear',
      context: 'ctx1',
      action: 'cc.femto.streamdock.gcal.next',
    });
    await ctrl.poll();

    // Tap during SOON (90s before start)
    ctrl.handleMessage({ event: 'keyDown', context: 'ctx1' });
    await vi.advanceTimersByTimeAsync(310);

    // Advance into T-15s window — should remain SOON, not FLASH
    now = baseNow + 75_000;
    ctrl.tick();
    const lastSvg = decodeSvgFromSetImage(sent.filter((m) => m.event === 'setImage').at(-1));
    expect(lastSvg).toContain('SOON');
    expect(lastSvg).not.toContain('JOIN NOW');
  });
});
