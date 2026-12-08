# opencode-budget-maxxer

Provider usage limits and quota data for OpenCode Go, OpenCode Zen, and GitHub
Copilot, displayed in the terminal sidebar with per-session provider selection.

> **V2 migration in progress.** The current implementation, dependencies, and
> installer scripts still use OpenCode V1 APIs. The development guidance now
> describes the V2 target, initially 2.4.4. V2 compatibility has not yet been
> validated; changing the config entry alone will not make the old plugin run.

## Features

The existing V1 implementation provides:

- Provider-specific quota bars, usage, and reset information.
- Per-session selection through `/budget:show`, including manual overrides.
- Automatic following of the provider used by the session.
- Polling adapters for Go, Zen, and Copilot.

The V2 port aims to preserve those workflows while using the official sidebar,
reactive selected-model following, and server-to-TUI RPC instead of a shared file.

Go and Zen currently scrape dashboard pages using a browser session cookie.
Copilot uses an internal GitHub quota endpoint. These upstream formats can change;
the OpenCode plugin API migration does not make them public quota APIs.

## Demo

These are screenshots of the legacy implementation, not evidence of V2 support.
They will be reviewed again after the migrated UI is available.

<p align="center">
  <img src="docs/images/demo-opencode-go.png" alt="Legacy OpenCode Go sidebar showing rolling, weekly, and monthly usage" width="500" />
  <br />
  <em>OpenCode Go</em>
</p>

<p align="center">
  <img src="docs/images/demo-opencode-zen.png" alt="Legacy OpenCode Zen sidebar showing balance and monthly spending limit" width="500" />
  <br />
  <em>OpenCode Zen</em>
</p>

<p align="center">
  <img src="docs/images/demo-copilot.png" alt="Legacy GitHub Copilot sidebar showing monthly quota usage" width="500" />
  <br />
  <em>GitHub Copilot</em>
</p>

## Installation

### OpenCode V2 — Target Configuration

Do not use the current install scripts for a V2 setup. After the implementation
and package layout have been migrated and verified, V2 uses one package-directory
entry in `opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-budget-maxxer"]
}
```

That entry loads both server and TUI package parts. A configured local path must
name a directory, not `dist/index.js`. Do not add a second TUI entry:
global `cli.json` is for terminal settings and TUI-only plugins.

The default user configuration directory is `~/.config/opencode`, with documented
XDG/override support. Do not confuse it with macOS system/managed configuration.
See the official [plugin loading guide](https://opencode.ai/docs/plugins).

### Existing V1 Installation Scripts

For users maintaining a separate compatible V1 setup, the existing
`scripts/install.sh` and `pnpm plugin:install` workflow builds the plugin and
registers it in server config plus legacy `tui.json`. The corresponding uninstall
scripts remove those registrations. These scripts modify global configuration;
review them before use and do not point them at a converted V2 setup.

Do not run a remote `main` install script as part of testing this migration branch.
Use an isolated, approved environment for installed-package validation. Preserve
existing configuration and credentials; do not delete them to troubleshoot loading.

## Development

### Prerequisites and Checks

The current package declares Node.js >=20 and pnpm 10. Run commands from the
repository root:

```bash
pnpm install
pnpm run build:check
pnpm test
```

The current type-check still uses V1 dependencies. A passing result is not proof
that a V2 package loads. During migration, validate the targeted V2 SDK types and
a fresh installed package outside the workspace.

### Current Scripts

| Command | Current behavior |
|---------|------------------|
| `pnpm build` | Compile TypeScript, rewrite aliases, copy the raw TUI entrypoint |
| `pnpm build:check` | Type-check without emitting |
| `pnpm dev` | Watch TypeScript output; not a complete TUI rebuild workflow |
| `pnpm test` | Run the Vitest suite |
| `pnpm test:watch` | Run tests in watch mode |
| `pnpm plugin:install` / `plugin:uninstall` | Edit global configuration using V1 conventions |
| `pnpm dev:install` / `dev:uninstall` | Edit legacy global TUI registration |
| `pnpm debug` | Launch through a legacy script whose flags still need migration |

Build, registration, and debug scripts must be updated alongside the implementation.
Do not source `.env.local.example` for V2 yet: it still injects a V1 single-file
plugin entry.

V2 config normally reloads automatically; `/reload` forces a full reload.
Unwatched local source dependencies may need additional handling. Routine config
edits should not require restarting the shared background service.

### Credentials and Remote Clients

The current Go/Zen adapters read `OPENCODE_GO_AUTH_COOKIE` and
`OPENCODE_GO_WORKSPACE_ID`. The current Copilot resolver checks `GITHUB_TOKEN` or
`COPILOT_TOKEN`, then legacy config/auth sources. Those legacy native credential
reads need migration to verified V2 integration APIs.

For the V2 target, provider requests and credentials belong to the server.
Environment values in a new TUI shell do not update an already-running shared
service. Remote clients must not need local copies of server credentials or
cache files. Browser-opening setup actions should still run on the TUI machine.

Never commit or share cookies, tokens, auth headers, or real credential fixtures.
Dashboard browser cookies are not model API keys. Persistent cookie storage is
not part of the initial port.

### Diagnostics

Start with `opencode service status` and inspect existing installed-build logs at
`~/.local/share/opencode/log/opencode.log`. Filter by process `role`, run ID, and
plugin identifier. See the official
[troubleshooting guide](https://opencode.ai/docs/troubleshooting).

Only change service environment, restart a shared service, or launch a test server
when the side effects are acceptable. Redact secrets and user content before
sharing logs.

## Architecture

Current code locations:

```text
src/
  index.ts          V1 server initialization and provider tracking
  tui.tsx           V1 sidebar and commands
  cache.ts          Legacy quota/session file bridge
  providers/        Provider adapters, authentication, and parsers
  tui/              Meter and provider renderers
  lib/              Shared utilities, setup, and V1 integration helpers
tests/              Provider and utility tests
scripts/            Build and registration scripts awaiting migration
```

The target architecture is server-owned quota state and persistent overrides,
a shared validated RPC contract, and a reactive TUI using `sidebar.content`.
The existing cache's in-memory mutex does not synchronize separate processes.

For boundaries, lifecycle, migration caveats, and authoritative API links, read
[OpenCode Plugin Architecture](docs/instructions/opencode-plugin-architecture.md)
and [SDK Reference](docs/instructions/sdk-reference.md). Contributor-specific
instructions live in [AGENTS.md](AGENTS.md).

## Exports

The package still advertises `.`, `./server`, and `./tui` under `dist`. The V2
target adds a shared `./rpc` contract and a coherent installed-source/build layout.
Consult `package.json` for actual exports; do not assume the target layout has
already shipped.

## Specifications

See [the specification workflow](docs/specs/README.md) for shared specs and
explicitly requested local-only plans. An ignored plan is not included in the
published package or a normal clone.

## License

MIT
