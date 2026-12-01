#!/usr/bin/env python3
"""Update a managed REGAM Academy release without migrating or restoring its DB.

Run as root with --commit FULL_GITHUB_SHA. --plan performs read-only checks.
Only the app symlink, its managed state and the app service are changed.
"""
from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path, PurePosixPath
import pwd
import re
import shutil
import signal
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import types
import urllib.parse
import urllib.request

OWNER = "REGAM_ACADEMY_INSTALLER_V1"
REPO = "abouali50/regam-academy"
ROOT = Path("/opt/regam-academy")
STATE = Path("/etc/regam-academy/install-state.json")
DATA = Path("/var/lib/regam-academy")
DB = DATA / "academy.sqlite"
NODE = Path("/opt/regam-node-v24.23.0/bin/node")
ENV_FILE = Path("/etc/regam-academy.env")
UNIT_DIR = Path("/etc/systemd/system")
ADMIN = Path("/usr/local/sbin/regam-academy-admin")
LOCK = Path("/run/lock/regam-academy-install.lock")
USER = "regamacademy"
SERVICE = "regam-academy.service"
UNITS = (SERVICE, "regam-academy-backup.service", "regam-academy-backup.timer")
IMMUTABLE = ("academy-db.cjs", "ops/academy-admin.cjs")
REQUIRED = (*IMMUTABLE, "server.cjs", "academy-api.cjs", "library-files.cjs",
            "dist/academy.html", "dist/academy.js", "ops/install-vps.py", "package.json")


class Stop(RuntimeError):
    pass


def say(message):
    print(message, flush=True)


def run(argv, *, check=True, **kwargs):
    result = subprocess.run([str(item) for item in argv], text=True, capture_output=True,
                            timeout=kwargs.pop("timeout", 90), **kwargs)
    if check and result.returncode:
        detail = result.stderr.strip()[-1400:] or result.stdout.strip()[-1400:]
        raise Stop(f"Échec de {Path(str(argv[0])).name}: {detail}")
    return result


def sha(path):
    with open(path, "rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def secure(path, *, directory=False, uid=0, mode=None):
    """Reject links, writable code/config and unexpected ownership, without chmod."""
    path = Path(path)
    for parent in path.parents:
        metadata = parent.lstat()
        if not stat.S_ISDIR(metadata.st_mode) or metadata.st_uid != 0 or metadata.st_mode & 0o022:
            raise Stop("Parent non fiable: " + str(parent))
    metadata = path.lstat()
    wanted = stat.S_ISDIR if directory else stat.S_ISREG
    if (not wanted(metadata.st_mode) or metadata.st_uid != uid
            or metadata.st_mode & 0o022
            or (mode is not None and stat.S_IMODE(metadata.st_mode) != mode)):
        raise Stop("Type, propriétaire ou permissions inattendus: " + str(path))
    return metadata


def manifest(directory, installed=False):
    result = {}
    for base, directories, filenames in os.walk(directory, followlinks=False):
        for name in [*directories, *filenames]:
            path = Path(base) / name
            metadata = path.lstat()
            if not (stat.S_ISDIR(metadata.st_mode) or stat.S_ISREG(metadata.st_mode)):
                raise Stop("Lien ou fichier spécial dans la release: " + str(path))
            if installed and (metadata.st_uid != 0 or metadata.st_mode & 0o022):
                raise Stop("Release modifiable hors de root: " + str(path))
        # Python caches are generated locally, never imported or deployed by this helper.
        directories[:] = [name for name in directories if name != "__pycache__"]
        for name in filenames:
            path = Path(base) / name
            result[path.relative_to(directory).as_posix()] = sha(path)
    return result


class HTTPSOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        if urllib.parse.urlsplit(new_url).scheme != "https":
            raise Stop("Redirection non HTTPS refusée.")
        return super().redirect_request(request, fp, code, message, headers, new_url)


def fetch_release(commit, temporary):
    name = "regam-academy-" + commit
    archive = temporary / (commit + ".tar.gz")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), HTTPSOnly())
    request = urllib.request.Request(f"https://codeload.github.com/{REPO}/tar.gz/{commit}",
                                     headers={"User-Agent": "REGAM-Academy-Updater/1"})
    with opener.open(request, timeout=30) as response, archive.open("wb") as output:
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > 120 * 1024 * 1024:
                raise Stop("Archive téléchargée trop volumineuse.")
            output.write(chunk)
    with tarfile.open(archive, "r:gz") as package:
        members = package.getmembers()
        if len(members) > 5000 or sum(item.size for item in members) > 600 * 1024 * 1024:
            raise Stop("Archive décompressée trop volumineuse.")
        seen = set()
        for item in members:
            path = PurePosixPath(item.name)
            if (path.is_absolute() or ".." in path.parts or not path.parts or path.parts[0] != name
                    or not (item.isfile() or item.isdir()) or path in seen):
                raise Stop("Contenu inattendu dans l'archive épinglée.")
            seen.add(path)
        package.extractall(temporary, filter="data")
    release = temporary / name
    if any(not (release / relative).is_file() for relative in REQUIRED):
        raise Stop("Fichiers requis absents de la release téléchargée.")
    return release


