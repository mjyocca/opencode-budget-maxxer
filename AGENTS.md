# Budget Maxxer — Development Guide

## Project and Migration Status

Budget Maxxer displays OpenCode Go, OpenCode Zen, and GitHub Copilot quota data
in the TUI sidebar. Preserve per-session provider overrides and `/budget:show`.

Public entrypoints target OpenCode 2.4.4 and include the server quota service,
typed RPC, reactive sidebar, and `/budget:show`. Go uses the documented usage API;
Zen/Console budgets use the TUI usage-limits API. The packed package is headlessly
tested, but interactive host behavior and Zen budget contents still need live
validation. V1 provider classes and helper modules have been retired; the
read-only legacy override importer remains for existing user cache data.
Read the relevant source before changing it, and distinguish implemented,
source-reviewed, and host-validated behavior.

For OpenCode API work, fetch the relevant
[official V2 documentation](https://opencode.ai/docs/build/plugins) and check
the target release's exported types. If they disagree, report the discrepancy;
do not fall back silently to V1 examples or internal host APIs.

## Commands

Run from the repository root; verify scripts in `package.json` as they change:

```bash
pnpm install
pnpm run build:check
pnpm test
```

Use Node.js >=26.4 for development with the pinned OpenTUI runtime.
`pnpm run build` type-checks the source exports without emitting files.
`pnpm run dev` watches type-check results. `pnpm run check:package` packs into a
temporary consumer, installs its dependencies without lifecycle scripts, and
uses Bun >=1.3.14 for a headless renderer smoke test. It does not start OpenCode,
but needs network/package-manager access.

`plugin:install` and `dev:install` both register this checkout's absolute directory
under native `plugins` in server config. Their uninstall counterparts unregister
only this checkout; terminal configs and source files are retained. The helpers
accept `--config FILE` for isolated tests or an explicit project/user config.
They convert legacy-only registration lists, but refuse ambiguous mixed lists.
Do not install, publish, or change global service/config settings as a side effect
of documentation, testing, or implementation work.

## Architecture and Boundaries

- Current entrypoints: `src/index.ts` and `src/tui.tsx`; adapters: `src/providers/`;
  shared utilities: `src/lib/`; presentation: `src/tui/`; tests: `tests/`.
- The package exports the V2 service, providers, presentation, and shared contract.
  Expand `package.json`'s files allowlist and graph tests when adding reachable
  modules.
- Provider quota fetchers/types are shared V2 modules; do not restore the retired
  V1 provider-class, hook-composition, or cache-transport layers.
- `src/server/legacy-import.ts` reads old override data once through the V2
  service; it never writes, deletes, or treats cached quota as fresh.
- V2 architecture: server-owned polling and credentials, a validated shared RPC
  contract, and a TUI that reads snapshots/events rather than server files.
- Keep shared metadata/contracts free of server initialization and credentials.
  TUI code may import dependency-free provider-domain models and pure calculations,
  but must not import provider factories, polling, or auth implementations.
- Preserve provider parsers and quota meaning unless tests demonstrate a change
  is needed. Go's `/inference/go/v1/usage` and Console `usage.limits` contracts are
  documented APIs; Copilot's quota endpoint remains an internal upstream dependency.
- Use `ctx.storage` for ordinary plugin state where appropriate; do not assume
  it is a secure credential vault or an atomic transaction API.
- Keep credentials out of logs, fixtures, RPC payloads, and committed files.
  Go uses the OpenCode integration token or `OPENCODE_API_KEY`; never expose it
  through the TUI or RPC.

## V2 Integration Rules

- Default-export `Plugin.define({ id, setup })` using `@opencode/plugin` on the
  server and `@opencode/plugin/tui` in the TUI. Keep IDs stable.
- Register hooks/transforms on their owning domains. Transform callbacks must
  remain synchronous, repeatable state edits.
- Return cleanup from `setup` for owned timers, subscriptions, and in-flight work.
  Check automatic registration disposal before adding redundant cleanup.
- Render JSX through OpenTUI/Solid with a compatible JSX configuration and peers;
  do not bundle another copy of the host UI runtime.
- Use `context.ui.slot({ append: "sidebar.content", render })`. Its input has
  `sessionID: string`; other slots have their own typed inputs.
- Use official keymap layers, dialogs, toasts, semantic theme tokens, and
  `usePlugin()` in host-rendered components. Do not substitute `any` for SDK typing.
- Determine command session context from the current route, even with a hidden
  sidebar. Keep slot props reactive and handle absent/unsupported selected models.
- Scope RPC calls and filter events by location. Events are live-only; restore
  subscriptions and fetch fresh snapshots after disconnection.
- One `plugins` entry in `opencode.json(c)` loads server and TUI package parts.
  Configured local paths name directories. `cli.json` is for terminal settings
  and TUI-only plugins; do not write legacy `tui.json`.
- Validate every runtime import from a fresh installed package. Workspace aliases
  and stale ignored build artifacts must not conceal missing published modules.

## Task Routing

Load only the skill needed for the task; discovery advertises skills, not their
full contents. These paths resolve from this file:

| Task | Read |
|------|------|
| First V2 entrypoint/tool/slot | [plugin-quick-start](.agents/skills/plugin-quick-start/SKILL.md) |
| Server hooks, polling, or RPC | [plugin-server](.agents/skills/plugin-server/SKILL.md) |
| Sidebar, commands, dialogs | [plugin-tui](.agents/skills/plugin-tui/SKILL.md) |
| Solid ownership or async reactivity | [solidjs-tui](.agents/skills/solidjs-tui/SKILL.md) |
| Config, plugin options, credentials | [plugin-config-patterns](.agents/skills/plugin-config-patterns/SKILL.md) |
| Logging and diagnostics | [plugin-logging](.agents/skills/plugin-logging/SKILL.md) |
| Loading/service/skill failures | [opencode-troubleshooting](.agents/skills/opencode-troubleshooting/SKILL.md) |
| Agent definitions and permissions | [opencode-agents](.agents/skills/opencode-agents/SKILL.md) |
| Significant feature specification | [plugin-spec](.agents/skills/plugin-spec/SKILL.md) |

For architecture boundaries, read
[the project architecture reference](docs/instructions/opencode-plugin-architecture.md).
For client versus plugin API choices, read
[the SDK reference](docs/instructions/sdk-reference.md). Report a missing required
reference rather than inventing its contents.

## Verification

After code changes, run the applicable tests and type-check. For integration
changes, also verify installed-package loading, session/location isolation,
reconnection, and reload/disable cleanup in an approved test environment.

For documentation and skills, check links, code fences, commands against
`package.json`, and examples against official V2 contracts. Report static checks
separately from compilation, skill-loading checks, and live runtime tests.
Config changes normally reload automatically; `/reload` forces a full reload.
Unwatched source dependencies may need separate handling. Do not routinely restart
the shared service; reserve that action for approved lifecycle diagnostics.

Keep migration progress in the requested spec, not in this persistent guide.
Local-only specs are not necessarily included in stashes or shared worktrees.
Preserve unrelated changes, existing commits, stashes, and ignored local artifacts.
