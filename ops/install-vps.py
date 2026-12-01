#!/usr/bin/env python3
"""Install the independent REGAM Academy pilot without replacing other services.

Only first installation and repetition of the same pinned release are supported.
An existing unmanaged installation or a different managed commit is never upgraded
implicitly. No shell is used to interpolate user input or passwords.
"""
from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import fnmatch
import fcntl
import getpass
import hashlib
import http.client
import ipaddress
import json
import os
from pathlib import Path, PurePosixPath
import platform
import pwd
import re
import shutil
import socket
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import warnings

OWNER = "REGAM_ACADEMY_INSTALLER_V1"
NODE_VERSION = "24.23.0"
NODE_ARCHIVE_SHA = "2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369"
NODE_DIR = Path("/opt/regam-node-v" + NODE_VERSION)
NODE = NODE_DIR / "bin/node"
ROOT = Path("/opt/regam-academy")
DATA = Path("/var/lib/regam-academy")
DB = DATA / "academy.sqlite"
STATE = Path("/etc/regam-academy/install-state.json")
ENV_FILE = Path("/etc/regam-academy.env")
CADDY_FILE = Path("/etc/caddy/Caddyfile")
UNIT_DIR = Path("/etc/systemd/system")
ADMIN = Path("/usr/local/sbin/regam-academy-admin")
STATIC_BASE = Path("/var/www/regam-bac-maths")
STATIC_STATE = Path("/var/lib/regam-bac-maths/deployment.json")
STATIC_SITE = Path("/etc/caddy/regam-bac-maths.d/site.caddy")
USER = "regamacademy"
REQUIRED = (
    "server.cjs", "academy-api.cjs", "academy-db.cjs", "library-files.cjs",
    "dist/academy.html", "dist/library/index.html", "ops/academy-admin.cjs", "package.json",
)


class Stop(RuntimeError):
    pass


def say(message):
    print(message, flush=True)


def run(argv, *, data=None, env=None, cwd=None, timeout=120, check=True):
    result = subprocess.run([str(x) for x in argv], input=data, text=True,
                            capture_output=True, env=env, cwd=cwd, timeout=timeout)
    if check and result.returncode:
        # Input is intentionally never part of diagnostics: it can be a password.
        detail = result.stderr.strip()[-1800:] or result.stdout.strip()[-1800:]
        raise Stop(f"Échec de {Path(str(argv[0])).name}: {detail}")
    return result


def sha(path):
    digest = hashlib.sha256()
    with open(path, "rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def manifest(directory):
    result = {}
    for path in directory.rglob("*"):
        if path.is_symlink():
            raise Stop("Lien inattendu dans la release installée: " + str(path))
        if path.is_file():
            result[str(path.relative_to(directory))] = sha(path)
    return result


def atomic_write(path, content, mode=0o600, owner=None):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".regam-write-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(content.encode() if isinstance(content, str) else content)
            stream.flush()
            os.fsync(stream.fileno())
            os.fchmod(stream.fileno(), mode)
            if owner is not None:
                os.fchown(stream.fileno(), owner[0], owner[1])
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temporary)


def write_state(state):
    STATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(STATE.parent, 0o700)
    atomic_write(STATE, json.dumps(state, indent=2, sort_keys=True) + "\n")


def validate_domain(value):
    value = value.strip().lower().rstrip(".")
    if len(value) > 253 or "." not in value or any(
        not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", part)
        for part in value.split(".")
    ):
        raise Stop("Le domaine doit être un nom DNS, sans https://, chemin ni port.")
    try:
        ipaddress.ip_address(value)
    except ValueError:
        return value
    raise Stop("Indiquez un domaine, pas une adresse IP.")


def marker_block(domain, port):
    return (
        f"# BEGIN {OWNER} {domain}\n"
        f"{domain} {{\n"
        f"    reverse_proxy 127.0.0.1:{port} {{\n"
        "        header_up X-Forwarded-For {remote_host}\n"
        "    }\n}\n"
        f"# END {OWNER} {domain}\n"
    )


def base_caddy(text, domain, port, managed):
    """Remove only our exact, unchanged block, never another project's site."""
    block = marker_block(domain, port)
    has_marker = OWNER in text
    count = text.count(block)
    if has_marker and (not managed or count != 1 or text.count(OWNER) != 2):
        raise Stop("Marqueurs Caddy existants non reconnus. Aucun site ne sera remplacé.")
    return text.replace(block, "", 1) if count else text


def matching_hosts(config, domain):
    matches = set()
    def visit(value):
        if isinstance(value, dict):
            for matcher in value.get("match", []):
                if isinstance(matcher, dict):
                    for hostname in matcher.get("host", []):
                        if fnmatch.fnmatchcase(domain, hostname.lower().rstrip(".")):
                            matches.add(hostname)
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)
    visit(config)
    return sorted(matches)


