import { describe, expect, it } from 'vitest';
import { getInstallRecipe, HOSTS_BY_OS, OS_LIST } from '../site/install-data.js';

describe('site/install-data.js', () => {
  it('provides valid recipes for every OS and host combination', () => {
    expect(OS_LIST.map((o) => o.id)).toEqual(['macos', 'windows', 'linux']);
    for (const os of OS_LIST) {
      const hosts = HOSTS_BY_OS[os.id];
      expect(hosts.length).toBeGreaterThan(0);
      for (const host of hosts) {
        const recipe = getInstallRecipe(os.id, host.id);
        expect(recipe.osId).toBe(os.id);
        expect(recipe.hostId).toBe(host.id);
        expect(recipe.commands.length).toBeGreaterThan(0);
        expect(recipe.destPath).toContain('cc.femto.streamdock.gcal.sdPlugin');
      }
    }
  });

  it('falls back to a valid host when switching OS with an unsupported host selected', () => {
    const recipe = getInstallRecipe('linux', 'all');
    expect(recipe.osId).toBe('linux');
    expect(recipe.hostId).toBe('opendeck');
    expect(recipe.commands).toContain('bash scripts/install.sh opendeck');
  });

  it('keeps working directory at repo root in Windows install commands', () => {
    for (const host of HOSTS_BY_OS.windows) {
      const recipe = getInstallRecipe('windows', host.id);
      expect(recipe.commands.some((cmd) => cmd.startsWith('cd '))).toBe(false);
    }
  });
});
