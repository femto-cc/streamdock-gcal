const WebSocket = require('ws');
const {
  clearTokens,
  ensureValidAccessToken,
  readAuthConfig,
  runLoopbackAuthFlow,
} = require('./auth');
const { fetchTodayMeetings, openMeetingUrl } = require('./gcal');
const { computeTileState, selectActiveList } = require('./meetings');
const { DEFAULT_STYLE, normalizeStyle, renderKey, renderTileDataUri } = require('./render');

const POLL_INTERVAL_MS = 60_000;
const TICK_INTERVAL_MS = 1_000;
const DOUBLE_PRESS_MS = 300;
const CYCLE_RESET_MS = 10_000;
const WAKE_JUMP_MS = 15_000;
const DEFAULT_ACTION_UUID = 'cc.femto.streamdock.gcal.next';

function parseCliArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '-port') out.port = argv[++i];
    else if (flag === '-pluginUUID') out.pluginUUID = argv[++i];
    else if (flag === '-registerEvent') out.registerEvent = argv[++i];
    else if (flag === '-info') out.info = argv[++i];
  }
  return out;
}

async function defaultPollMeetings({ calendarId, nowMs }) {
  const { accessToken } = await ensureValidAccessToken();
  try {
    return await fetchTodayMeetings({ accessToken, calendarId, nowMs });
  } catch (err) {
    if (err?.code !== 'AUTH_REVOKED') throw err;
    const { accessToken: refreshedToken } = await ensureValidAccessToken({ forceRefresh: true });
    return fetchTodayMeetings({ accessToken: refreshedToken, calendarId, nowMs });
  }
}

function defaultGetAuthStatus() {
  const cfg = readAuthConfig();
  return {
    signedIn: Boolean(cfg?.refreshToken || cfg?.accessToken),
    clientId: cfg?.clientId || '',
    hasClientSecret: Boolean(cfg?.clientSecret),
  };
}

function defaultGetStoredCreds() {
  const cfg = readAuthConfig();
  return {
    clientId: cfg?.clientId || '',
    clientSecret: cfg?.clientSecret || '',
  };
}

