import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STYLE,
  normalizeStyle,
  renderKey,
  renderTileDataUri,
  renderTileSvg,
  VALID_STYLES,
} from '../cc.femto.streamdock.gcal.sdPlugin/plugin/render.js';

const baseMeeting = {
  id: 'm1',
  title: 'Design Review',
  startMs: Date.parse('2026-12-21T16:15:00Z'),
  endMs: Date.parse('2026-12-21T16:45:00Z'),
  url: 'https://meet.google.com/abc-defg-hij',
  provider: 'Meet',
};

describe('normalizeStyle', () => {
  it('accepts all 7 styles and defaults unknown values to herdr', () => {
    expect(VALID_STYLES).toEqual(['herdr', 'signal', 'flood', 'minimal', 'pop', 'crt', 'neon']);
    expect(DEFAULT_STYLE).toBe('herdr');
    for (const style of VALID_STYLES) {
      expect(normalizeStyle(style.toUpperCase())).toBe(style);
    }
    expect(normalizeStyle('unknown')).toBe('herdr');
  });
});

describe('renderTileSvg & renderKey', () => {
  const states = [
    {
      mode: 'UPCOMING',
      meeting: baseMeeting,
      countdownText: '14m',
      startTimeText: '11:15',
      cycleLabel: '',
      flashAlert: false,
    },
    {
      mode: 'SOON',
      meeting: baseMeeting,
      countdownText: '2m',
      startTimeText: '11:15',
      cycleLabel: '',
      flashAlert: false,
    },
    {
      mode: 'FLASH',
      meeting: baseMeeting,
      countdownText: '18s',
      startTimeText: '11:15',
      cycleLabel: '',
      flashAlert: true,
    },
    {
      mode: 'FLASH',
      meeting: baseMeeting,
      countdownText: '18s',
      startTimeText: '11:15',
      cycleLabel: '',
      flashAlert: false,
    },
    {
      mode: 'LIVE',
      meeting: { ...baseMeeting, provider: 'Zoom' },
      countdownText: 'LIVE',
      startTimeText: '11:15',
      cycleLabel: '',
      flashAlert: false,
    },
    {
      mode: 'CYCLED',
      meeting: { ...baseMeeting, title: '1:1 w/ Alex', provider: 'Zoom' },
      countdownText: '1h 30m',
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
    {
      mode: 'AUTH',
      meeting: null,
      countdownText: 'SIGN IN',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
    },
    {
      mode: 'OFFLINE',
      meeting: null,
      countdownText: 'OFFLINE',
      startTimeText: '',
      cycleLabel: '',
      flashAlert: false,
    },
  ];

  it('renders valid 144x144 SVG across all 7 styles and all states', () => {
    for (const style of VALID_STYLES) {
      for (const state of states) {
        const svg = renderTileSvg(state, style);
        expect(svg).toContain('<svg');
        expect(svg).toContain('viewBox="0 0 144 144"');
        expect(svg).toContain('</svg>');
      }
    }
  });

  it('produces distinct SVGs and render keys for FLASH alert vs normal phase', () => {
    const alertState = states[2];
    const normalState = states[3];
    for (const style of VALID_STYLES) {
      expect(renderKey(alertState, style)).not.toBe(renderKey(normalState, style));
      expect(renderTileSvg(alertState, style)).not.toBe(renderTileSvg(normalState, style));
    }
  });

  it('XML-escapes titles, wraps long titles across 2 lines, and includes provider & cycle badges', () => {
    const svg = renderTileSvg(
      {
        mode: 'CYCLED',
        meeting: {
          ...baseMeeting,
          title: 'Q4 & <Ops> Architecture Review Session',
          provider: 'Zoom',
        },
        countdownText: '1h 30m',
        startTimeText: '14:30',
        cycleLabel: '2/5',
        flashAlert: false,
      },
      'herdr',
    );
    expect(svg).toContain('&lt;Ops&gt;');
    expect(svg).toContain('&amp;');
    expect(svg).toContain('…');
    expect(svg).toContain('Zoom');
    expect(svg).toContain('2/5');
    expect(svg).toContain('14:30');
  });

  it('encodes renderTileDataUri as base64 SVG data URI', () => {
    const uri = renderTileDataUri(states[0], 'neon');
    expect(uri.startsWith('data:image/svg+xml;base64,')).toBe(true);
  });
});
