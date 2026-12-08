# Budget Maxxer — Development Guide

## Project and Migration Status

Budget Maxxer displays OpenCode Go, OpenCode Zen, and GitHub Copilot quota data
in the TUI sidebar. Preserve per-session provider overrides and `/budget:show`.

The implementation and package scripts still use V1 APIs. Development guidance
now targets OpenCode V2, initially 2.4.4; documentation updates are not evidence
that the runtime migration is complete. Read the relevant source before changing
it, and label proposed behavior separately from verified behavior.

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

`pnpm run build` currently emits server output and copies the TUI entrypoint.
`pnpm run dev` currently watches TypeScript output only. These are legacy build
details, not requirements for the V2 package layout.

The current `plugin:install`, `plugin:uninstall`, `dev:install`, and
`dev:uninstall` scripts edit global configuration using V1 conventions. Do not
run them for V2 validation until they have been migrated and their use approved.
Do not install, publish, or change global service/config settings as a side effect
of documentation, testing, or implementation work.

## Architecture and Boundaries

- Current entrypoints: `src/index.ts` and `src/tui.tsx`; adapters: `src/providers/`;
  shared utilities: `src/lib/`; presentation: `src/tui/`; tests: `tests/`.
- The existing `src/cache.ts` file bridge is legacy. Its in-memory mutex does not
  coordinate separate server and TUI processes.
- V2 target: server-owned polling and credentials, a validated shared RPC contract,
  and a TUI that reads snapshots/events rather than server files.
- Keep shared metadata/contracts free of server initialization and credentials.
  TUI code must not import provider factories, polling, or auth implementations.
- Preserve provider parsers and quota meaning unless tests demonstrate a change
  is needed. Go/Zen dashboard scraping and Copilot's internal quota endpoint are
  upstream dependencies, not APIs made official by this migration.
- Use `ctx.storage` for ordinary plugin state where appropriate; do not assume
  it is a secure credential vault or an atomic transaction API.
- Keep credentials out of logs, fixtures, RPC payloads, and committed files.
  Dashboard cookies are not model API keys; do not overwrite native credentials.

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
