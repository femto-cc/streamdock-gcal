#!/usr/bin/env node
const readline = require('node:readline/promises');
const { stdin: input, stdout: output } = require('node:process');
const {
  DEFAULT_AUTH_PATH,
  readAuthConfig,
  runLoopbackAuthFlow,
} = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/auth');
const { openMeetingUrl } = require('../cc.femto.streamdock.gcal.sdPlugin/plugin/gcal');

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--client-id') out.clientId = argv[++i];
    else if (argv[i] === '--client-secret') out.clientSecret = argv[++i];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  const existing = readAuthConfig(DEFAULT_AUTH_PATH) || {};
  let clientId = args.clientId || process.env.GCAL_CLIENT_ID || existing.clientId || '';
  let clientSecret =
    args.clientSecret || process.env.GCAL_CLIENT_SECRET || existing.clientSecret || '';

  if (!clientId) {
    const rl = readline.createInterface({ input, output });
    try {
      clientId = (await rl.question('Google OAuth Client ID: ')).trim();
      if (!clientSecret) {
        clientSecret = (await rl.question('Google OAuth Client Secret: ')).trim();
      }
    } finally {
      rl.close();
    }
  }

  console.log('Opening Google sign-in in your browser...');
  await runLoopbackAuthFlow({
    clientId,
    clientSecret,
    openUrl: (url) => openMeetingUrl(url),
  });
  console.log(`Saved Google Calendar tokens to ${DEFAULT_AUTH_PATH}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