def static_academy_replacement(text, domain):
    """Opt-in takeover of one proven legacy static Academy import, never Live."""
    directories = [STATIC_BASE, STATIC_BASE / "releases", STATIC_STATE.parent, STATIC_SITE.parent]
    for path in directories:
        if not path.is_dir() or path.is_symlink():
            raise Stop("L'ancienne Academy statique n'a pas la structure attendue: " + str(path))
    markers = [STATIC_BASE / ".regam-managed", STATIC_STATE.parent / ".regam-managed"]
    sources = [*markers, STATIC_STATE, STATIC_SITE]
    for path in sources:
        if not path.is_file() or path.is_symlink() or path.stat().st_uid != 0 or path.stat().st_mode & 0o022:
            raise Stop("Provenance de l'ancienne Academy non vérifiable: " + str(path))
    for path in markers:
        if path.read_text() not in ("REGAM_BAC_MATHS_V1", "REGAM_BAC_MATHS_V1\n"):
            raise Stop("Marqueur de l'ancienne Academy non reconnu.")
    legacy = json.loads(STATIC_STATE.read_text())
    if not isinstance(legacy, dict) or legacy.get("domain") != domain or legacy.get("server") != "caddy":
        raise Stop("L'état de l'ancienne Academy ne correspond pas à ce domaine et à Caddy.")
    current = STATIC_BASE / "current"
    if not current.is_symlink():
        raise Stop("Le lien current de l'ancienne Academy n'est pas reconnu.")
    target = current.resolve(strict=True)
    recorded = Path(legacy.get("current", ""))
    if (not target.is_dir() or target.parent != (STATIC_BASE / "releases").resolve()
            or recorded.is_symlink() or recorded.resolve(strict=True) != target):
        raise Stop("La release de l'ancienne Academy ne correspond pas à son état.")
    health = target / "regam-health.txt"
    token = legacy.get("health", "")
    if (not isinstance(token, str) or not re.fullmatch(r"regam-bac-maths:[0-9a-f]{64}", token)
            or not health.is_file() or health.is_symlink() or health.read_text().strip() != token):
        raise Stop("Le contrôle d'identité de l'ancienne Academy a échoué.")
    lines = [line.strip() for line in STATIC_SITE.read_text().splitlines() if line.strip()]
    tls = next((line for line in lines if line.startswith("tls ")), "")
    if not re.fullmatch(r"tls [A-Za-z0-9._+%\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", tls):
        raise Stop("La directive TLS de l'ancienne Academy n'est pas celle attendue.")
    expected = [
        "# Managed by REGAM_BAC_MATHS_V1", domain + " {",
        f"root * {STATIC_BASE}/current", tls, "encode zstd gzip",
        "header X-Content-Type-Options nosniff",
        "header Referrer-Policy strict-origin-when-cross-origin",
        "@health path /regam-health.txt", 'header @health Cache-Control "no-store"',
        "@index path / /index.html", 'header @index Cache-Control "no-cache"',
        "file_server", "}",
    ]
    if lines != expected:
        raise Stop("Le bloc statique existant contient des différences. Aucun remplacement automatique.")
    import_line = "import " + str(STATIC_SITE)
    main_lines = text.splitlines(keepends=True)
    indices = [index for index, line in enumerate(main_lines) if line.strip() == import_line]
    if len(indices) != 1:
        raise Stop("Un unique import explicite de l'ancienne Academy est nécessaire.")
    del main_lines[indices[0]]
    sources.append(health)
    proof = {"kind": "REGAM_BAC_MATHS_V1", "domain": domain,
             "files": {str(path): sha(path) for path in sources},
             "links": {str(current): os.readlink(current)},
             "directories": [str(path) for path in directories]}
    return "".join(main_lines), proof


def verify_static_proof(proof):
    if not proof:
        return
    for name in proof["directories"]:
        path = Path(name)
        if not path.is_dir() or path.is_symlink():
            raise Stop("La structure de l'ancienne Academy a changé pendant la préparation.")
    for name, expected in proof["files"].items():
        path = Path(name)
        if path.is_symlink() or not path.is_file() or sha(path) != expected:
            raise Stop("L'ancienne Academy a changé pendant la préparation: " + name)
    for name, expected in proof["links"].items():
        path = Path(name)
        if not path.is_symlink() or os.readlink(path) != expected:
            raise Stop("La version active de l'ancienne Academy a changé pendant la préparation.")


def active_caddy():
    # The standard, loopback-only Caddy administration endpoint is read, never written.
    connection = http.client.HTTPConnection("127.0.0.1", 2019, timeout=5)
    try:
        connection.request("GET", "/config/")
        response = connection.getresponse()
        if response.status != 200:
            raise Stop("La configuration Caddy active n'est pas consultable sur 127.0.0.1:2019.")
        return json.loads(response.read(10 * 1024 * 1024))
    except (OSError, ValueError, http.client.HTTPException) as error:
        raise Stop("Impossible de comparer Caddy actif avec son fichier. Aucun site modifié.") from error
    finally:
        connection.close()


def same_caddy_config(left, right):
    """Compare only file_server.hide as unordered; leave every other list ordered.

    Caddy 2.6 builds these OR-matched paths from a Go map. Work on copies so the
    original active JSON remains untouched for an exact rollback snapshot.
    """
    def comparable(value):
        if isinstance(value, dict):
            result = {key: comparable(child) for key, child in value.items()}
            hide = result.get("hide")
            if (result.get("handler") == "file_server" and isinstance(hide, list)
                    and all(isinstance(item, str) for item in hide)):
                result["hide"] = sorted(hide)
            return result
        if isinstance(value, list):
            return [comparable(child) for child in value]
        return value
    return comparable(left) == comparable(right)


