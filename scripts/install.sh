#!/usr/bin/env bash
# Register this existing checkout once for both OpenCode V2 plugin parts.
# Install dependencies with pnpm install before running this local wrapper.
set -euo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec node "$SCRIPT_DIR/plugin-config.mjs" install "$@"
