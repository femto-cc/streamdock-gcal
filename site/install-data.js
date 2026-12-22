export const OS_LIST = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
];

export const HOSTS_BY_OS = {
  macos: [
    { id: 'vsd', label: 'VSD Craft / StreamDock' },
    { id: 'elgato', label: 'Elgato Stream Deck' },
    { id: 'opendeck', label: 'OpenDeck' },
    { id: 'all', label: 'All Hosts' },
  ],
  windows: [
    { id: 'vsd', label: 'VSD Craft / StreamDock' },
    { id: 'elgato', label: 'Elgato Stream Deck' },
  ],
  linux: [{ id: 'opendeck', label: 'OpenDeck' }],
};

const RECIPES = {
  macos: {
    vsd: {
      destPath:
        '~/Library/Application Support/HotSpot/StreamDock/plugins/cc.femto.streamdock.gcal.sdPlugin',
      commands: ['npm run auth', 'npm run install-plugin'],
      note: 'Restart VSD Craft, then drag Google Calendar -> GCal Next Meeting onto a key.',
    },
    elgato: {
      destPath:
        '~/Library/Application Support/com.elgato.StreamDeck/Plugins/cc.femto.streamdock.gcal.sdPlugin',
      commands: ['npm run auth', 'bash scripts/install.sh elgato'],
      note: 'Restart Elgato Stream Deck 6.5+, then add GCal Next Meeting to any key.',
    },
    opendeck: {
      destPath: '~/Library/Application Support/opendeck/plugins/cc.femto.streamdock.gcal.sdPlugin',
      commands: ['npm run auth', 'bash scripts/install.sh opendeck'],
      note: 'Restart OpenDeck to load the plugin.',
    },
    all: {
      destPath:
        'VSD Craft + Elgato + OpenDeck plugin directories (cc.femto.streamdock.gcal.sdPlugin)',
      commands: ['npm run auth', 'bash scripts/install.sh all'],
      note: 'Installs to all macOS deck hosts at once.',
    },
  },
  windows: {
    vsd: {
      destPath: '%APPDATA%\\HotSpot\\StreamDock\\plugins\\cc.femto.streamdock.gcal.sdPlugin',
      commands: [
        'npm --prefix cc.femto.streamdock.gcal.sdPlugin install --omit=dev',
        'npm run auth',
        'robocopy cc.femto.streamdock.gcal.sdPlugin "%APPDATA%\\HotSpot\\StreamDock\\plugins\\cc.femto.streamdock.gcal.sdPlugin" /MIR',
      ],
      note: 'Restart StreamDock / VSD Craft after copying the plugin folder.',
    },
    elgato: {
      destPath: '%APPDATA%\\Elgato\\StreamDeck\\Plugins\\cc.femto.streamdock.gcal.sdPlugin',
      commands: [
        'npm --prefix cc.femto.streamdock.gcal.sdPlugin install --omit=dev',
        'npm run auth',
        'robocopy cc.femto.streamdock.gcal.sdPlugin "%APPDATA%\\Elgato\\StreamDeck\\Plugins\\cc.femto.streamdock.gcal.sdPlugin" /MIR',
      ],
      note: 'Restart Elgato Stream Deck after copying the plugin folder.',
    },
  },
  linux: {
    opendeck: {
      destPath: '~/.config/opendeck/plugins/cc.femto.streamdock.gcal.sdPlugin',
      commands: ['npm run auth', 'bash scripts/install.sh opendeck'],
      note: 'Restart OpenDeck to load cc.femto.streamdock.gcal.sdPlugin.',
    },
  },
};

export function getInstallRecipe(osId, hostId) {
  const safeOs = RECIPES[osId] ? osId : 'macos';
  const hosts = HOSTS_BY_OS[safeOs];
  const validHost = hosts.some((h) => h.id === hostId) ? hostId : hosts[0].id;
  return {
    osId: safeOs,
    hostId: validHost,
    ...RECIPES[safeOs][validHost],
  };
}