def remap_caddy_source(config, temporary, original):
    """Replace only the candidate's exact auto-hidden source path."""
    def visit(value):
        if isinstance(value, dict):
            result = {key: visit(child) for key, child in value.items()}
            if result.get("handler") == "file_server" and isinstance(result.get("hide"), list):
                result["hide"] = [str(original) if item == str(temporary) else item
                                  for item in result["hide"]]
            return result
        if isinstance(value, list):
            return [visit(child) for child in value]
        return value
    return visit(config)


def adapt_caddy_text(text):
    # Older Caddy releases treat "-" as a literal filename. An adjacent file
    # preserves the native resolution of relative and nested imports. Check the
    # unchanged original while the complete candidate exists: if a glob captures
    # it, discard that name before trying another. Never reload a service here.
    def adapt(path):
        result = run(["caddy", "adapt", "--config", path, "--adapter", "caddyfile"],
                     cwd=CADDY_FILE.parent)
        return json.loads(result.stdout)

    original = CADDY_FILE.read_bytes()
    reference = adapt(CADDY_FILE)
    for prefix in (".regam-caddy-check-", "regam-caddy-check-"):
        fd, name = tempfile.mkstemp(prefix=prefix, dir=CADDY_FILE.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as candidate:
                candidate.write(text)
                candidate.flush()
                os.fsync(candidate.fileno())
            try:
                unaffected = same_caddy_config(adapt(CADDY_FILE), reference)
            except Stop:
                unaffected = False
            if CADDY_FILE.read_bytes() != original:
                raise Stop("Le Caddyfile a changé pendant sa validation.")
            if unaffected:
                return remap_caddy_source(adapt(Path(name)), name, CADDY_FILE)
        finally:
            os.unlink(name)
        # A captured candidate has now been removed. Recheck the real inputs
        # before retrying, so an unrelated file/import change cannot be hidden.
        if CADDY_FILE.read_bytes() != original or not same_caddy_config(adapt(CADDY_FILE), reference):
            raise Stop("La configuration Caddy a changé pendant sa validation.")
    raise Stop("Les imports Caddy capturent les noms temporaires de validation. Aucun fichier de configuration publié.")


def caddy_plan(domain, port, managed, replace_static=False):
    if not CADDY_FILE.is_file() or CADDY_FILE.is_symlink():
        raise Stop("L'installation attend /etc/caddy/Caddyfile comme fichier régulier.")
    command = run(["systemctl", "show", "caddy", "-p", "ExecStart", "--value"]).stdout
    if "--resume" in command or not re.search(r"--config(?:=|\s+)/etc/caddy/Caddyfile(?:\s|;|$)", command):
        raise Stop("Le service Caddy n'utilise pas la configuration standard attendue.")
    if run(["systemctl", "is-active", "caddy"], check=False).stdout.strip() != "active":
        raise Stop("Caddy doit déjà être actif. Ses autres sites ne sont pas démarrés ou modifiés ici.")
    original = CADDY_FILE.read_bytes()
    text = original.decode("utf-8")
    disk_json = adapt_caddy_text(text)
    original_json = active_caddy()  # Keep the actual active JSON, including its raw hide order.
    if not same_caddy_config(original_json, disk_json):
        raise Stop("Caddy actif diffère du fichier sur disque. Refus de remplacer des routes actives.")
    base = base_caddy(text, domain, port, managed)
    collisions = matching_hosts(adapt_caddy_text(base), domain)
    migration = None
    if collisions and replace_static:
        base, migration = static_academy_replacement(base, domain)
        # A second import, wildcard, or unrelated target site must still stop us.
        collisions = matching_hosts(adapt_caddy_text(base), domain)
    if collisions:
        raise Stop("Domaine déjà utilisé dans Caddy: " + ", ".join(collisions) + ". Aucun site remplacé.")
    candidate = base.rstrip("\n") + "\n\n" + marker_block(domain, port)
    candidate_json = adapt_caddy_text(candidate)
    with tempfile.TemporaryDirectory(prefix="regam-caddy-check-") as temporary:
        path = Path(temporary) / "candidate.json"
        path.write_text(json.dumps(candidate_json))
        run(["caddy", "validate", "--config", path], cwd=CADDY_FILE.parent)
    return {"original": original, "original_json": original_json,
            "candidate": candidate.encode(), "candidate_json": candidate_json,
            "stat": CADDY_FILE.stat(), "static_migration": migration}


def rendered_files(domain, port):
    app = f"""# {OWNER}
[Unit]
Description=REGAM Academy
After=network.target

[Service]
Type=simple
User={USER}
Group={USER}
WorkingDirectory={ROOT}/current
EnvironmentFile={ENV_FILE}
ExecStart={NODE} {ROOT}/current/server.cjs
Restart=on-failure
RestartSec=3
StateDirectory=regam-academy
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
"""
    backup = f"""# {OWNER}
[Unit]
Description=REGAM Academy SQLite backup

[Service]
Type=oneshot
User={USER}
Group={USER}
WorkingDirectory={ROOT}/current
EnvironmentFile={ENV_FILE}
StateDirectory=regam-academy
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
ExecStart=/bin/bash -ec '{NODE} {ROOT}/current/ops/academy-admin.cjs backup {DATA}/backups/academy-$(date -u +%%Y%%m%%dT%%H%%M%%S%%NZ).sqlite'
"""
    timer = f"""# {OWNER}
[Unit]
Description=Daily REGAM Academy backup

[Timer]
OnCalendar=*-*-* 03:00:00 Africa/Casablanca
Persistent=true

[Install]
WantedBy=timers.target
"""
    helper = f"""#!/bin/sh
# {OWNER}
set -eu
exec /usr/sbin/runuser -u {USER} -- /usr/bin/env REGAM_DB={DB} {NODE} {ROOT}/current/ops/academy-admin.cjs "$@"
"""
    return {
        ENV_FILE: (f"# {OWNER}\nREGAM_ORIGIN=https://{domain}\nREGAM_PORT={port}\nREGAM_DB={DB}\n", 0o600),
        UNIT_DIR / "regam-academy.service": (app, 0o644),
        UNIT_DIR / "regam-academy-backup.service": (backup, 0o644),
        UNIT_DIR / "regam-academy-backup.timer": (timer, 0o644),
        ADMIN: (helper, 0o755),
    }


def preflight(args):
    if os.geteuid() != 0:
        raise Stop("Exécutez cette commande depuis le terminal root du VPS.")
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise Stop("Cette version cible un VPS Linux x86_64.")
    if sys.version_info < (3, 12):
        raise Stop("Python 3.12 ou plus récent est nécessaire (fourni par Ubuntu 24.04).")
    for binary in ("systemctl", "caddy", "runuser", "useradd", "ip"):
        if not shutil.which(binary):
            raise Stop("Commande nécessaire absente: " + binary)
    if any(path.is_symlink() for path in (STATE, STATE.parent, ROOT, ROOT / "releases", DATA, DATA / "backups")):
        raise Stop("Un répertoire ou fichier d'installation est un lien symbolique inattendu.")
    state = json.loads(STATE.read_text()) if STATE.exists() else None
    if state is not None and (not isinstance(state, dict) or STATE.stat().st_uid != 0
                              or STATE.stat().st_mode & 0o022):
        raise Stop("État d'installation non reconnu ou permissions non fiables.")
    files = rendered_files(args.domain, args.port)
    release = ROOT / "releases" / args.commit
    if release.is_symlink():
        raise Stop("Le répertoire de release est un lien symbolique inattendu.")
    if state:
        expected = {"owner": OWNER, "repo": args.repo, "domain": args.domain,
                    "commit": args.commit, "port": args.port}
        if any(state.get(key) != value for key, value in expected.items()):
            raise Stop("Installation gérée différente. Aucun changement de version ou domaine implicite.")
        for path, (content, _) in files.items():
            if path.is_symlink() or (path.exists() and path.read_text() != content):
                raise Stop("Fichier géré modifié hors installateur: " + str(path))
        for service in ("regam-academy.service", "regam-academy-backup.service", "regam-academy-backup.timer"):
            fragment = run(["systemctl", "show", service, "-p", "FragmentPath", "--value"], check=False).stdout.strip()
            dropins = run(["systemctl", "show", service, "-p", "DropInPaths", "--value"], check=False).stdout.strip()
            if dropins or (fragment and fragment != str(UNIT_DIR / service)):
                raise Stop("Unité ou surcharge systemd non gérée: " + service)
        current = ROOT / "current"
        if os.path.lexists(current) and (not current.is_symlink() or current.resolve() != release):
            raise Stop("Le lien current ne correspond pas à cette installation gérée.")
        if DB.is_symlink():
            raise Stop("La base de données est un lien symbolique inattendu.")
    else:
        paths = [ROOT, DATA, STATE.parent, ENV_FILE, ADMIN, *files.keys()]
        conflicts = [str(path) for path in paths if os.path.lexists(path)]
        for service in ("regam-academy.service", "regam-academy-backup.service", "regam-academy-backup.timer"):
            loaded = run(["systemctl", "show", service, "-p", "LoadState", "--value"], check=False).stdout.strip()
            if loaded and loaded != "not-found":
                conflicts.append(service)
        try:
            pwd.getpwnam(USER)
            conflicts.append("compte système " + USER)
        except KeyError:
            pass
        if conflicts:
            raise Stop("Ressources existantes non gérées, installation arrêtée: " + ", ".join(sorted(set(conflicts))))
    if not state:
        with socket.socket() as test_socket:
            try:
                test_socket.bind(("127.0.0.1", args.port))
            except OSError as error:
                raise Stop(f"Le port {args.port} est déjà occupé. Aucun port changé automatiquement.") from error
    plan = caddy_plan(args.domain, args.port, bool(state), args.replace_static_academy)
    return state, files, release, plan


class HTTPSOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        if urllib.parse.urlsplit(new_url).scheme != "https":
            raise Stop("Redirection de téléchargement non HTTPS refusée.")
        return super().redirect_request(request, fp, code, message, headers, new_url)


def download(url, target, limit=120 * 1024 * 1024):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), HTTPSOnly())
    request = urllib.request.Request(url, headers={"User-Agent": "REGAM-Academy-Installer/1"})
    with opener.open(request, timeout=30) as response, open(target, "wb") as output:
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > limit:
                raise Stop("Téléchargement trop volumineux.")
            output.write(chunk)


