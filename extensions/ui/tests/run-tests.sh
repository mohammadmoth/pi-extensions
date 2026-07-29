#!/bin/sh
set -eu

UI_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
EXTENSIONS_DIR=$(dirname -- "$UI_DIR")
MODULES="$EXTENSIONS_DIR/node_modules"

if [ -e "$MODULES" ]; then
  echo "Refusing to overwrite pre-existing temporary module path $MODULES" >&2
  exit 1
fi

PI_BIN=$(command -v pi)
PI_ENTRY=$(readlink -f "$PI_BIN")
PI_ROOT=$(CDPATH= cd -- "$(dirname -- "$PI_ENTRY")/.." && pwd)
PI_TUI_ROOT="$PI_ROOT/node_modules/@earendil-works/pi-tui"
NODE_TYPES_ROOT="$PI_ROOT/node_modules/@types/node"

if [ ! -f "$PI_ROOT/package.json" ] || \
   [ ! -f "$PI_TUI_ROOT/package.json" ] || \
   [ ! -f "$NODE_TYPES_ROOT/package.json" ]; then
  echo "Could not resolve installed Pi packages or Node types from $PI_BIN" >&2
  exit 1
fi

cleanup() {
  rm -rf "$MODULES"
}
trap cleanup EXIT HUP INT TERM

mkdir -p "$MODULES/@earendil-works" "$MODULES/@types"
ln -s "$PI_ROOT" "$MODULES/@earendil-works/pi-coding-agent"
ln -s "$PI_TUI_ROOT" "$MODULES/@earendil-works/pi-tui"
ln -s "$NODE_TYPES_ROOT" "$MODULES/@types/node"

cd "$UI_DIR"
npx --yes --package typescript@5.9.3 tsc \
  --noEmit \
  --target ES2022 \
  --module NodeNext \
  --moduleResolution NodeNext \
  --allowImportingTsExtensions \
  --skipLibCheck \
  --types node \
  *.ts tests/*.test.ts
node --experimental-strip-types --test tests/*.test.ts
