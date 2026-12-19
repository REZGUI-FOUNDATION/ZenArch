#!/bin/sh
# ZenArch installer for macOS and Linux (#111).
#   curl -fsSL https://rezgui-foundation.github.io/ZenArch/install.sh | sh
# It checks for Node.js 24 or newer and stops with the exact command to get it if missing (it never installs Node).
# Then it installs zenarch from npm. ZENARCH_VERSION=<x.y.z> picks a version; the default is the latest one.
# ZENARCH_PACKAGE=<file, URL or npm spec> installs that instead (for testing a local `npm pack` output).
# At the end it starts ZenArch: the desktop icon, autostart at login, and the cockpit opens in your browser (P1-060).
# ZENARCH_NO_START=1 skips that last step (CI and tests).
# With Claude Code installed, it also runs `zenarch channel --yes --no-admin`: the ZenArch skill and tools for Claude Code, no sudo prompt.
# The screen shows the ZenArch mark and one line per step (P1-062); NO_COLOR=1 turns colour off.
# Read it before you run it: it is short on purpose.
set -eu

VERSION="${ZENARCH_VERSION:-latest}"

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

# Branded screen (P1-062): the ZenArch mark, brand colours, one line per step with a tick.
# Colour only on a terminal; NO_COLOR turns it off. Unicode only in a UTF-8 locale, else plain ASCII.
T="" I="" D="" R="" LIVE=""
if [ -t 1 ]; then LIVE=1; fi
if [ -n "$LIVE" ] && [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != "dumb" ]; then
  case "${COLORTERM:-}" in
    truecolor|24bit) T='\033[38;2;255;107;74m' I='\033[38;2;246;244;239m' D='\033[38;2;138;143;152m' ;;
    *) T='\033[38;5;209m' I='\033[38;5;255m' D='\033[38;5;245m' ;;
  esac
  R='\033[0m'
fi
case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in
  *UTF-8*|*utf-8*|*UTF8*|*utf8*) ARC1='▄▄▄▄▄' ARC2L='▄▀' ARC2R='▀▄' DOT='●' TICK='✓' WAIT='○' ;;
  *) ARC1='_____' ARC2L=' /' ARC2R='\ ' DOT='o' TICK='+' WAIT='.' ;;
esac
show_mark() {
  printf '\n%b      %s%b\n' "$T" "$ARC1" "$R"
  printf '%b    %s     %s%b    %bZenArch%b\n' "$T" "$ARC2L" "$ARC2R" "$R" "$I" "$R"
  printf '%b    %s   %s   %s%b    %bthe human gateway to everything%b\n\n' "$I" "$DOT" "$DOT" "$DOT" "$R" "$D" "$R"
}
# A step shows a dim circle while it runs; done writes over it with a tick.
step() { if [ -n "$LIVE" ]; then printf '%b  %s %s%b' "$D" "$WAIT" "$1" "$R"; fi; }
done_step() {
  if [ -n "$LIVE" ]; then printf '\r'; fi
  printf '%b  %s %b%s%b  %s%b\n' "$T" "$TICK" "$I" "$1" "$D" "${2:-}" "$R"
}
fail_step() {
  if [ -n "$LIVE" ]; then printf '\r'; fi
  printf '%b  x %s%b\n  %s\n' "$T" "$1" "$R" "$2"
}

show_mark
done_step "Node.js" "$(node -v)"

SOURCE="${ZENARCH_PACKAGE:-zenarch@$VERSION}"

# An upgrade: a server of the old version may be running; it is restarted below so the new one runs.
UPGRADE=""; command -v zenarch >/dev/null 2>&1 && UPGRADE=1
step "ZenArch"
if ! OUT="$(npm install -g "$SOURCE" --no-fund --no-audit --loglevel=error 2>&1)"; then
  fail_step "ZenArch" "The install failed. npm said:"
  printf '%s\n\n' "$OUT"
  echo "If the error says EACCES (permission denied), your npm global folder needs admin rights."
  echo "Use a Node version manager (nvm or fnm) instead of sudo, then run this installer again."
  exit 1
fi
done_step "ZenArch $(zenarch --version 2>/dev/null || echo "$VERSION")" "npm install -g $SOURCE"

# With Claude Code here, add the ZenArch plugin (skill and read-only tools). No sudo prompt: the cockpit chat runs
# Claude Code headless and needs no channel (19/12/2026). Never fatal.
if command -v claude >/dev/null 2>&1; then
  step "ZenArch in Claude Code"
  CODE=0
  OUT="$(zenarch channel --yes --no-admin 2>&1)" || CODE=$?
  if [ "$CODE" -eq 0 ]; then
    done_step "ZenArch in Claude Code" "skill and tools added"
  elif [ "$CODE" -eq 2 ]; then
    # A ZenArch older than this flag (0.2.2 and before). Skipped; nothing else depends on it.
    done_step "ZenArch in Claude Code" "skipped: comes with the next ZenArch version"
  else
    fail_step "ZenArch in Claude Code" "Not added: the cockpit chat still works. Details:"
    printf '%s\n' "$OUT"
  fi
fi

if [ -n "${ZENARCH_NO_START:-}" ]; then
  printf '\n%b  Ready. Start it with: zenarch%b\n' "$I" "$R"
  exit 0
fi
# First run: adds the desktop icon and autostart at login, then opens the cockpit (nothing to type).
step "Starting"
if [ -n "$UPGRADE" ]; then START="zenarch restart"; else START="zenarch"; fi
if ! OUT="$($START 2>&1)"; then
  fail_step "Starting" "ZenArch did not start. Run zenarch doctor to see why."
  printf '%s\n' "$OUT"
  exit 1
fi
done_step "Open in your browser" "icon and autostart at login"
printf '\n%b  Ready. Next time, open ZenArch from its icon in your apps menu.%b\n' "$I" "$R"