function createPluginController({
  send,
  pollMeetings = defaultPollMeetings,
  openUrl = openMeetingUrl,
  startAuth = ({ clientId, clientSecret }) =>
    runLoopbackAuthFlow({ clientId, clientSecret, openUrl }),
  signOut = () => clearTokens(),
  getAuthStatus = defaultGetAuthStatus,
  getStoredCreds = defaultGetStoredCreds,
  nowFn = Date.now,
  doublePressMs = DOUBLE_PRESS_MS,
  cycleResetMs = CYCLE_RESET_MS,
} = {}) {
  const contexts = new Set();
  const actionByContext = new Map();
  const contextState = new Map();
  const lastRenderKey = new Map();
  const dismissedIds = new Set();

  let tileStyle = DEFAULT_STYLE;
  let calendarId = 'primary';
  let meetings = null;
  let authStatus = 'ok';
  let offline = false;
  let flashPhase = false;
  let lastTickMs = null;
  let authInProgress = false;
  let pollInFlight = false;

  function getContextState(context) {
    let st = contextState.get(context);
    if (!st) {
      st = {
        cycleIndex: 0,
        pendingTapTimer: null,
        cycleResetTimer: null,
      };
      contextState.set(context, st);
    }
    return st;
  }

  function clearContextTimers(st) {
    if (!st) return;
    clearTimeout(st.pendingTapTimer);
    st.pendingTapTimer = null;
    clearTimeout(st.cycleResetTimer);
    st.cycleResetTimer = null;
  }

  function getTileStateForContext(context) {
    const st = getContextState(context);
    return computeTileState(meetings, {
      nowMs: nowFn(),
      cycleIndex: st.cycleIndex,
      flashPhase,
      dismissedIds,
      authStatus,
      offline,
    });
  }

  function renderContext(context) {
    const tileState = getTileStateForContext(context);
    const key = renderKey(tileState, tileStyle);
    if (lastRenderKey.get(context) === key) return;
    lastRenderKey.set(context, key);
    send({
      event: 'setImage',
      context,
      payload: {
        image: renderTileDataUri(tileState, tileStyle),
        target: 0,
      },
    });
  }

  function renderAll() {
    for (const ctx of contexts) {
      renderContext(ctx);
    }
  }

  function sendStatusToInspector(context, extra = {}) {
    if (!context) return;
    const status = getAuthStatus();
    send({
      event: 'sendToPropertyInspector',
      action: actionByContext.get(context) || DEFAULT_ACTION_UUID,
      context,
      payload: {
        type: 'status',
        signedIn: authStatus === 'ok' && status.signedIn,
        authStatus,
        offline,
        clientId: status.clientId || '',
        hasClientSecret: Boolean(status.hasClientSecret),
        calendarId,
        style: tileStyle,
        ...extra,
      },
    });
  }

  async function poll() {
    if (pollInFlight) return;
    pollInFlight = true;
    try {
      const next = await pollMeetings({ calendarId, nowMs: nowFn() });
      meetings = Array.isArray(next) ? next : [];
      authStatus = 'ok';
      offline = false;
    } catch (err) {
      if (err?.code === 'AUTH_REQUIRED' || err?.code === 'AUTH_REVOKED') {
        authStatus = err.code === 'AUTH_REVOKED' ? 'revoked' : 'required';
        meetings = null;
        offline = false;
      } else {
        offline = true;
      }
    } finally {
      pollInFlight = false;
      renderAll();
    }
  }

  function tick() {
    const now = nowFn();
    const jumped = lastTickMs !== null && now - lastTickMs > WAKE_JUMP_MS;
    lastTickMs = now;
    flashPhase = !flashPhase;
    renderAll();
    if (jumped) {
      poll();
    }
  }

  function scheduleCycleReset(context) {
    const st = getContextState(context);
    clearTimeout(st.cycleResetTimer);
    st.cycleResetTimer = setTimeout(() => {
      st.cycleResetTimer = null;
      st.cycleIndex = 0;
      renderContext(context);
    }, cycleResetMs);
    st.cycleResetTimer.unref?.();
  }

  function handleSingleTap(context) {
    const tileState = getTileStateForContext(context);
    if (!tileState.meeting) return;
    if (tileState.mode === 'FLASH' || tileState.mode === 'SOON') {
      dismissedIds.add(tileState.meeting.id);
      renderContext(context);
    }
    if (tileState.meeting.url) {
      Promise.resolve(openUrl(tileState.meeting.url)).catch(() => {});
    }
  }

  function handleDoubleTap(context) {
    const ordered = selectActiveList(meetings || [], nowFn());
    if (ordered.length <= 1) return;
    const st = getContextState(context);
    st.cycleIndex = (st.cycleIndex + 1) % ordered.length;
    if (st.cycleIndex > 0) {
      scheduleCycleReset(context);
    } else {
      clearTimeout(st.cycleResetTimer);
      st.cycleResetTimer = null;
    }
    renderContext(context);
  }

  function handleKeyDown(context) {
    const st = getContextState(context);
    if (st.pendingTapTimer) {
      clearTimeout(st.pendingTapTimer);
      st.pendingTapTimer = null;
      handleDoubleTap(context);
      return;
    }
    st.pendingTapTimer = setTimeout(() => {
      st.pendingTapTimer = null;
      handleSingleTap(context);
    }, doublePressMs);
    st.pendingTapTimer.unref?.();
  }

  function handleInspectorMessage(context, payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'getStatus') {
      sendStatusToInspector(context);
      return;
    }
    if (payload.type === 'refresh') {
      poll().then(() => sendStatusToInspector(context));
      return;
    }
    if (payload.type === 'signOut') {
      Promise.resolve(signOut())
        .then(() => {
          authStatus = 'required';
          meetings = null;
          renderAll();
          sendStatusToInspector(context, { message: 'Signed out' });
        })
        .catch((err) => {
          sendStatusToInspector(context, { error: err?.message || 'Sign out failed' });
        });
      return;
    }
    if (payload.type === 'signIn') {
      if (authInProgress) return;
      authInProgress = true;
      sendStatusToInspector(context, { message: 'Waiting for Google sign-in in browser...' });
      const stored = getStoredCreds() || {};
      Promise.resolve(
        startAuth({
          clientId: String(payload.clientId || '').trim() || stored.clientId || '',
          clientSecret: String(payload.clientSecret || '').trim() || stored.clientSecret || '',
        }),
      )
        .then(async () => {
          authStatus = 'ok';
          await poll();
          sendStatusToInspector(context, { message: 'Connected to Google Calendar' });
        })
        .catch((err) => {
          sendStatusToInspector(context, { error: err?.message || 'Sign in failed' });
        })
        .finally(() => {
          authInProgress = false;
        });
    }
  }

  function applyGlobalSettings(settings) {
    if (!settings || typeof settings !== 'object') return;
    const nextStyle = normalizeStyle(settings.style);
    const nextCalendarId =
      typeof settings.calendarId === 'string' && settings.calendarId.trim()
        ? settings.calendarId.trim()
        : 'primary';
    const calendarChanged = nextCalendarId !== calendarId;
    tileStyle = nextStyle;
    calendarId = nextCalendarId;
    if (calendarChanged) {
      poll();
    } else {
      renderAll();
    }
  }

  function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.event) {
      case 'willAppear':
        contexts.add(msg.context);
        if (msg.action) actionByContext.set(msg.context, msg.action);
        lastRenderKey.delete(msg.context);
        renderContext(msg.context);
        break;
      case 'willDisappear':
        contexts.delete(msg.context);
        actionByContext.delete(msg.context);
        lastRenderKey.delete(msg.context);
        clearContextTimers(contextState.get(msg.context));
        contextState.delete(msg.context);
        break;
      case 'keyDown':
        handleKeyDown(msg.context);
        break;
      case 'didReceiveGlobalSettings':
        applyGlobalSettings(msg.payload?.settings);
        break;
      case 'systemDidWakeUp':
        poll();
        break;
      case 'propertyInspectorDidAppear':
        if (msg.action) actionByContext.set(msg.context, msg.action);
        sendStatusToInspector(msg.context);
        break;
      case 'sendToPlugin':
        if (msg.action) actionByContext.set(msg.context, msg.action);
        handleInspectorMessage(msg.context, msg.payload);
        break;
      default:
        break;
    }
  }

  function destroy() {
    for (const st of contextState.values()) {
      clearContextTimers(st);
    }
    contextState.clear();
    contexts.clear();
  }

  return {
    handleMessage,
    poll,
    tick,
    renderAll,
    destroy,
  };
}

