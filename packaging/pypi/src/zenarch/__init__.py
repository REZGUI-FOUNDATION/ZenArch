"""Start ZenArch, a local cockpit above your AI agents, from Python tooling (pip, pipx, uv).

ZenArch itself is a Node.js program on npm. This package finds Node.js 24 or newer, installs the ZenArch of its
own version with npm when it is missing or older, and runs it with the same arguments. It sends nothing anywhere.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import List, Optional, Tuple

__version__ = "0.2.2"
MIN_NODE = 24
WINDOWS = os.name == "nt"

NO_NODE = f"""ZenArch needs Node.js {MIN_NODE} or newer. {{why}}
Get it with one of these, then run zenarch again:
  Windows:  winget install OpenJS.NodeJS
  macOS:    brew install node
  any OS:   https://nodejs.org/"""


def parse(version: str) -> Optional[Tuple[int, int, int]]:
    """'v1.2.3' or '1.2.3-pre' as numbers; None when it is not a version."""
    parts = version.strip().lstrip("v").split("-")[0].split("+")[0].split(".")
    try:
        major, minor, patch = (int(p) for p in parts)
    except ValueError:
        return None
    return major, minor, patch


def needs_install(installed: Optional[str], wanted: str) -> bool:
    """True when nothing is installed or it is older. A newer one is kept: this never downgrades."""
    have = parse(installed or "")
    want = parse(wanted)
    return want is not None and (have is None or have < want)


def output(command: List[str]) -> str:
    done = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace", check=False)
    return done.stdout.strip() if done.returncode == 0 else ""


def installed_version(package: Path) -> Optional[str]:
    try:
        return str(json.loads((package / "package.json").read_text(encoding="utf-8"))["version"])
    except (OSError, ValueError, KeyError, TypeError):
        return None


def main(argv: Optional[List[str]] = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    node, npm = shutil.which("node"), shutil.which("npm")
    if node is None or npm is None:
        print(NO_NODE.format(why="Node.js or npm was not found."), file=sys.stderr)
        return 1
    found = output([node, "--version"])
    version = parse(found)
    if version is None or version[0] < MIN_NODE:
        print(NO_NODE.format(why=f"You have {found or 'an unknown version'}."), file=sys.stderr)
        return 1
    root = output([npm, "root", "-g"])
    if not root:
        print("npm did not say where it keeps global packages. Run `npm root -g` to see why.", file=sys.stderr)
        return 1
    package = Path(root) / "zenarch"
    if needs_install(installed_version(package), __version__):
        # Standard error: `zenarch mcp` speaks its protocol on standard output.
        print(f"Installing ZenArch {__version__} with npm (once).", file=sys.stderr)
        done = subprocess.run([npm, "install", "-g", f"zenarch@{__version__}", "--no-fund", "--no-audit", "--loglevel=error"], stdout=sys.stderr, check=False)
        if done.returncode != 0:
            print(f"npm could not install ZenArch. Try it yourself: npm install -g zenarch@{__version__}", file=sys.stderr)
            return done.returncode
    command = [node, str(package / "dist" / "cli" / "zenarch.js"), *args]
    if WINDOWS:
        try:
            return subprocess.run(command, check=False).returncode
        except KeyboardInterrupt:
            return 130
    os.execv(node, command)
