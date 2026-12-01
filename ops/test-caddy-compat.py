#!/usr/bin/env python3
"""Real-Caddy regression checks; no service, live configuration or network used.

Usage: python3 ops/test-caddy-compat.py /path/to/caddy
The reported regression is reproducible with official Caddy v2.6.2.
"""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
BINARY = Path(sys.argv.pop(1)).resolve()
SOURCE = Path(__file__).with_name("install-vps.py")
spec = importlib.util.spec_from_file_location("academy_installer", SOURCE)
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)
original_run = installer.run


class CaddyCompatibility(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="regam-caddy-regression-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.config = self.root / "Caddyfile"
        installer.CADDY_FILE = self.config
        self.hidden_seen = False
        self.candidates = []

        def real_run(argv, **kwargs):
            argv = list(argv)
            if argv[0] == "caddy":
                argv[0] = BINARY
                if "--config" in argv:
                    config = Path(argv[argv.index("--config") + 1])
                    self.hidden_seen |= bool(list(self.root.glob(".regam-caddy-check-*")))
                    if config != self.config and config.parent == self.root:
                        self.candidates.append(config.name)
            kwargs["timeout"] = 15
            return original_run(argv, **kwargs)
        installer.run = real_run
        self.addCleanup(setattr, installer, "run", original_run)

    def snapshot(self):
        return {str(p.relative_to(self.root)): p.read_bytes()
                for p in self.root.rglob("*") if p.is_file()}

    def direct(self):
        return json.loads(installer.run([
            "caddy", "adapt", "--config", self.config, "--adapter", "caddyfile"
        ], cwd=self.root).stdout)

    def test_old_stdin_failure(self):
        version = subprocess.check_output([BINARY, "version"], text=True)
        if not version.startswith("v2.6."):
            self.skipTest("The literal '-' regression applies to the tested legacy version")
        result = subprocess.run([BINARY, "adapt", "--config", "-", "--adapter", "caddyfile"],
                                input='http://old.test {\n respond "ok"\n}\n',
                                text=True, capture_output=True, timeout=15, cwd=self.root)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("open -: no such file or directory", result.stderr)

    def test_relative_absolute_nested_and_valid_candidate(self):
        (self.root / "sites").mkdir()
        (self.root / "snippets").mkdir()
        (self.root / "snippets/reply").write_text('respond "nested"\n')
        (self.root / "sites/relative.caddy").write_text(
            'http://relative.test:18081 {\n import ../snippets/reply\n}\n')
        absolute = self.root / "absolute.caddy"
        absolute.write_text('http://absolute.test:18082 {\n respond "absolute"\n}\n')
        text = f'import sites/*.caddy\nimport "{absolute}"\n'
        self.config.write_text(text)
        before = self.snapshot()
        self.assertEqual(installer.adapt_caddy_text(text), self.direct())
        candidate = text + '\nhttp://new-academy.test:18083 {\n respond "candidate"\n}\n'
        adapted = installer.adapt_caddy_text(candidate)
        with tempfile.TemporaryDirectory(prefix="regam-json-check-") as temporary:
            path = Path(temporary) / "candidate.json"
            path.write_text(json.dumps(adapted))
            installer.run(["caddy", "validate", "--config", path], cwd=self.root)
        self.assertEqual(self.snapshot(), before)

    def test_glob_capture_retries_after_cleanup(self):
        text = 'import .*\nhttp://kept.test:18084 {\n respond "kept"\n}\n'
        self.config.write_text(text)
        before = self.snapshot()
        self.assertEqual(installer.adapt_caddy_text(text), self.direct())
        self.assertTrue(self.hidden_seen)
        self.assertTrue(self.candidates[-1].startswith("regam-caddy-check-"))
        self.assertEqual(self.snapshot(), before)

    def test_both_names_captured_refuses_and_cleans(self):
        text = ('import .regam-caddy-check-*\nimport regam-caddy-check-*\n'
                'http://kept.test:18085 {\n respond "kept"\n}\n')
        self.config.write_text(text)
        before = self.snapshot()
        with self.assertRaises(installer.Stop):
            installer.adapt_caddy_text(text)
        self.assertEqual(self.snapshot(), before)
        self.direct()


if __name__ == "__main__":
    unittest.main(verbosity=2)
