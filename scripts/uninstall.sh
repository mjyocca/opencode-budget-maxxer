#!/usr/bin/env bash
# Unregister this checkout without deleting source, credentials, or terminal config.
set -euo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec node "$SCRIPT_DIR/plugin-config.mjs" uninstall "$@"
