#!/usr/bin/env bash
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
extension_dir="$(cd "$here/.." && pwd)"
pi_root="${PI_CODING_AGENT_MODULE_DIR:-$HOME/.local/lib/node_modules/@earendil-works/pi-coding-agent}"
modules="$extension_dir/node_modules"

# Tests must not attach fixtures to an invoking live workflow/subagent trace.
for variable in "${!PI_SUBAGENT_@}" "${!PI_WORKFLOW_@}"; do
  unset "$variable"
done
unset PI_EXECUTION_CONTEXT
if [[ -v PI_EXECUTION_CONTEXT ]] || compgen -e PI_SUBAGENT_ >/dev/null || compgen -e PI_WORKFLOW_ >/dev/null; then
  echo "Failed to sanitize inherited PI_SUBAGENT_*, PI_WORKFLOW_*, or PI_EXECUTION_CONTEXT test controls" >&2
  exit 2
fi

created=()
cleanup() {
  for ((i=${#created[@]}-1; i>=0; i--)); do rm -rf "${created[$i]}"; done
}
trap cleanup EXIT
[[ -f "$modules/yaml/package.json" && ! -L "$modules/yaml" ]] || {
  echo "Missing installed runtime dependency. Run: npm ci --omit=dev --prefix $extension_dir" >&2
  exit 2
}
mkdir -p "$modules/@earendil-works"
for package in pi-agent-core pi-ai pi-tui; do
  target="$modules/@earendil-works/$package"
  [[ ! -e "$target" ]] || { echo "Refusing to replace existing $target" >&2; exit 2; }
  ln -s "$pi_root/node_modules/@earendil-works/$package" "$target"
  created+=("$target")
done
target="$modules/@earendil-works/pi-coding-agent"
[[ ! -e "$target" ]] || { echo "Refusing to replace existing $target" >&2; exit 2; }
ln -s "$pi_root" "$target"
created+=("$target")
target="$modules/typebox"
[[ ! -e "$target" ]] || { echo "Refusing to replace existing $target" >&2; exit 2; }
ln -s "$pi_root/node_modules/typebox" "$target"
created+=("$target")
cd "$extension_dir/../.."
if (( $# > 0 )); then
  bun test "$@"
else
  bun test extensions/workflow/tests
fi
