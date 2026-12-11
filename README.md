# opencode-budget-maxxer

Provider usage limits and budgets for OpenCode Go, OpenCode Zen/Console, and
GitHub Copilot, displayed in the terminal sidebar with per-session selection.

> **V2 implementation.** The server quota service, RPC contract, reactive
> sidebar, `/budget:show`, and `/budget:setup` are implemented for OpenCode 2.4.4.
> Source checks and packed-package headless rendering pass, but interactive
> behavior and live provider responses have not yet been validated in an OpenCode
> TUI.

## Features

The V2 implementation currently provides:

- Provider-specific quota bars, usage, and reset information.
- Per-session selection through `/budget:show`, including manual overrides.
- Automatic following of the provider used by the session.
- All-provider overview through `Ctrl+Alt+O`, `Ctrl+Shift+O`, or “Toggle budget overview.”
- Official Go usage meters, OpenCode workspace budgets, and Copilot quota data.

The V2 implementation preserves provider quota displays and per-session selection
through the official sidebar, selected-model following, and server-to-TUI RPC.
Use `/budget:setup` for provider status and setup guidance; live-host validation
remains pending.

Go uses the documented `/inference/go/v1/usage` API with the connected OpenCode
account (or `OPENCODE_API_KEY`). OpenCode Zen/Console displays configured
workspace budgets through the official OpenCode usage-limits API. Its prepaid
credit balance and auto-reload are omitted because no public API exposes them.
Copilot still depends on GitHub's internal quota endpoint, which may change.

## Demo

These V2 component previews use fixed mock snapshots and the headless OpenTUI
renderer. The overview includes OpenCode Go, Zen, and Copilot. They are not live
provider data or screenshots of the OpenCode host UI. Regenerate them with
`pnpm screenshots:previews` (requires Bun and Docker):

<p align="center">
  <img src="docs/images/v2-go-sidebar-preview.png" alt="Headless Budget Maxxer OpenCode Go sidebar preview with mock quota data" width="500" />
  <br />
  <em>OpenCode Go detail — mock data</em>
</p>

<p align="center">
  <img src="docs/images/v2-overview-sidebar-preview.png" alt="Headless Budget Maxxer all-provider overview with mock Go, Zen, and Copilot quota data" width="500" />
  <br />
  <em>All-provider overview — mock data</em>
</p>

## Installation

### OpenCode V2 — Development Install

From an existing checkout, install dependencies and register its directory:

```bash
pnpm install
pnpm dev:install
```

