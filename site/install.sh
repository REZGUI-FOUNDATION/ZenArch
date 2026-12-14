#!/bin/sh
# ZenArch installer for macOS and Linux (#111).
#   curl -fsSL https://rezgui-foundation.github.io/ZenArch/install.sh | sh
# It checks for Node.js 24 or newer and stops with the exact command to get it if missing (it never installs Node).
# Then it runs `npm install -g zenarch`, or installs the GitHub Release package if zenarch is not on npm yet.
# ZENARCH_PACKAGE=<file, URL or npm spec> installs that instead (for testing a local `npm pack` output).
# At the end it starts ZenArch: the desktop icon, autostart at login, and the cockpit opens in your browser (P1-060).
# ZENARCH_NO_START=1 skips that last step (CI and tests).
# Read it before you run it: it is short on purpose.
set -eu

VERSION="${ZENARCH_VERSION:-0.1.0}"
TARBALL="https://github.com/REZGUI-FOUNDATION/ZenArch/releases/download/v${VERSION}/zenarch-${VERSION}.tgz"

need_node() {
  echo "ZenArch needs Node.js 24 or newer. $1"
  echo "Get it with one of these, then run this installer again:"
  if [ "$(uname -s)" = "Darwin" ]; then
    echo "  brew install node"
  fi
  echo "  nvm:  nvm install 24      (https://github.com/nvm-sh/nvm)"
  echo "  fnm:  fnm install 24      (https://github.com/Schniz/fnm)"
  echo "  or download it from https://nodejs.org/"
  exit 1
}

command -v node >/dev/null 2>&1 || need_node "Node.js was not found."
command -v npm >/dev/null 2>&1 || need_node "npm was not found."
MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$MAJOR" -ge 24 ] 2>/dev/null || need_node "You have Node.js $(node -v)."

if [ -n "${ZENARCH_PACKAGE:-}" ]; then
  SOURCE="$ZENARCH_PACKAGE"
elif npm view zenarch version >/dev/null 2>&1; then
  SOURCE="zenarch"
else
  echo "zenarch is not on npm yet: installing the GitHub Release package v${VERSION}."
  SOURCE="$TARBALL"
fi

echo "Running: npm install -g $SOURCE"
if ! npm install -g "$SOURCE"; then
  echo ""
  echo "The install failed. If the error says EACCES (permission denied), your npm global folder needs admin rights."
  echo "Use a Node version manager (nvm or fnm) instead of sudo, then run this installer again."
  exit 1
fi

echo ""
echo "ZenArch $(zenarch --version 2>/dev/null || echo "$VERSION") is installed."
if [ -n "${ZENARCH_NO_START:-}" ]; then
  echo "  Start it with:           zenarch"
  echo "  Watch Claude Code:       zenarch setup"
  exit 0
fi
# First run: adds the desktop icon and autostart at login, then opens the cockpit (nothing to type).
if ! zenarch; then
  echo "ZenArch did not start: run zenarch doctor to see why."
  exit 1
fi
echo "  Next time: the ZenArch icon in your apps menu. Watch Claude Code: zenarch setup"
