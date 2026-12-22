const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_AUTH_PATH = path.join(os.homedir(), '.config', 'streamdock-gcal', 'auth.json');
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const EXPIRY_BUFFER_MS = 60_000;

class AuthRequiredError extends Error {
  constructor(message = 'Google Calendar authentication required') {
    super(message);
    this.name = 'AuthRequiredError';
    this.code = 'AUTH_REQUIRED';
  }
}

class AuthRevokedError extends Error {
  constructor(message = 'Google Calendar token expired or revoked') {
    super(message);
    this.name = 'AuthRevokedError';
    this.code = 'AUTH_REVOKED';
  }
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function readAuthConfig(filePath = DEFAULT_AUTH_PATH) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      clientId: parsed.clientId || '',
      clientSecret: parsed.clientSecret || '',
      accessToken: parsed.accessToken || null,
      refreshToken: parsed.refreshToken || null,
      expiryDate: Number.isFinite(parsed.expiryDate) ? parsed.expiryDate : 0,
    };
  } catch {
    return null;
  }
}

function writeAuthConfig(data, filePath = DEFAULT_AUTH_PATH) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const payload = JSON.stringify(
    {
      clientId: data.clientId || '',
      clientSecret: data.clientSecret || '',
      accessToken: data.accessToken || null,
      refreshToken: data.refreshToken || null,
      expiryDate: Number.isFinite(data.expiryDate) ? data.expiryDate : 0,
    },
    null,
    2,
  );
  fs.writeFileSync(filePath, `${payload}\n`, { encoding: 'utf8', mode: 0o600 });
  if (process.platform !== 'win32') {
    fs.chmodSync(dir, 0o700);
    fs.chmodSync(filePath, 0o600);
  }
}

function clearTokens(filePath = DEFAULT_AUTH_PATH) {
  const existing = readAuthConfig(filePath) || {};
  writeAuthConfig(
    {
      clientId: existing.clientId || '',
      clientSecret: existing.clientSecret || '',
      accessToken: null,
      refreshToken: null,
      expiryDate: 0,
    },
    filePath,
  );
}

function buildAuthUrl({ clientId, redirectUri, state, codeChallenge }) {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', CALENDAR_SCOPE);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

async function exchangeCodeForTokens({
  clientId,
  clientSecret,
  code,
  codeVerifier,
  redirectUri,
  fetchFn = globalThis.fetch,
  nowFn = Date.now,
}) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret || '',
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const res = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      json.error_description || json.error || `Token exchange failed (${res.status})`,
    );
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || null,
    expiryDate: nowFn() + Number(json.expires_in || 3600) * 1000,
  };
}

async function refreshAccessToken({
  clientId,
  clientSecret,
  refreshToken,
  fetchFn = globalThis.fetch,
  nowFn = Date.now,
}) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret || '',
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (
      (res.status === 400 || res.status === 401) &&
      (json.error === 'invalid_grant' || json.error === 'invalid_client')
    ) {
      throw new AuthRevokedError(json.error_description || 'Refresh token or OAuth client revoked');
    }
    throw new Error(json.error_description || json.error || `Token refresh failed (${res.status})`);
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || refreshToken,
    expiryDate: nowFn() + Number(json.expires_in || 3600) * 1000,
  };
}

async function ensureValidAccessToken({
  filePath = DEFAULT_AUTH_PATH,
  fetchFn = globalThis.fetch,
  nowFn = Date.now,
  forceRefresh = false,
} = {}) {
  const config = readAuthConfig(filePath);
  if (!config?.clientId || (!config.accessToken && !config.refreshToken)) {
    throw new AuthRequiredError();
  }

  const now = nowFn();
  if (!forceRefresh && config.accessToken && config.expiryDate - now > EXPIRY_BUFFER_MS) {
    return { accessToken: config.accessToken, config };
  }

  if (!config.refreshToken) {
    throw new AuthRequiredError('Missing refresh token');
  }

  const refreshed = await refreshAccessToken({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    refreshToken: config.refreshToken,
    fetchFn,
    nowFn,
  });

  const next = {
    ...config,
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiryDate: refreshed.expiryDate,
  };
  writeAuthConfig(next, filePath);
  return { accessToken: next.accessToken, config: next };
}

async function runLoopbackAuthFlow({
  clientId,
  clientSecret = '',
  openUrl,
  filePath = DEFAULT_AUTH_PATH,
  fetchFn = globalThis.fetch,
  nowFn = Date.now,
  timeoutMs = 180_000,
}) {
  if (!clientId) throw new Error('Google OAuth Client ID is required');

  const { verifier, challenge } = createPkcePair();
  const state = base64Url(crypto.randomBytes(16));

  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname !== '/callback') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const err = reqUrl.searchParams.get('error');
    const returnedState = reqUrl.searchParams.get('state');
    const code = reqUrl.searchParams.get('code');

    if (returnedState !== state) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Invalid OAuth callback</h1><p>State mismatch. You can close this tab.</p>');
      return;
    }

    if (err) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Google Calendar sign-in failed</h1><p>You can close this tab.</p>');
      rejectCode(new Error(`OAuth error: ${err}`));
      return;
    }

    if (!code) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Invalid OAuth callback</h1><p>Missing code. You can close this tab.</p>');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<h1>Signed in to Google Calendar</h1><p>StreamDock GCal is connected. You can close this tab.</p>',
    );
    resolveCode(code);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address();
  const redirectUri = `http://127.0.0.1:${port}/callback`;
  const authUrl = buildAuthUrl({ clientId, redirectUri, state, codeChallenge: challenge });

  let timer = null;
  try {
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('OAuth sign-in timed out')), timeoutMs);
      timer.unref?.();
    });

    if (typeof openUrl === 'function') {
      await openUrl(authUrl);
    }

    const code = await Promise.race([codePromise, timeoutPromise]);
    const tokens = await exchangeCodeForTokens({
      clientId,
      clientSecret,
      code,
      codeVerifier: verifier,
      redirectUri,
      fetchFn,
      nowFn,
    });

    const existing = readAuthConfig(filePath) || {};
    const saved = {
      clientId,
      clientSecret,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken || existing.refreshToken || null,
      expiryDate: tokens.expiryDate,
    };
    writeAuthConfig(saved, filePath);
    return saved;
  } finally {
    clearTimeout(timer);
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

module.exports = {
  DEFAULT_AUTH_PATH,
  CALENDAR_SCOPE,
  AuthRequiredError,
  AuthRevokedError,
  createPkcePair,
  readAuthConfig,
  writeAuthConfig,
  clearTokens,
  buildAuthUrl,
  exchangeCodeForTokens,
  refreshAccessToken,
  ensureValidAccessToken,
  runLoopbackAuthFlow,
};
