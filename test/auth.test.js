import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AuthRequiredError,
  AuthRevokedError,
  buildAuthUrl,
  CALENDAR_SCOPE,
  clearTokens,
  createPkcePair,
  ensureValidAccessToken,
  readAuthConfig,
  runLoopbackAuthFlow,
  writeAuthConfig,
} from '../cc.femto.streamdock.gcal.sdPlugin/plugin/auth.js';

const tempDirs = [];

function makeTempAuthPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'streamdock-gcal-auth-'));
  tempDirs.push(dir);
  return path.join(dir, 'auth.json');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('auth config storage', () => {
  it('writes and reads auth config with 0600 permissions on POSIX', () => {
    const filePath = makeTempAuthPath();
    writeAuthConfig(
      {
        clientId: 'cid.apps.googleusercontent.com',
        clientSecret: 'csec',
        accessToken: 'acc',
        refreshToken: 'ref',
        expiryDate: 1234567890,
      },
      filePath,
    );

    const loaded = readAuthConfig(filePath);
    expect(loaded.clientId).toBe('cid.apps.googleusercontent.com');
    expect(loaded.refreshToken).toBe('ref');

    if (process.platform !== 'win32') {
      const mode = fs.statSync(filePath).mode & 0o777;
      expect(mode).toBe(0o600);
      const dirMode = fs.statSync(path.dirname(filePath)).mode & 0o777;
      expect(dirMode).toBe(0o700);
    }

    clearTokens(filePath);
    const afterClear = readAuthConfig(filePath);
    expect(afterClear.clientId).toBe('cid.apps.googleusercontent.com');
    expect(afterClear.accessToken).toBeNull();
    expect(afterClear.refreshToken).toBeNull();
  });
});

describe('PKCE & buildAuthUrl', () => {
  it('builds a Google OAuth URL with S256 PKCE and offline readonly calendar scope', () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).not.toBe(verifier);

    const url = new URL(
      buildAuthUrl({
        clientId: 'cid',
        redirectUri: 'http://127.0.0.1:43210/callback',
        state: 'state123',
        codeChallenge: challenge,
      }),
    );
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('scope')).toBe(CALENDAR_SCOPE);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
  });
});

describe('ensureValidAccessToken', () => {
  it('returns cached token when fresh and refreshes when expired', async () => {
    const filePath = makeTempAuthPath();
    const now = 1_700_000_000_000;
    writeAuthConfig(
      {
        clientId: 'cid',
        clientSecret: 'csec',
        accessToken: 'fresh-token',
        refreshToken: 'ref-1',
        expiryDate: now + 600_000,
      },
      filePath,
    );

    const fresh = await ensureValidAccessToken({ filePath, nowFn: () => now });
    expect(fresh.accessToken).toBe('fresh-token');

    const forced = await ensureValidAccessToken({
      filePath,
      forceRefresh: true,
      nowFn: () => now,
      fetchFn: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'forced-token', expires_in: 3600 }),
      }),
    });
    expect(forced.accessToken).toBe('forced-token');

    writeAuthConfig(
      {
        clientId: 'cid',
        clientSecret: 'csec',
        accessToken: 'old-token',
        refreshToken: 'ref-1',
        expiryDate: now + 10_000,
      },
      filePath,
    );

    const refreshed = await ensureValidAccessToken({
      filePath,
      nowFn: () => now,
      fetchFn: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'new-token', expires_in: 3600 }),
      }),
    });
    expect(refreshed.accessToken).toBe('new-token');
    expect(readAuthConfig(filePath).accessToken).toBe('new-token');
  });

  it('throws AuthRequiredError when missing tokens and AuthRevokedError on invalid_grant', async () => {
    const filePath = makeTempAuthPath();
    await expect(ensureValidAccessToken({ filePath })).rejects.toBeInstanceOf(AuthRequiredError);

    writeAuthConfig(
      {
        clientId: 'cid',
        clientSecret: 'csec',
        accessToken: 'old',
        refreshToken: 'revoked-ref',
        expiryDate: 0,
      },
      filePath,
    );

    await expect(
      ensureValidAccessToken({
        filePath,
        nowFn: () => 1_700_000_000_000,
        fetchFn: async () => ({
          ok: false,
          status: 400,
          json: async () => ({ error: 'invalid_grant', error_description: 'Token revoked' }),
        }),
      }),
    ).rejects.toBeInstanceOf(AuthRevokedError);

    await expect(
      ensureValidAccessToken({
        filePath,
        nowFn: () => 1_700_000_000_000,
        fetchFn: async () => ({
          ok: false,
          status: 401,
          json: async () => ({ error: 'invalid_client', error_description: 'Deleted client' }),
        }),
      }),
    ).rejects.toBeInstanceOf(AuthRevokedError);
  });
});

describe('runLoopbackAuthFlow', () => {
  it('ignores mismatched state callbacks and still completes when valid callback arrives', async () => {
    const filePath = makeTempAuthPath();
    const result = await runLoopbackAuthFlow({
      clientId: 'cid',
      clientSecret: 'csec',
      filePath,
      openUrl: async (authUrl) => {
        const parsed = new URL(authUrl);
        const redirectUri = parsed.searchParams.get('redirect_uri');
        const state = parsed.searchParams.get('state');
        const badRes = await fetch(`${redirectUri}?code=bad&state=wrong-state`);
        expect(badRes.status).toBe(400);
        const cb = `${redirectUri}?code=test-code&state=${encodeURIComponent(state)}`;
        const res = await fetch(cb);
        expect(res.status).toBe(200);
      },
      fetchFn: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'loopback-access',
          refresh_token: 'loopback-refresh',
          expires_in: 3600,
        }),
      }),
    });

    expect(result.accessToken).toBe('loopback-access');
    expect(readAuthConfig(filePath).refreshToken).toBe('loopback-refresh');
  });
});