def read_state():
    secure(STATE, mode=0o600)
    raw = STATE.read_bytes()
    state = json.loads(raw)
    domain = state.get("domain", "") if isinstance(state, dict) else ""
    if (not isinstance(state, dict) or state.get("owner") != OWNER or state.get("repo") != REPO
            or state.get("phase") != "live" or not isinstance(state.get("commit"), str)
            or not re.fullmatch(r"[0-9a-f]{40}", state["commit"])
            or not isinstance(domain, str) or "." not in domain or len(domain) > 253
            or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part) for part in domain.split("."))
            or type(state.get("port")) is not int or not 1024 <= state["port"] <= 65535):
        raise Stop("L'état doit décrire une installation Academy gérée et déjà en ligne.")
    return state, raw


def link_value():
    path = ROOT / "current"
    metadata = path.lstat()
    if not stat.S_ISLNK(metadata.st_mode) or metadata.st_uid != 0:
        raise Stop("Le lien current n'est pas celui d'une installation gérée.")
    return os.readlink(path)


def expected_files(old_release, state):
    # This file is executed only AFTER the entire installed tree matches GitHub.
    # compile/exec deliberately produces no __pycache__ in an immutable release.
    helper = types.ModuleType("verified_academy_installer")
    source = old_release / "ops/install-vps.py"
    exec(compile(source.read_bytes(), str(source), "exec"), helper.__dict__)
    helper.ROOT, helper.DATA, helper.DB, helper.NODE = ROOT, DATA, DB, NODE
    helper.ENV_FILE, helper.UNIT_DIR, helper.ADMIN = ENV_FILE, UNIT_DIR, ADMIN
    return helper.rendered_files(state["domain"], state["port"])


def verify_files(files):
    for path, (content, mode) in files.items():
        secure(path, mode=mode)
        if path.read_bytes() != content.encode():
            raise Stop("Fichier géré modifié: " + str(path))
    for unit in UNITS:
        for property_, expected in (("FragmentPath", str(UNIT_DIR / unit)),
                                    ("DropInPaths", ""), ("NeedDaemonReload", "no")):
            actual = run(["systemctl", "show", unit, "-p", property_, "--value"]).stdout.strip()
            if actual != expected:
                raise Stop("Unité systemd différente ou non chargée: " + unit + " (" + property_ + ")")


def guard(plan, link=None, state_bytes=None):
    secure(STATE, mode=0o600)
    if STATE.read_bytes() != (plan["raw"] if state_bytes is None else state_bytes):
        raise Stop("L'état a changé pendant la mise à jour. Aucun écrasement concurrent.")
    if link_value() != (plan["link"] if link is None else link):
        raise Stop("La version active a changé pendant la mise à jour.")
    verify_files(plan["files"])


def health(domain, port=None, attempts=8):
    for attempt in range(attempts):
        connection = (http.client.HTTPConnection("127.0.0.1", port, timeout=3) if port is not None
                      else http.client.HTTPSConnection(domain, timeout=4))
        try:
            connection.request("GET", "/healthz", headers={"Host": domain, "Cache-Control": "no-cache"})
            response = connection.getresponse()
            if response.status == 200 and response.read(32) == b"ok":
                return True
        except (OSError, http.client.HTTPException):
            pass
        finally:
            connection.close()
        if attempt + 1 < attempts:
            time.sleep(1)
    return False


def verify_health(state):
    if run(["systemctl", "is-active", SERVICE], check=False).stdout.strip() != "active":
        raise Stop("Le service Academy n'est pas actif.")
    if not health(state["domain"], state["port"]):
        raise Stop("Le contrôle local Academy avec son domaine a échoué.")
    if not health(state["domain"]):
        raise Stop("Le contrôle HTTPS public Academy a échoué.")


