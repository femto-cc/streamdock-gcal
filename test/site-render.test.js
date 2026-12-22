import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const pluginRender = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/render');

describe('site/render.esm.js sync', () => {
  it('exports browser-safe ES module matching plugin render.js across all styles', async () => {
    const esmPath = path.resolve(__dirname, '../site/render.esm.js');
    const source = fs.readFileSync(esmPath, 'utf8');
    expect(source).not.toContain('Buffer.from');
    expect(source).not.toContain('module.exports');

    const siteRender = await import('../site/render.esm.js');
    expect(siteRender.VALID_STYLES).toEqual(pluginRender.VALID_STYLES);

    const sample = {
      mode: 'FLASH',
      meeting: { id: 'm1', title: 'Design Review', provider: 'Meet' },
      countdownText: '18s',
      startTimeText: '11:00',
      cycleLabel: '',
      flashAlert: true,
    };

    for (const style of pluginRender.VALID_STYLES) {
      expect(siteRender.renderTileSvg(sample, style)).toBe(
        pluginRender.renderTileSvg(sample, style),
      );
    }
  });
});
