#!/usr/bin/env python3
"""Exercise the verified real Node archive under umask 077, without installing.

Usage: python3 ops/test-runtime-permissions.py /path/to/official-node.tar.xz
Runs Node as nobody when root, otherwise as the current non-root test user.
"""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
archive = Path(sys.argv[1]).resolve()
source = Path(__file__).with_name("install-vps.py")
spec = importlib.util.spec_from_file_location("academy_installer", source)
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)
assert installer.sha(archive) == installer.NODE_ARCHIVE_SHA, "Unverified Node archive"
prefix = ["runuser", "-u", "nobody", "--"] if os.geteuid() == 0 else []

with tempfile.TemporaryDirectory(prefix="regam-runtime-permissions-") as directory:
    base = Path(directory)
    os.chmod(base, 0o711)
    previous_umask = os.umask(0o077)
    try:
        runtime = installer.extract_archive(
            archive, base, f"node-v{installer.NODE_VERSION}-linux-x64", True)
        existing = base / "existing-runtime"
        shutil.copytree(runtime, existing, symlinks=True)
        private = base / "private-data"
        private.mkdir(mode=0o700)
        environment = private / "academy.env"
        environment.write_text("private-test-fixture\n")
    finally:
        os.umask(previous_umask)
    assert stat.S_IMODE(runtime.stat().st_mode) == 0o700
    assert stat.S_IMODE((runtime / "bin").stat().st_mode) == 0o700
    assert stat.S_IMODE((runtime / "bin/node").stat().st_mode) == 0o755
    if prefix:
        denied = subprocess.run([*prefix, runtime / "bin/node", "--version"],
                                text=True, capture_output=True, cwd="/")
        assert denied.returncode != 0 and "Permission denied" in denied.stderr
    private_modes = (private.stat().st_mode, environment.stat().st_mode)
    installer.make_runtime_public(runtime)
    assert installer.sha(existing / "bin/node") == installer.sha(runtime / "bin/node")
    installer.make_runtime_public(existing, reference=runtime)
    for location in (runtime, existing):
        directories = [location] + [path for path in location.rglob("*")
                                     if path.is_dir() and not path.is_symlink()]
        assert all(stat.S_IMODE(path.stat().st_mode) == 0o755 for path in directories)
        result = subprocess.run(
            [*prefix, location / "bin/node", "-e",
             'console.log(JSON.stringify({version:process.version,uid:process.getuid(),sqlite:typeof require("node:sqlite").DatabaseSync}))'],
            text=True, capture_output=True, check=True, cwd="/")
        facts = json.loads(result.stdout)
        assert facts == {"version": "v" + installer.NODE_VERSION,
                         "uid": 65534 if prefix else os.geteuid(), "sqlite": "function"}
        assert facts["uid"] != 0
    (existing / "bin").rename(existing / "bin-original")
    (existing / "bin").symlink_to(existing / "bin-original", target_is_directory=True)
    try:
        installer.make_runtime_public(existing, reference=runtime)
    except installer.Stop:
        pass
    else:
        raise AssertionError("Symlinked bin directory accepted")
    assert (private.stat().st_mode, environment.stat().st_mode) == private_modes
    assert stat.S_IMODE(private.stat().st_mode) == 0o700
    assert stat.S_IMODE(environment.stat().st_mode) == 0o600

print("PASS: real archive reproduced0700; temporary/existing runtime0755; non-root Node+SQLite execution; bin symlink refused; private0700/0600 preserved")