function connectStreamDock(argv = process.argv) {
  const args = parseCliArgs(argv);
  if (!args.port || !args.pluginUUID || !args.registerEvent) {
    console.error('Missing required StreamDock CLI arguments (-port, -pluginUUID, -registerEvent)');
    process.exit(1);
  }

  const ws = new WebSocket(`ws://127.0.0.1:${args.port}`);
  const send = (payload) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const controller = createPluginController({ send });
  let pollTimer = null;
  let tickTimer = null;

  ws.on('open', () => {
    send({ event: args.registerEvent, uuid: args.pluginUUID });
    send({ event: 'getGlobalSettings', context: args.pluginUUID });
    controller.poll();
    pollTimer = setInterval(() => controller.poll(), POLL_INTERVAL_MS);
    tickTimer = setInterval(() => controller.tick(), TICK_INTERVAL_MS);
  });

  ws.on('message', (data) => {
    try {
      controller.handleMessage(JSON.parse(String(data)));
    } catch {}
  });

  ws.on('close', () => {
    clearInterval(pollTimer);
    clearInterval(tickTimer);
    controller.destroy();
  });

  return { ws, controller };
}

if (require.main === module) {
  connectStreamDock(process.argv);
}

module.exports = {
  POLL_INTERVAL_MS,
  TICK_INTERVAL_MS,
  DOUBLE_PRESS_MS,
  CYCLE_RESET_MS,
  parseCliArgs,
  createPluginController,
  connectStreamDock,
};
