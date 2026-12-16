"""The launcher with no npm and no network: every outside call is replaced."""

import io
import sys
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import zenarch  # noqa: E402


class Launcher(unittest.TestCase):
    def start(self, node="v24.1.0", installed=None, npm_code=0, found=True):
        calls = []

        def run(command, **_):
            calls.append(command)
            return SimpleNamespace(returncode=npm_code if "install" in command else 7, stdout="")

        answers = {"--version": node, "root": "/global"}
        err = io.StringIO()
        with mock.patch.object(zenarch.shutil, "which", lambda name: f"/bin/{name}" if found else None), mock.patch.object(
            zenarch, "output", lambda c: answers[c[1]]
        ), mock.patch.object(zenarch, "installed_version", lambda _: installed), mock.patch.object(
            zenarch.subprocess, "run", run
        ), mock.patch.object(zenarch, "WINDOWS", True), redirect_stderr(err):
            code = zenarch.main(["demo", "--port", "3711"])
        return code, calls, err.getvalue()

    def test_missing_or_old_node_stops_with_the_way_to_get_it(self):
        for options in ({"found": False}, {"node": "v22.9.0"}, {"node": ""}):
            code, calls, err = self.start(**options)
            self.assertEqual(code, 1)
            self.assertEqual(calls, [])
            self.assertIn("https://nodejs.org/", err)

    def test_first_run_installs_its_own_version_then_passes_the_arguments(self):
        code, calls, _ = self.start()
        self.assertEqual(code, 7)
        self.assertIn(f"zenarch@{zenarch.__version__}", calls[0])
        self.assertEqual(calls[1][-3:], ["demo", "--port", "3711"])

    def test_same_or_newer_is_kept_and_older_is_replaced(self):
        self.assertEqual(len(self.start(installed=zenarch.__version__)[1]), 1)
        self.assertEqual(len(self.start(installed="99.0.0")[1]), 1)
        self.assertEqual(len(self.start(installed="0.1.0")[1]), 2)

    def test_a_failed_install_never_starts_anything(self):
        code, calls, err = self.start(npm_code=243)
        self.assertEqual((code, len(calls)), (243, 1))
        self.assertIn("npm install -g zenarch", err)


if __name__ == "__main__":
    unittest.main()