def extract_archive(archive, target, root_name, allow_symlinks=False):
    with tarfile.open(archive, "r:*") as package:
        members = package.getmembers()
        if sum(item.size for item in members) > 600 * 1024 * 1024:
            raise Stop("Archive décompressée trop volumineuse.")
        for item in members:
            path = PurePosixPath(item.name)
            if path.is_absolute() or ".." in path.parts or not path.parts or path.parts[0] != root_name:
                raise Stop("Chemin inattendu dans l'archive.")
            if not (item.isfile() or item.isdir() or (allow_symlinks and item.issym())):
                raise Stop("Type de fichier inattendu dans l'archive.")
            if item.issym():
                linked = PurePosixPath(item.linkname)
                if linked.is_absolute() or ".." in linked.parts:
                    # The verified official Node archive includes ../lib links.
                    resolved = os.path.normpath(str(path.parent / linked))
                    if not resolved.startswith(root_name + "/"):
                        raise Stop("Lien sortant de l'archive.")
        package.extractall(target, filter="data")
    return Path(target) / root_name


def make_runtime_public(runtime, reference=None):
    """Set traversal only on known public runtime directories, never private data.

    tarfile's data filter deliberately drops directory modes. With umask 077 they
    become 0700, and copytree preserves those modes. For an existing verified
    runtime, touch only directory paths present in the verified reference tree.
    """
    runtime = Path(runtime)
    reference = Path(reference) if reference is not None else runtime
    relative = [Path(".")] + sorted(
        (path.relative_to(reference) for path in reference.rglob("*")
         if path.is_dir() and not path.is_symlink()), key=lambda path: len(path.parts))
    directories = [runtime / path for path in relative]
    node = runtime / "bin/node"
    if any(path.is_symlink() or not path.is_dir() for path in directories):
        raise Stop("Un répertoire du runtime vérifié est absent ou remplacé par un lien.")
    if node.is_symlink() or not node.is_file():
        raise Stop("Le binaire du runtime vérifié n'est pas un fichier régulier.")
    for path in directories:
        os.chmod(path, 0o755)
    os.chmod(node, 0o755)


