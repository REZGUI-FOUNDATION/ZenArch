#!/bin/sh
# P5-033: from a Linux machine with no Node.js to a running `zenarch doctor` in two commands.
# CI runs it in a fresh container (see .github/workflows/test.yml, job clean-linux). It needs sh, curl,
# tar, gzip and sha256sum; it writes only under $HOME. Usage: sh clean-install.sh <path to zenarch-*.tgz>
set -eu
pkg="$1"
if command -v node >/dev/null 2>&1; then echo "not clean: node is on PATH" >&2; exit 2; fi

# Before: the installer stops, exit 1, and says how to get Node.js.
set +e
before="$(sh site/install.sh 2>&1)"
code=$?
set -e
printf '%s\n' "$before"
[ "$code" -eq 1 ] || { echo "the installer did not stop (exit $code)" >&2; exit 1; }
printf '%s' "$before" | grep -q "https://nodejs.org/"

# Command 1: get Node.js 24 from the address the installer printed (the official build, checksum checked).
base="https://nodejs.org/dist/latest-v24.x"
name="$(curl -fsSL "$base/SHASUMS256.txt" | grep -o 'node-v24[.0-9]*-linux-x64\.tar\.gz' | head -n 1)"
curl -fsSL -o "$HOME/$name" "$base/$name"
(cd "$HOME" && curl -fsSL "$base/SHASUMS256.txt" | grep " $name\$" | sha256sum -c -)
mkdir -p "$HOME/node" && tar -xzf "$HOME/$name" -C "$HOME/node" --strip-components 1
PATH="$HOME/node/bin:$PATH"; export PATH

# Command 2: the installer, with the package packed from this checkout.
ZENARCH_NO_START=1 ZENARCH_PACKAGE="$pkg" sh site/install.sh

zenarch --version
zenarch doctor