`pnpm plugin:install` is an alias for the same registration. It adds one absolute
package-directory entry in the server's `opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-budget-maxxer"]
}
```

That entry loads both server and TUI package parts. A configured local path must
name a directory, not `dist/index.js`. Do not add a second TUI entry:
global `cli.json` is for terminal settings and TUI-only plugins.

The helpers register this checkout; they do not clone, pull, build, install
dependencies, or restart OpenCode. Config changes reload automatically; use
`/reload` if needed. After registering, they print read-only warnings for common
loading hazards: another copy of this package autodiscovered under a config
`plugins/` directory, legacy `tui.json` entries referencing this checkout, and a
stale `dist/` build the package exports no longer reference. When the config
changed, they also note that a long-running background service can cache the
previous plugin entrypoints; `opencode service restart` re-resolves them.

The plugin displays provider quota data and workspace budgets in its sidebar and
provides `/budget:show`, `/budget:setup`, and the overview toggle. These behaviors
have source, type-check, and headless rendering coverage, but have not been
exercised inside an actual OpenCode host.

The default user configuration directory is `~/.config/opencode` on all platforms,
including macOS. The helper honors `OPENCODE_CONFIG_DIR` first, then
`$XDG_CONFIG_HOME/opencode`. It uses an existing `opencode.json` or `opencode.jsonc`,
or creates `opencode.jsonc` if neither exists. If both exist, choose explicitly:

```bash
pnpm dev:install --config "/path/to/project/opencode.jsonc"
```

The explicit path can also select project-local config. Review the other file
for duplicate registrations; the helper does not edit multiple configs at once.
Do not confuse user config with macOS system/managed configuration.
See the official [plugin loading guide](https://opencode.ai/docs/plugins).

### Existing Dev Registrations

The installer preserves comments, unrelated settings, plugin order, and options.
For a legacy-only `plugin` list it converts registration syntax to `plugins`,
including package/options tuples, so unrelated entries are not hidden by the new
field. This does not port other plugins' implementation code. If a nonempty legacy
list coexists with `plugins` (even an empty native list), or duplicate checkout
entries have conflicting options, it stops without writing and asks you to
reconcile the config.

Old directory entries and this checkout's `dist/index.js` or `dist/tui.tsx`
registrations are normalized to the checkout directory. Installed npm versions,
similarly named checkouts, and disable rules are not removed.

Separate V1 server/TUI installer scripts have been removed. The local Bash
wrappers `bash scripts/install.sh` and `bash scripts/uninstall.sh` now delegate to
the same V2 helper; they are not remote clone/bootstrap scripts.

Old entries in `tui.json` are no longer needed. If V2 migrated a duplicate entry
into `cli.json`, review and remove only this plugin's redundant TUI entry there.
The helpers intentionally leave terminal config files untouched.

### Unregister This Checkout

```bash
pnpm dev:uninstall
```

`pnpm plugin:uninstall` is equivalent. Pass the same `--config` path if you chose
one during registration. Unregistering removes only this checkout's entries;
source, dependencies, credentials, and terminal config files are retained.

A checkout under an automatically discovered OpenCode `plugins/` directory can
still load without an explicit entry. To disable that case, move the checkout
outside discovery or use a reviewed plugin disable rule. The helper never deletes
the checkout.

## Development

### Prerequisites and Checks

Use Node.js >=26.4 and pnpm 10. The installed-package smoke test also requires
Bun >=1.3.14 and npm. Run commands from the repository root:

```bash
pnpm install
pnpm run build:check
pnpm test
pnpm run check:package
```

The public entrypoints are type-checked against `@opencode/plugin@2.4.4`. The
project also enables `noUncheckedIndexedAccess` and `noImplicitOverride`.

### Current Scripts

| Command | Current behavior |
|---------|------------------|
| `pnpm build` | Type-check the TS/TSX source exports; no emitted build artifacts |
| `pnpm build:check` | Type-check without emitting |
| `pnpm dev` | Watch TypeScript checks without emitting |
| `pnpm check:package` | Pack, install into a fresh temporary consumer, and headlessly render the sidebar |
| `pnpm test` | Run the Vitest suite |
| `pnpm test:watch` | Run tests in watch mode |
| `pnpm plugin:install` / `plugin:uninstall` | Register/unregister this directory once for both V2 parts |
| `pnpm dev:install` / `dev:uninstall` | Aliases for the unified registration workflow |
| `pnpm debug` | Launch OpenCode with debug logging; redirects stderr to `opencode-debug.log` |
| `pnpm debug:tail` | Follow `opencode-debug.log` |

The debug launcher is a generic OpenCode wrapper, not part of the retired V1
provider implementation.

As an alternative to writing config, `.env.local.example` generates native inline
config with an absolute checkout directory:

```bash
# Run from this repository's root, before launching the server that will use it.
source .env.local.example
```

This replaces `OPENCODE_CONFIG_CONTENT`, so merge any other inline settings you
need. An already-running shared service does not inherit exports from a new TUI
shell. Existing ignored `.env.local` copies are not rewritten automatically;
replace their old single-file `plugin` setting if you use that alternative.

`pnpm check:package` needs network access to install the packed package and host UI
peers into a temporary directory, with lifecycle scripts disabled. It cleans up
that directory and never starts OpenCode or edits user/service configuration.
This tests installed imports and rendering, not real host registration/reload.

V2 config normally reloads automatically; `/reload` forces a full reload.
Unwatched local source dependencies may need additional handling. Routine config
edits should not require restarting the shared background service.

### Credentials and Remote Clients

Go uses the V2 OpenCode integration connection first, then `OPENCODE_API_KEY` from
the server environment. Zen/Console budgets use the connected account available
to the TUI client and require `/connect`. Copilot uses the V2
`github-copilot` integration connection first. For PAT fallback, the server can
read `GITHUB_TOKEN`, `COPILOT_TOKEN`, or `COPILOT_GITHUB_TOKEN`; `copilotTokenEnv`
can select which supported name to check first.

Configure the non-secret environment variable name in the existing plugin entry;
do not add a second entry for the same plugin:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "opencode-budget-maxxer",
      "options": {
        "copilotTokenEnv": "COPILOT_TOKEN",
      },
    },
  ],
}
```