def check_runtime_user(node):
    """Prove execution as an unprivileged user before requesting credentials."""
    try:
        pwd.getpwnam(USER)
        username = USER
    except KeyError:
        try:
            pwd.getpwnam("nobody")
            username = "nobody"
        except KeyError as error:
            raise Stop("Aucun utilisateur non privilégié disponible pour vérifier Node avant la saisie du compte.") from error
    result = run(["runuser", "-u", username, "--", node, "--version"], cwd="/")
    if result.stdout.strip() != "v" + NODE_VERSION:
        raise Stop("Le runtime isolé ne s'exécute pas correctement sous l'utilisateur non privilégié.")


def prepare_payload(args, temporary):
    node_tar = temporary / "node.tar.xz"
    say("Téléchargement et vérification de Node.js " + NODE_VERSION + " pour Academy…")
    download(f"https://nodejs.org/dist/v{NODE_VERSION}/node-v{NODE_VERSION}-linux-x64.tar.xz", node_tar)
    if sha(node_tar) != NODE_ARCHIVE_SHA:
        raise Stop("Le contrôle SHA256 du runtime Node a échoué.")
    runtime = extract_archive(node_tar, temporary, f"node-v{NODE_VERSION}-linux-x64", True)
    make_runtime_public(runtime)
    # This staging directory contains only verified public software, no secrets.
    os.chmod(temporary, 0o711)
    if NODE_DIR.exists() or NODE_DIR.is_symlink():
        if NODE_DIR.is_symlink() or not NODE.is_file() or NODE.is_symlink() or sha(NODE) != sha(runtime / "bin/node"):
            raise Stop("Le runtime isolé existant ne correspond pas au binaire officiel vérifié.")
        make_runtime_public(NODE_DIR, reference=runtime)
        check_runtime_user(NODE)
    node = runtime / "bin/node"
    check_runtime_user(node)
    app_tar = temporary / "academy.tar.gz"
    say("Téléchargement de REGAM Academy au commit " + args.commit + "…")
    download(f"https://codeload.github.com/{args.repo}/tar.gz/{args.commit}", app_tar)
    app = extract_archive(app_tar, temporary, args.repo.split("/")[1] + "-" + args.commit)
    if any(not (app / name).is_file() for name in REQUIRED):
        raise Stop("Le commit téléchargé ne contient pas les fichiers attendus d'Academy.")
    test_env = {key: value for key, value in os.environ.items() if not key.startswith("REGAM_")}
    say("Vérification du serveur et des tests de la version téléchargée…")
    for file in ("server.cjs", "academy-db.cjs", "academy-api.cjs", "library-files.cjs", "ops/academy-admin.cjs"):
        run([node, "--check", app / file], env=test_env)
    tests = sorted((app / "tests").glob("*.test.cjs"))
    if not tests:
        raise Stop("Tests de la version téléchargée absents.")
    run([node, "--test", *tests], env=test_env, cwd=app, timeout=180)
    return runtime, app


