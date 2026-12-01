#!/usr/bin/env python3
"""Updater transaction regression tests, no root, network or systemd required.

Uses real SQLite files, backups, release copies and atomic replacements. Only
privilege checks, downloaded archives, systemd/HTTP and the CLI invocation are
simulated. The production admin CLI has separate real Node/WAL coverage.
"""
import json
import os
from pathlib import Path
import shutil
import sqlite3
import stat
import subprocess
import tempfile
import types
import unittest
from unittest import mock

SOURCE = Path(__file__).with_name("update-vps.py")
OLD = "a" * 40
NEW = "b" * 40


class UpdateTransaction(unittest.TestCase):
    def setUp(self):
        self.module = types.ModuleType("updater_test")
        exec(compile(SOURCE.read_bytes(), str(SOURCE), "exec"), self.module.__dict__)
        self.temporary = tempfile.TemporaryDirectory(prefix="academy-update-test-")
        self.addCleanup(self.temporary.cleanup)
        self.base = Path(self.temporary.name)
        self.root = self.base / "app"
        self.data = self.base / "data"
        self.state = self.base / "etc/state.json"
        self.units = self.base / "etc/units"
        self.old = self.root / "releases" / OLD
        self.new = self.base / "download-new"
        self.old_reference = self.base / "download-old"
        self.db = self.data / "academy.sqlite"
        self.node = self.base / "node"
        self.node.write_text("runtime fixture")
        self.node.chmod(0o755)
        for path in (self.old, self.new, self.data / "backups", self.units):
            path.mkdir(parents=True)
        for path in (self.root, self.root / "releases", self.old):
            path.chmod(0o755)
        self.data.chmod(0o700)
        (self.data / "backups").chmod(0o700)
        for relative in self.module.REQUIRED:
            path = self.old / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("// fixture " + relative + "\n")
        shutil.copytree(self.old, self.old_reference)
        shutil.copytree(self.old, self.new, dirs_exist_ok=True)
        (self.new / "dist/academy.js").write_text("// French, English and Arabic fixture\n")
        os.symlink(self.old, self.root / "current")
        self.initial_state = {"owner": self.module.OWNER, "repo": self.module.REPO,
                              "commit": OLD, "phase": "live", "domain": "academy.example.org", "port": 4318,
                              "teacher_email": "teacher@example.org", "static_academy_proof": {"keep": True},
                              "caddy_backup": "/etc/private/original", "custom_field": [1, 2, 3]}
        self.state.write_text(json.dumps(self.initial_state) + "\n")
        self.state.chmod(0o600)
        self.original_raw = self.state.read_bytes()
        with sqlite3.connect(self.db) as database:
            database.execute("CREATE TABLE retained (kind TEXT PRIMARY KEY, value TEXT)")
            database.executemany("INSERT INTO retained VALUES (?, ?)",
                                 [("teacher", "same-password-hash"), ("session", "same-token")])
        self.db.chmod(0o600)
        self.files = {self.units / unit: ("managed " + unit + "\n", 0o644) for unit in self.module.UNITS}
        self.files[self.base / "etc/app.env"] = ("private managed env\n", 0o600)
        for path, (content, mode) in self.files.items():
            path.write_text(content)
            path.chmod(mode)
        self.commands = []
        self.running = True
        self.failed_start = False
        self.fail_stop_once = False
        self.fail_new_start = False
        self.fail_new_https = False
        self.on_new_start = None
        self.original_manifest = self.module.manifest
        patches = mock.patch.multiple(self.module, ROOT=self.root, DATA=self.data, DB=self.db,
                                      STATE=self.state, NODE=self.node, UNIT_DIR=self.units)
        patches.start()
        self.addCleanup(patches.stop)
        replacements = {
            "secure": self.secure,
            "link_value": lambda: os.readlink(self.root / "current"),
            "manifest": lambda path, installed=False: self.original_manifest(path),
            "expected_files": lambda *_: self.files,
            "fetch_release": lambda commit, _: self.old_reference if commit == OLD else self.new,
            "run": self.command_run,
            "health": self.health,
            "say": lambda _: None,
        }
        for name, value in replacements.items():
            patch = mock.patch.object(self.module, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        patch = mock.patch.object(self.module.pwd, "getpwnam", lambda _: types.SimpleNamespace(pw_uid=os.getuid()))
        patch.start()
        self.addCleanup(patch.stop)

    def secure(self, path, *, directory=False, mode=None, **_):
        metadata = path.lstat()
        kind = stat.S_ISDIR if directory else stat.S_ISREG
        if not kind(metadata.st_mode) or (mode is not None and stat.S_IMODE(metadata.st_mode) != mode):
            raise self.module.Stop("Fixture mode/type incorrect: " + str(path))
        return metadata

    def command_run(self, argv, **_):
        argv = [str(item) for item in argv]
        self.commands.append(argv)
        stdout = ""
        if argv[:2] == ["systemctl", "show"]:
            property_ = argv[4]
            stdout = {"FragmentPath": str(self.units / argv[2]), "DropInPaths": "",
                      "NeedDaemonReload": "no"}[property_]
        elif argv[:2] == ["systemctl", "is-active"]:
            stdout = "active" if self.running else "inactive"
        elif argv[:2] == ["systemctl", "stop"]:
            self.running = False
            if self.fail_stop_once:
                self.fail_stop_once = False
                raise self.module.Stop("injected partial stop failure")
        elif argv[:2] == ["systemctl", "start"]:
            self.running = True
            if os.readlink(self.root / "current").endswith(NEW):
                if self.on_new_start:
                    self.on_new_start()
                if self.fail_new_start and not self.failed_start:
                    self.failed_start = True
                    raise self.module.Stop("injected new-service startup failure")
        elif argv[-1] == "--version":
            stdout = "v24.23.0"
        elif "backup" in argv:
            target = Path(argv[-1])
            with sqlite3.connect(self.db) as source, sqlite3.connect(target) as snapshot:
                source.backup(snapshot)
            target.chmod(0o600)
        elif "--check" not in argv:
            raise AssertionError("Unexpected command: " + repr(argv))
        return subprocess.CompletedProcess(argv, 0, stdout + "\n", "")

    def health(self, _domain, port=None, **_):
        return self.running and not (self.fail_new_https and port is None
                                     and os.readlink(self.root / "current").endswith(NEW))

    def prepare(self):
        return self.module.prepare(NEW, self.base)

    def retained(self, path=None):
        with sqlite3.connect(path or self.db) as database:
            return dict(database.execute("SELECT kind, value FROM retained"))

    def test_success_and_idempotent_rerun(self):
        plan = self.prepare()
        self.module.perform(plan)
        updated = json.loads(self.state.read_bytes())
        self.assertEqual(updated["commit"], NEW)
        for field in ("teacher_email", "static_academy_proof", "caddy_backup", "custom_field", "domain", "port"):
            self.assertEqual(updated[field], self.initial_state[field])
        self.assertEqual(os.readlink(self.root / "current"), str(self.root / "releases" / NEW))
        self.assertEqual(self.retained(), self.retained(updated["update_backup"]))
        before_commands = len(self.commands)
        second = self.module.prepare(NEW, self.base)
        self.module.perform(second)
        mutations = [command for command in self.commands[before_commands:]
                     if command[:2] in (["systemctl", "start"], ["systemctl", "stop"]) or "backup" in command]
        self.assertEqual(mutations, [])
        self.assertEqual(json.loads(self.state.read_bytes()), updated)
        self.assertFalse(any("caddy" in part or part == "user" or part == "restore"
                             for command in self.commands for part in command))

    def test_plan_has_no_mutations(self):
        self.module.perform(self.prepare(), plan_only=True)
        self.assertEqual(self.state.read_bytes(), self.original_raw)
        self.assertFalse((self.root / "releases" / NEW).exists())
        self.assertEqual(list((self.data / "backups").iterdir()), [])
        self.assertFalse(any(command[:2] == ["systemctl", "stop"] for command in self.commands))

    def test_partial_start_failure_rolls_back(self):
        self.fail_new_start = True
        with self.assertRaisesRegex(self.module.Stop, "startup failure"):
            self.module.perform(self.prepare())
        self.assertEqual(self.state.read_bytes(), self.original_raw)
        self.assertEqual(os.readlink(self.root / "current"), str(self.old))
        self.assertTrue(self.running)
        self.assertEqual(len(list((self.data / "backups").iterdir())), 1)

    def test_partial_stop_failure_restarts_original_service(self):
        plan = self.prepare()
        self.fail_stop_once = True
        with self.assertRaisesRegex(self.module.Stop, "partial stop failure"):
            self.module.perform(plan)
        self.assertEqual(self.state.read_bytes(), self.original_raw)
        self.assertEqual(os.readlink(self.root / "current"), str(self.old))
        self.assertTrue(self.running)

    def test_failure_after_state_publication_restores_exact_original_bytes(self):
        plan = self.prepare()
        original_guard = self.module.guard
        failed = False
        def guarded(*args, **kwargs):
            nonlocal failed
            original_guard(*args, **kwargs)
            if kwargs.get("state_bytes") and not failed:
                failed = True
                self.assertEqual(json.loads(self.state.read_bytes())["commit"], NEW)
                raise self.module.Stop("injected post-publication failure")
        with mock.patch.object(self.module, "guard", guarded):
            with self.assertRaisesRegex(self.module.Stop, "post-publication failure"):
                self.module.perform(plan)
        self.assertEqual(self.state.read_bytes(), self.original_raw)
        self.assertEqual(os.readlink(self.root / "current"), str(self.old))
        self.assertTrue(self.running)

    def test_https_failure_rolls_back_code_and_preserves_new_writes(self):
        self.fail_new_https = True
        def append_write():
            with sqlite3.connect(self.db) as database:
                database.execute("INSERT INTO retained VALUES ('after-backup', 'keep-this-write')")
        self.on_new_start = append_write
        with self.assertRaisesRegex(self.module.Stop, "HTTPS"):
            self.module.perform(self.prepare())
        self.assertEqual(self.state.read_bytes(), self.original_raw)
        self.assertEqual(os.readlink(self.root / "current"), str(self.old))
        self.assertEqual(self.retained()["after-backup"], "keep-this-write")
        snapshot = next((self.data / "backups").iterdir())
        self.assertNotIn("after-backup", self.retained(snapshot))
        self.assertTrue(self.running)

    def test_concurrent_state_change_is_not_overwritten(self):
        changed = self.original_raw + b" "
        self.on_new_start = lambda: self.state.write_bytes(changed)
        with self.assertRaisesRegex(self.module.Stop, "Reprise nécessaire"):
            self.module.perform(self.prepare())
        self.assertEqual(self.state.read_bytes(), changed)

    def test_concurrent_current_change_is_not_overwritten(self):
        foreign = str(self.root / "foreign-release")
        def change_current():
            temporary = self.root / "foreign-link"
            os.symlink(foreign, temporary)
            os.replace(temporary, self.root / "current")
        self.on_new_start = change_current
        with self.assertRaisesRegex(self.module.Stop, "Reprise nécessaire"):
            self.module.perform(self.prepare())
        self.assertEqual(os.readlink(self.root / "current"), foreign)
        self.assertEqual(self.state.read_bytes(), self.original_raw)

    def test_new_release_changed_during_backup_is_not_started(self):
        plan = self.prepare()
        original_backup = self.module.backup
        def tampered_backup(value):
            result = original_backup(value)
            (value["target"] / "server.cjs").write_text("foreign code")
            return result
        with mock.patch.object(self.module, "backup", tampered_backup):
            with self.assertRaisesRegex(self.module.Stop, "release a été modifiée"):
                self.module.perform(plan)
        self.assertFalse(any(command[:2] == ["systemctl", "stop"] for command in self.commands))
        self.assertEqual(os.readlink(self.root / "current"), str(self.old))

    def test_modified_previous_code_is_not_started_during_rollback(self):
        self.fail_new_https = True
        self.on_new_start = lambda: (self.old / "server.cjs").write_text("foreign code")
        with self.assertRaisesRegex(self.module.Stop, "Reprise nécessaire"):
            self.module.perform(self.prepare())
        self.assertFalse(self.running)
        starts = [command for command in self.commands if command[:2] == ["systemctl", "start"]]
        self.assertEqual(len(starts), 1)

    def test_managed_config_change_stops_before_service_stop(self):
        plan = self.prepare()
        next(iter(self.files)).write_text("foreign config")
        with self.assertRaisesRegex(self.module.Stop, "Fichier géré modifié"):
            self.module.perform(plan)
        self.assertFalse(any(command[:2] == ["systemctl", "stop"] for command in self.commands))

    def test_db_or_admin_change_requires_explicit_migration(self):
        for relative in self.module.IMMUTABLE:
            path = self.new / relative
            previous = path.read_bytes()
            path.write_bytes(previous + b"change")
            with self.assertRaisesRegex(self.module.Stop, "migration non autorisée"):
                self.prepare()
            path.write_bytes(previous)
        self.assertFalse(any(command[:2] == ["systemctl", "stop"] for command in self.commands))

    def test_staged_modes_with_private_umask_and_no_links(self):
        plan = self.prepare()
        mask = os.umask(0o077)
        try:
            self.module.stage(plan)
        finally:
            os.umask(mask)
        for path in [plan["target"], *plan["target"].rglob("*")]:
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o755 if path.is_dir() else 0o644)
        self.assertEqual(stat.S_IMODE(self.data.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(self.db.stat().st_mode), 0o600)
        os.symlink(self.db, self.new / "foreign")
        with self.assertRaisesRegex(self.module.Stop, "Lien ou fichier spécial"):
            self.original_manifest(self.new)

    def test_python_caches_do_not_change_manifest(self):
        before = self.original_manifest(self.old)
        cache = self.old / "ops/__pycache__"
        cache.mkdir()
        (cache / "install-vps.cpython-312.pyc").write_bytes(b"generated-cache")
        self.assertEqual(self.original_manifest(self.old), before)


if __name__ == "__main__":
    unittest.main()