Replace `package` with the package or local directory already used by your
configuration. The option contains only the variable name, never the token
value; native `/connect` credentials remain preferred.

The shared OpenCode service does not inherit environment variables from a TUI
shell. To make the PAT available to it, set the service environment and restart
the service:

```sh
opencode service set env COPILOT_TOKEN "$COPILOT_TOKEN"
opencode service restart
```

This keeps the literal token out of shell history, but OpenCode receives it as a
command argument and saves it in the service environment configuration. Treat
that setting as sensitive; it is not a credential vault. The selected variable
must match `copilotTokenEnv`.

For the V2 target, provider requests and credentials belong to the server.
Environment values in a new TUI shell do not update an already-running shared
service. Remote clients must not need local copies of server credentials or
cache files. Browser-opening setup actions should still run on the TUI machine.

Never commit or share API keys, tokens, auth headers, or real credential fixtures.
Persistent cookie storage is not part of the migration.

### Diagnostics

Start with `opencode service status` and inspect existing installed-build logs at
`~/.local/share/opencode/log/opencode.log`. Filter by process `role`, run ID, and
plugin identifier. See the official
[troubleshooting guide](https://opencode.ai/docs/troubleshooting).

Only change service environment, restart a shared service, or launch a test server
when the side effects are acceptable. Redact secrets and user content before
sharing logs.

If the plugin fails to load with "Plugin must export a default definition with an
id and an effect or setup function", check the logged `entrypoint=` path:

- `dist/index.js` means a V1 build is being loaded. A background service started
  before the package exports changed can keep that entrypoint cached even after
  config reloads; `opencode service restart` re-resolves it to the source exports.
- A path under a config `plugins/` directory is an autodiscovered copy that loads
  alongside the configured checkout. Move stale copies outside discovery.
- Legacy `tui.json` registrations are ignored by V2; archive them to avoid
  confusion. The installer warns about all three hazards without changing files.

`opencode plugin list` shows the host's current plugin status.

## Architecture

Current code locations:

```text
src/
  index.ts          V2 server quota service, polling, and RPC handlers
  tui.tsx           Official sidebar slot and provider commands
  rpc.ts            Validated snapshot, override, refresh, and event contract
  server/           Credentials, provider adapters, quota service, and legacy importer
  providers/        Go/Copilot fetch adapters and pure Zen budget domain logic
  tui/              Snapshot and Zen lifecycles, view models, and renderers
  lib/              Shared provider contracts, metadata, and HTTP/runtime utilities
tests/              Provider, package, entrypoint, and utility tests
scripts/            Unified V2 registration, package smoke test, debug launcher
```

The V2 data path uses server-owned quota state and persistent overrides, a shared
validated RPC contract, and a reactive TUI using `sidebar.content`. The
read-only legacy override importer migrates old user data; quota snapshots are
not transported through cache files.

For boundaries, lifecycle, migration caveats, and authoritative API links, read
[OpenCode Plugin Architecture](docs/instructions/opencode-plugin-architecture.md)
and [SDK Reference](docs/instructions/sdk-reference.md). Contributor-specific
instructions live in [AGENTS.md](AGENTS.md).

## Exports

| Export | Source |
|--------|--------|
| `.` / `./server` | `src/index.ts` |
| `./tui` | `src/tui.tsx` |
| `./rpc` | `src/rpc.ts` |

The published runtime graph includes the V2 service, provider fetchers, pure Zen
budget domain logic, shared metadata, and TUI renderers. The read-only legacy
override importer remains for existing user cache data.

## Specifications

See [the specification workflow](docs/specs/README.md) for shared specs and
explicitly requested local-only plans. An ignored plan is not included in the
published package or a normal clone.

## License

MIT