def read_credentials(name):
    def secret(prompt):
        # getpass normally falls back to echoed input if masking is unavailable.
        # Refuse that fallback rather than ever accepting an exposed password.
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            try:
                return getpass.getpass(prompt, stream=terminal)
            except getpass.GetPassWarning as error:
                raise Stop("Impossible de masquer le mot de passe dans ce terminal.") from error
    try:
        reader = open("/dev/tty", "r", encoding="utf-8")
        try:
            terminal = open("/dev/tty", "w", encoding="utf-8", buffering=1)
        except BaseException:
            reader.close()
            raise
    except OSError as error:
        raise Stop("Un terminal interactif est nécessaire pour créer le premier compte professeur.") from error
    with reader, terminal:
        if not terminal.isatty() or not reader.isatty():
            raise Stop("Un véritable terminal est nécessaire pour saisir le mot de passe.")
        while True:
            terminal.write("Email du professeur : ")
            terminal.flush()
            entered = reader.readline()
            if not entered:
                raise Stop("Saisie du compte professeur annulée.")
            email = entered.strip().lower()
            if re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) and len(email) <= 254:
                break
            terminal.write("Indiquez une adresse email valide.\n")
        while True:
            password = secret("Mot de passe professeur (12 à 128 caractères) : ")
            js_length = len(password.encode("utf-16-le")) // 2
            if 12 <= js_length <= 128 and "\n" not in password and "\r" not in password:
                repeated = secret("Confirmez le mot de passe : ")
                if repeated == password:
                    return email, password, name
                terminal.write("Les deux mots de passe diffèrent.\n")
            else:
                terminal.write("Le mot de passe doit comporter 12 à 128 caractères.\n")


def teacher_exists(node):
    if not DB.exists():
        return False
    script = (
        "const {DatabaseSync}=require('node:sqlite');"
        "const d=new DatabaseSync(process.argv[1],{readOnly:true});"
        "try{const exists=d.prepare(\"SELECT 1 FROM sqlite_schema WHERE type='table' AND name='users'\").get();"
        "console.log(exists?d.prepare(\"SELECT count(*) AS n FROM users WHERE role='teacher'\").get().n:0)}"
        "finally{d.close()}"
    )
    try:
        pwd.getpwnam(USER)
    except KeyError as error:
        raise Stop("Une base gérée existe mais son utilisateur système est absent.") from error
    # SQLite can need WAL/SHM sidecars even for a read-only connection. Preserve
    # their ownership by querying as the service user, never as root.
    return int(run(["runuser", "-u", USER, "--", node, "-e", script, DB]).stdout.strip()) > 0


def local_health(domain, port, attempts=20):
    for _ in range(attempts):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            connection.request("GET", "/healthz", headers={"Host": domain})
            response = connection.getresponse()
            if response.status == 200 and response.read(32) == b"ok":
                return True
        except (OSError, http.client.HTTPException):
            pass
        finally:
            connection.close()
        time.sleep(1)
    return False


def network_status(domain):
    local4, local6 = set(), set()
    try:
        for interface in json.loads(run(["ip", "-j", "address", "show", "scope", "global"]).stdout):
            for address in interface.get("addr_info", []):
                value = address.get("local", "")
                if ipaddress.ip_address(value).is_global:
                    (local4 if address.get("family") == "inet" else local6).add(value)
    except (ValueError, Stop):
        pass
    if not local4:
        try:
            request = urllib.request.Request("https://api.ipify.org")
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(request, timeout=5) as response:
                address = response.read(80).decode().strip()
            if ipaddress.ip_address(address).version == 4 and ipaddress.ip_address(address).is_global:
                local4.add(address)
        except (OSError, ValueError):
            pass
    dns4, dns6 = set(), set()
    for family, found in ((socket.AF_INET, dns4), (socket.AF_INET6, dns6)):
        try:
            found.update(item[4][0] for item in socket.getaddrinfo(domain, 443, family, socket.SOCK_STREAM))
        except socket.gaierror:
            pass
    ready = bool(dns4 and local4 and dns4 <= local4 and (not dns6 or dns6 <= local6))
    return {"local4": sorted(local4), "local6": sorted(local6), "dns4": sorted(dns4),
            "dns6": sorted(dns6), "ready": ready}


def public_health(domain):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(12):
        try:
            with opener.open(f"https://{domain}/healthz", timeout=4) as response:
                if response.status == 200 and response.read(32) == b"ok":
                    return True
        except (OSError, urllib.error.URLError):
            pass
        time.sleep(2)
    return False