def prepare(commit, temporary):
    state, raw = read_state()
    for path in (ROOT, ROOT / "releases"):
        secure(path, directory=True, mode=0o755)
    old = ROOT / "releases" / state["commit"]
    secure(old, directory=True, mode=0o755)
    link = link_value()
    if link != str(old):
        raise Stop("Le lien current et le commit enregistré ne correspondent pas.")
    say("Vérification de la release installée et téléchargement du commit demandé…")
    reference = fetch_release(state["commit"], temporary)
    old_manifest = manifest(reference)
    if manifest(old, installed=True) != old_manifest:
        raise Stop("La release actuelle diffère de son commit GitHub. Mise à jour arrêtée.")
    files = expected_files(old, state)
    verify_files(files)
    secure(NODE, mode=0o755)
    if run(["runuser", "-u", USER, "--", NODE, "--version"], cwd="/").stdout.strip() != "v24.23.0":
        raise Stop("Le runtime isolé ne s'exécute pas correctement pour Academy.")
    account = pwd.getpwnam(USER)
    # Data belongs to the service user; its root-owned /var/lib parent is checked separately.
    secure(DATA, directory=True, uid=account.pw_uid, mode=0o700)
    for path, kind in ((DATA / "backups", stat.S_ISDIR), (DB, stat.S_ISREG)):
        metadata = path.lstat()
        if not kind(metadata.st_mode) or metadata.st_uid != account.pw_uid or metadata.st_mode & 0o077:
            raise Stop("Données Academy absentes ou permissions privées inattendues: " + str(path))
    new = reference if commit == state["commit"] else fetch_release(commit, temporary)
    new_manifest = manifest(new)
    for relative in IMMUTABLE:
        if old_manifest[relative] != new_manifest[relative]:
            raise Stop("Cette mise à jour requiert une migration non autorisée: " + relative)
    for relative in ("server.cjs", "academy-api.cjs", "library-files.cjs", "dist/academy.js", "dist/academy-i18n.js"):
        if (new / relative).exists():
            run([NODE, "--check", new / relative])
    plan = {"state": state, "raw": raw, "link": link, "old": old, "old_manifest": old_manifest,
            "files": files, "new": new, "manifest": new_manifest, "commit": commit,
            "target": ROOT / "releases" / commit}
    guard(plan)
    verify_health(state)
    return plan


def atomic_bytes(path, expected, replacement):
    descriptor, temporary = tempfile.mkstemp(prefix=".regam-update-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as output:
            output.write(replacement)
            output.flush()
            os.fsync(output.fileno())
            os.fchmod(output.fileno(), 0o600)
        if path.read_bytes() != expected:
            raise Stop("Modification concurrente de l'état, remplacement refusé.")
        os.replace(temporary, path)
        sync_directory(path.parent)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temporary)


def sync_directory(path):
    descriptor = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def switch_link(expected, replacement):
    with tempfile.TemporaryDirectory(prefix=".regam-link-", dir=ROOT) as directory:
        temporary = Path(directory) / "current"
        os.symlink(replacement, temporary)
        if link_value() != expected:
            raise Stop("Modification concurrente de current, remplacement refusé.")
        os.replace(temporary, ROOT / "current")
        sync_directory(ROOT)


def stage(plan):
    target = plan["target"]
    if os.path.lexists(target):
        secure(target, directory=True, mode=0o755)
        if manifest(target, installed=True) != plan["manifest"]:
            raise Stop("Le répertoire du nouveau commit existe avec un autre contenu.")
        return
    with tempfile.TemporaryDirectory(prefix=".regam-release-", dir=target.parent) as directory:
        staged = Path(directory) / "app"
        shutil.copytree(plan["new"], staged, ignore=shutil.ignore_patterns("__pycache__"))
        for path in [staged, *staged.rglob("*")]:
            if path.is_symlink():
                raise Stop("Lien inattendu dans la nouvelle release.")
            os.chmod(path, 0o755 if path.is_dir() else 0o644)
        if manifest(staged) != plan["manifest"] or os.path.lexists(target):
            raise Stop("La release a changé pendant sa préparation.")
        os.rename(staged, target)
        sync_directory(target.parent)


def verify_release(path, expected):
    secure(path, directory=True, mode=0o755)
    if manifest(path, installed=True) != expected:
        raise Stop("La release a été modifiée pendant la préparation: " + str(path))


def backup(plan):
    name = "before-update-" + plan["state"]["commit"][:12] + "-" + str(time.time_ns()) + ".sqlite"
    target = DATA / "backups" / name
    run(["runuser", "-u", USER, "--", "/usr/bin/env", f"REGAM_DB={DB}", NODE,
         plan["old"] / "ops/academy-admin.cjs", "backup", target], cwd=plan["old"], timeout=180)
    metadata = target.lstat()
    if not stat.S_ISREG(metadata.st_mode) or stat.S_IMODE(metadata.st_mode) != 0o600:
        raise Stop("La sauvegarde SQLite privée n'a pas été confirmée.")
    return target


