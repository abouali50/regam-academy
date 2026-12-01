#!/usr/bin/env bash
# Bootstrap for the independent REGAM Academy repository. Always pin a full commit.
set -euo pipefail
regam_commit="${REGAM_COMMIT:-}"
regam_repo="abouali50/regam-academy"
regam_args=("$@")
while (($#)); do
  case "$1" in
    --commit) [[ $# -ge 2 ]] || exit 2; regam_commit="$2"; shift 2 ;;
    --repo) [[ $# -ge 2 ]] || exit 2; regam_repo="$2"; shift 2 ;;
    *) shift ;;
  esac
done
[[ "$regam_commit" =~ ^[0-9a-f]{40}$ ]] || {
  echo 'Indiquez --commit suivi du SHA GitHub complet (40 caractères minuscules).' >&2
  exit 2
}
[[ "$regam_repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || exit 2
command -v python3 >/dev/null
command -v curl >/dev/null
regam_bootstrap="$(mktemp -d /tmp/regam-academy-bootstrap.XXXXXX)"
trap 'rm -rf -- "$regam_bootstrap"' EXIT
curl --fail --show-error --location --proto '=https' --proto-redir '=https' \
  --connect-timeout 15 --max-time 120 \
  "https://raw.githubusercontent.com/$regam_repo/$regam_commit/ops/install-vps.py" \
  --output "$regam_bootstrap/install-vps.py"
python3 "$regam_bootstrap/install-vps.py" --commit "$regam_commit" "${regam_args[@]}"
