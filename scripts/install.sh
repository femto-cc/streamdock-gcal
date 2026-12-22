#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLUGIN_NAME="cc.femto.streamdock.gcal.sdPlugin"
SRC="$ROOT_DIR/$PLUGIN_NAME"
OS_NAME="$(uname -s)"
DEFAULT_TARGET="vsd"
if [[ "$OS_NAME" == "Linux" ]]; then
  DEFAULT_TARGET="opendeck"
fi
TARGET="${1:-$DEFAULT_TARGET}"

if [[ ! -d "$SRC/node_modules" ]]; then
  echo "Installing plugin dependencies..."
  (cd "$SRC" && npm install --omit=dev)
fi

install_to() {
  local label="$1"
  local dest="$2"
  mkdir -p "$(dirname "$dest")"
  rsync -av --delete "$SRC/" "$dest/"
  echo "Installed $PLUGIN_NAME for $label -> $dest"
}

opendeck_dir() {
  if [[ "$OS_NAME" == "Darwin" ]]; then
    echo "$HOME/Library/Application Support/opendeck/plugins/$PLUGIN_NAME"
  else
    echo "$HOME/.config/opendeck/plugins/$PLUGIN_NAME"
  fi
}

case "$TARGET" in
  vsd|vsdcraft)
    install_to "VSD Craft" "$HOME/Library/Application Support/HotSpot/StreamDock/plugins/$PLUGIN_NAME"
    echo "Restart VSD Craft to load the plugin."
    ;;
  elgato)
    install_to "Elgato Stream Deck" "$HOME/Library/Application Support/com.elgato.StreamDeck/Plugins/$PLUGIN_NAME"
    echo "Restart Elgato Stream Deck to load the plugin."
    ;;
  opendeck)
    install_to "OpenDeck" "$(opendeck_dir)"
    echo "Restart OpenDeck to load the plugin."
    ;;
  all)
    if [[ "$OS_NAME" == "Darwin" ]]; then
      install_to "VSD Craft" "$HOME/Library/Application Support/HotSpot/StreamDock/plugins/$PLUGIN_NAME"
      install_to "Elgato Stream Deck" "$HOME/Library/Application Support/com.elgato.StreamDeck/Plugins/$PLUGIN_NAME"
      install_to "OpenDeck" "$(opendeck_dir)"
      echo "Restart VSD Craft / Elgato Stream Deck / OpenDeck to load the plugin."
    else
      install_to "OpenDeck" "$(opendeck_dir)"
      echo "Restart OpenDeck to load the plugin."
    fi
    ;;
  *)
    echo "Usage: $0 [vsd|elgato|opendeck|all]" >&2
    exit 1
    ;;
esac