def install(args):
    state, files, release, plan = preflight(args)
    say("Préparation validée. La configuration complète du domaine est prête.")
    if plan.get("static_migration"):
        say("L'ancienne Academy statique a été identifiée. Seul son import Caddy sera remplacé.")
    network = network_status(args.domain)
    if args.plan:
        say(json.dumps({"mode": "plan uniquement", "repo": args.repo, "commit": args.commit,
                        "domain": args.domain, "port": args.port, "managed_rerun": bool(state),
                        "replace_static_academy": bool(plan.get("static_migration")),
                        "release": str(release), "dns": network}, ensure_ascii=False, indent=2))
        return
    was_running = run(["systemctl", "is-active", "regam-academy"], check=False).stdout.strip() == "active"
    was_enabled = run(["systemctl", "is-enabled", "regam-academy"], check=False).stdout.strip() == "enabled"
    timer_was_running = run(["systemctl", "is-active", "regam-academy-backup.timer"], check=False).stdout.strip() == "active"
    timer_was_enabled = run(["systemctl", "is-enabled", "regam-academy-backup.timer"], check=False).stdout.strip() == "enabled"
    original_state = dict(state) if state else None
    publication_attempted = False
    started = False
    timer_started = False
    snapshot = None
    with tempfile.TemporaryDirectory(prefix="regam-academy-install-") as directory:
        temporary = Path(directory)
        runtime, application = prepare_payload(args, temporary)
        if release.exists() and manifest(release) != manifest(application):
            raise Stop("La release installée a été modifiée. Aucune ressource d'installation modifiée.")
        credentials = None if state and teacher_exists(runtime / "bin/node") else read_credentials(args.name)
        # Record ownership before creating any durable application resources.
        if not state:
            state = {"owner": OWNER, "repo": args.repo, "commit": args.commit,
                     "domain": args.domain, "port": args.port, "phase": "preparing"}
            if plan.get("static_migration"):
                state["static_academy_proof"] = plan["static_migration"]
            write_state(state)
        try:
            if not NODE_DIR.exists():
                # Stage on /opt, then publish the complete verified runtime at once.
                staged = Path(tempfile.mkdtemp(prefix=".regam-node-", dir=NODE_DIR.parent))
                try:
                    shutil.copytree(runtime, staged / "runtime", symlinks=True)
                    os.rename(staged / "runtime", NODE_DIR)
                finally:
                    shutil.rmtree(staged)
            make_runtime_public(NODE_DIR, reference=runtime)
            check_runtime_user(NODE)
            try:
                account = pwd.getpwnam(USER)
            except KeyError:
                run(["useradd", "--system", "--user-group", "--home-dir", DATA,
                     "--shell", "/usr/sbin/nologin", USER])
                account = pwd.getpwnam(USER)
            DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
            os.chown(DATA, account.pw_uid, account.pw_gid)
            os.chmod(DATA, 0o700)
            backups = DATA / "backups"
            backups.mkdir(mode=0o700, exist_ok=True)
            os.chown(backups, account.pw_uid, account.pw_gid)
            os.chmod(backups, 0o700)
            ROOT.mkdir(mode=0o755, parents=True, exist_ok=True)
            os.chmod(ROOT, 0o755)
            release.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            os.chmod(release.parent, 0o755)
            if not release.exists():
                staged_release = Path(tempfile.mkdtemp(prefix=".release-", dir=release.parent))
                try:
                    shutil.copytree(application, staged_release / "app")
                    for path in (staged_release / "app").rglob("*"):
                        os.chmod(path, 0o755 if path.is_dir() else 0o644)
                    os.chmod(staged_release / "app", 0o755)
                    os.rename(staged_release / "app", release)
                finally:
                    shutil.rmtree(staged_release)
            elif manifest(release) != manifest(application):
                raise Stop("Le répertoire de cette release existe avec un contenu différent.")
            os.chmod(release, 0o755)
            current_tmp = ROOT / (".current-" + str(os.getpid()))
            os.symlink(release, current_tmp)
            os.replace(current_tmp, ROOT / "current")
            for path, (content, mode) in files.items():
                atomic_write(path, content, mode)
            run(["systemctl", "daemon-reload"])
            if credentials:
                email, password, name = credentials
                command = ["runuser", "-u", USER, "--", "/usr/bin/env", f"REGAM_DB={DB}",
                           NODE, release / "ops/academy-admin.cjs", "user", "teacher", email, name]
                run(command, data=password + "\n")
                del password, credentials
                state["teacher_email"] = email
            state["phase"] = "account-ready"
            write_state(state)
            started = True
            run(["systemctl", "enable", "--now", "regam-academy.service"])
            if not local_health(args.domain, args.port):
                raise Stop("Le serveur Academy ne répond pas correctement au contrôle local.")
            # Recheck both the disk and the active configuration immediately before publication.
            if CADDY_FILE.read_bytes() != plan["original"] or not same_caddy_config(active_caddy(), plan["original_json"]):
                raise Stop("Caddy a changé pendant l'installation. Publication interrompue.")
            if not same_caddy_config(adapt_caddy_text(CADDY_FILE.read_text()), plan["original_json"]):
                raise Stop("Un import Caddy a changé pendant l'installation.")
            verify_static_proof(plan.get("static_migration"))
            stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            config_backup = STATE.parent / ("Caddyfile-before-" + stamp)
            atomic_write(config_backup, plan["original"])
            snapshot = STATE.parent / ("Caddy-active-before-" + stamp + ".json")
            atomic_write(snapshot, json.dumps(plan["original_json"]))
            meta = plan["stat"]
            publication_attempted = True
            atomic_write(CADDY_FILE, plan["candidate"], stat.S_IMODE(meta.st_mode), (meta.st_uid, meta.st_gid))
            run(["systemctl", "reload", "caddy"])
            if not same_caddy_config(active_caddy(), plan["candidate_json"]) or not local_health(args.domain, args.port, 3):
                raise Stop("La vérification après rechargement Caddy a échoué.")
            network = network_status(args.domain)
            if network["ready"] and not public_health(args.domain):
                raise Stop("La vérification HTTPS publique a échoué. La configuration Caddy précédente sera restaurée.")
            timer_started = True
            run(["systemctl", "enable", "--now", "regam-academy-backup.timer"])
            run(["systemctl", "start", "regam-academy-backup.service"])
            state["phase"] = "live" if network["ready"] else "waiting-dns"
            state["caddy_backup"] = str(config_backup)
            write_state(state)
        except BaseException:
            recovery_errors = []
            if publication_attempted:
                try:
                    disk = CADDY_FILE.read_bytes()
                    live = active_caddy()
                    if (disk not in (plan["candidate"], plan["original"])
                            or not any(same_caddy_config(live, expected)
                                       for expected in (plan["candidate_json"], plan["original_json"]))):
                        raise Stop("Caddy a été modifié par une autre opération; cette configuration n'est pas écrasée.")
                    meta = plan["stat"]
                    atomic_write(CADDY_FILE, plan["original"], stat.S_IMODE(meta.st_mode), (meta.st_uid, meta.st_gid))
                    # Reload the exact pre-install JSON snapshot, including imported routes.
                    run(["caddy", "reload", "--config", snapshot])
                    if not same_caddy_config(active_caddy(), plan["original_json"]):
                        raise Stop("Le retour à la configuration Caddy précédente n'est pas confirmé.")
                    say("Configuration Caddy précédente restaurée et vérifiée.")
                except Exception as error:
                    recovery_errors.append(str(error))
            for touched, unit, previously_running, previously_enabled in (
                (started, "regam-academy.service", was_running, was_enabled),
                (timer_started, "regam-academy-backup.timer", timer_was_running, timer_was_enabled),
            ):
                if touched:
                    try:
                        if not previously_running:
                            run(["systemctl", "stop", unit])
                        if not previously_enabled:
                            run(["systemctl", "disable", unit])
                    except Exception as error:
                        recovery_errors.append(str(error))
            if original_state and not recovery_errors:
                state = original_state
            else:
                state["phase"] = "interrupted"
            try:
                write_state(state)
            except Exception as error:
                recovery_errors.append(str(error))
            for error in recovery_errors:
                say("Reprise nécessaire: " + error)
            raise
    if network["ready"]:
        say(f"REGAM Academy est accessible et vérifiée: https://{args.domain}/")
    else:
        say("REGAM Academy est installée et fonctionne localement. Le site public attend la correction DNS.")
        say(f"Enregistrement A nécessaire: {args.domain} → " + (", ".join(network["local4"]) or "l'adresse IPv4 publique de ce VPS dans hPanel"))
        say("Adresses A observées: " + (", ".join(network["dns4"]) or "aucune"))
        if network["dns6"] and not set(network["dns6"]) <= set(network["local6"]):
            say("L'enregistrement AAAA ne correspond pas à ce VPS. Corrigez-le ou supprimez-le si IPv6 n'est pas utilisé.")
        say("Après propagation DNS, relancez exactement la même commande. Le compte professeur sera conservé.")
    say(f"Administration: {ADMIN} | Sauvegardes: {DATA}/backups")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", default=os.environ.get("REGAM_COMMIT", ""))
    parser.add_argument("--repo", default="abouali50/regam-academy")
    parser.add_argument("--domain", default="academy.regamebook.com")
    parser.add_argument("--port", type=int, default=4318)
    parser.add_argument("--name", default="Mernissi")
    parser.add_argument("--replace-static-academy", action="store_true",
                        help="Remplacer uniquement l'import d'une ancienne Academy statique REGAM_BAC_MATHS_V1 vérifiée")
    parser.add_argument("--plan", action="store_true", help="Vérifications uniquement, sans installation ni compte créé")
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[0-9a-f]{40}", args.commit):
        parser.error("--commit doit être un SHA GitHub complet de 40 caractères minuscules")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", args.repo):
        parser.error("--repo doit avoir la forme propriétaire/dépôt")
    if not 1024 <= args.port <= 65535 or not args.name.strip() or len(args.name.strip().encode("utf-16-le")) // 2 > 100:
        parser.error("Port ou nom de professeur invalide")
    args.domain = validate_domain(args.domain)
    args.name = args.name.strip()
    os.umask(0o077)
    if os.geteuid() != 0:
        raise Stop("Exécutez cette commande depuis le terminal root du VPS.")
    descriptor = os.open("/run/lock/regam-academy-install.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise Stop("Une installation REGAM Academy est déjà en cours.") from error
        install(args)
    finally:
        os.close(descriptor)


if __name__ == "__main__":
    try:
        main()
    except (Stop, OSError, ValueError, EOFError, subprocess.SubprocessError) as error:
        print("ARRÊT: " + str(error), file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("Installation interrompue. Aucun mot de passe n'a été enregistré par l'installateur.", file=sys.stderr)
        sys.exit(130)