def perform(plan, plan_only=False):
    state = plan["state"]
    if plan["commit"] == state["commit"]:
        say("Cette version est déjà installée et vérifiée. Comptes et données conservés.")
        return
    if plan_only:
        say(f"Mise à jour prête: {state['commit']} → {plan['commit']} sur https://{state['domain']}/")
        say("Contrôles réussis. Aucun service arrêté, aucune sauvegarde ou modification de données.")
        return
    guard(plan)
    stage(plan)
    snapshot = backup(plan)
    say("Sauvegarde SQLite cohérente créée. Bascule de la version Academy…")
    updated = dict(state)
    updated.update(commit=plan["commit"], previous_commit=state["commit"], update_backup=str(snapshot),
                   updated_at=dt.datetime.now(dt.timezone.utc).isoformat())
    new_raw = (json.dumps(updated, indent=2, sort_keys=True) + "\n").encode()
    target = str(plan["target"])
    stop_attempted = False
    try:
        guard(plan)
        verify_release(plan["old"], plan["old_manifest"])
        verify_release(plan["target"], plan["manifest"])
        stop_attempted = True
        run(["systemctl", "stop", SERVICE])
        guard(plan)
        switch_link(plan["link"], target)
        run(["systemctl", "start", SERVICE])
        verify_health(state)
        guard(plan, link=target)
        atomic_bytes(STATE, plan["raw"], new_raw)
        guard(plan, link=target, state_bytes=new_raw)
    except BaseException as failure:
        if stop_attempted:
            try:
                # Only reverse our own old/new values. Never undo another operator's edit.
                raw, link = STATE.read_bytes(), link_value()
                if raw not in (plan["raw"], new_raw) or link not in (plan["link"], target):
                    raise Stop("État ou current modifié par une autre opération, rollback automatique refusé.")
                verify_files(plan["files"])
                run(["systemctl", "stop", SERVICE])
                guard(plan, link=link, state_bytes=raw)
                verify_release(plan["old"], plan["old_manifest"])
                if link != plan["link"]:
                    switch_link(target, plan["link"])
                if raw != plan["raw"]:
                    atomic_bytes(STATE, new_raw, plan["raw"])
                guard(plan)
                run(["systemctl", "start", SERVICE])
                verify_health(state)
                say("Version précédente remise en service et vérifiée. La base et ses nouvelles écritures sont conservées.")
            except BaseException as recovery:
                raise Stop(f"Mise à jour interrompue ({failure}). Reprise nécessaire: {recovery}. "
                           f"Sauvegarde conservée: {snapshot}") from failure
        raise
    say(f"REGAM Academy mise à jour et vérifiée: https://{state['domain']}/")
    say("Comptes, mots de passe et données conservés. Sauvegarde: " + str(snapshot))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", required=True, help="SHA GitHub complet et immuable")
    parser.add_argument("--plan", action="store_true", help="Vérifier sans basculer le service ni écrire dans la base")
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[0-9a-f]{40}", args.commit):
        parser.error("--commit doit contenir 40 caractères hexadécimaux minuscules")
    if os.geteuid() != 0 or sys.version_info < (3, 12):
        raise Stop("Exécutez cette commande en root avec Python 3.12 sur le VPS Academy.")
    os.umask(0o077)
    descriptor = os.open(LOCK, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        metadata = os.fstat(descriptor)
        if not stat.S_ISREG(metadata.st_mode) or metadata.st_uid != 0 or metadata.st_mode & 0o077:
            raise Stop("Verrou d'installation non fiable.")
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise Stop("Une installation ou mise à jour Academy est déjà en cours.") from error
        def interrupted(signum, _frame):
            raise Stop("Mise à jour interrompue par un signal " + str(signum))
        for signum in (signal.SIGTERM, signal.SIGHUP):
            signal.signal(signum, interrupted)
        with tempfile.TemporaryDirectory(prefix="regam-academy-update-") as directory:
            perform(prepare(args.commit, Path(directory)), args.plan)
    finally:
        os.close(descriptor)


if __name__ == "__main__":
    try:
        main()
    except (Stop, OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        print("ARRÊT: " + (str(error) or "Mise à jour interrompue."), file=sys.stderr)
        sys.exit(1)
