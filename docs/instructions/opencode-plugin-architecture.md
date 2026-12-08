# OpenCode Plugin Architecture

This reference describes Budget Maxxer's V2 target and the boundaries to preserve
during migration. The current implementation still uses V1 APIs; the target is
not yet a verified release.

Use the [official plugin guide](https://opencode.ai/docs/build/plugins) and the
target release's exported types for API details. This document deliberately does
not reproduce the full upstream API, event, agent, or configuration catalogs.

## Package Parts

A V2 plugin is one package with server, TUI, optional GUI, and optional RPC parts.
Budget Maxxer targets server, TUI, and a shared RPC contract:

| Part | Entrypoint | Responsibility |
|------|------------|----------------|
| Server | `.` or `./server` | Credentials, quota requests, state, RPC handlers |
| TUI | `./tui` | Sidebar, provider commands, dialogs, selected-model following |
| RPC | `./rpc` | Validated shared method/event contract without initialization |

Both executable parts default-export `Plugin.define({ id, setup })`. The server
imports from `@opencode/plugin`; the TUI imports from `@opencode/plugin/tui`.
The shared contract uses `Rpc.define` from `@opencode/plugin/rpc`.

The official docs support source TS/TSX exports. Any selected build strategy must
publish every referenced module and resolve imports outside the development
workspace. Current `dist` exports and the TUI copy script remain legacy code to
migrate; they are not V2 constraints.

## Data Flow and Ownership

```text
Provider endpoints
        |
Server polling + account-scoped snapshots + durable session overrides
        |
Validated RPC methods and location-scoped update events
        |
TUI reactive state + selected prompt model
        |
sidebar.content
```

The TUI must not import credential discovery, provider factories, polling, or
server filesystem state. Shared provider labels and aliases should be lightweight
data, not an import path that initializes server implementations.

Keep fresh quota state in server memory and ordinary persistent preferences in
plugin storage. Verify storage scope and concurrency before choosing keys.
Storage is not an assumed secure credential vault.

The existing cache file is a migration input, not a cross-process transport.
Its in-memory mutex cannot prevent separate processes overwriting each other.
Import old overrides deliberately and idempotently; do not treat cached quota as
fresh or silently associate it with a different account.

## Server Lifecycle

Register hooks on their owning domains and definitions through synchronous,
repeatable transforms. Setup owns polling, subscriptions, and cancellation;
return cleanup for those resources. Dispose partially initialized resources on
failure, and allow all provider cleanup attempts even if one fails.

Provider adapters should receive the services they need, such as a logger,
credential resolver, and quota result sink. Keep parsing logic independent of
OpenCode initialization so it remains fixture-testable.

Dashboard cookies for Go/Zen are different from model API credentials. Retain the
current env-based setup initially. Validate the integration connection and token
type before using native credentials for the Copilot quota endpoint.

## Event Reference

There are three distinct mechanisms:

- Server: `ctx.event.subscribe({ types, signal })` returns an async iterable.
- TUI native data: `context.data.on(type, callback)` returns unsubscribe.
- Plugin RPC: `rpc.events.on(name, callback)` returns unsubscribe.

Use inferred payload types, not V1 `event.properties` assumptions. Native and RPC
client subscriptions are live-only and can terminate on source failure. Subscribe
again after recovery and fetch a fresh snapshot; revisions must protect against
out-of-order responses. Scope RPC method requests and filter event locations.

For request tracking, do not let auxiliary title or compaction calls change the
displayed provider. Prefer the selected prompt model in the TUI for auto-follow.
See [server hooks](https://opencode.ai/docs/build/plugins/server#hooks) and
[client subscriptions](https://opencode.ai/docs/build/client#stream-events).

## TUI Integration

The official sidebar slot is `sidebar.content` (also `sidebar.footer`), registered
through `context.ui.slot`. Its input includes a required `sessionID`.
Other slots have distinct inputs; consult the target SDK's slot map.

Use `context.keymap.layer` for commands, `context.ui.dialog.select` for provider
selection, `context.ui.toast.show` for notifications, and `usePlugin()` for context
inside host-rendered components. Keep model, props, and semantic theme reads
reactive. Resolve command session context from the current route even when the
sidebar is hidden.

Use Solid cleanup for component resources and returned setup cleanup for plugin
resources. Do not wrap or inspect internal host prompt/renderable structures.
See [the official TUI API](https://opencode.ai/docs/build/plugins/cli).

## Configuration and Loading

A single package-directory entry under `plugins` in `opencode.json(c)` loads both
server and TUI parts. Configured single-file paths are not supported. Discovered
plugin files and package directories follow the separate
[discovery rules](https://opencode.ai/docs/plugins#discover).

V2 terminal preferences and TUI-only plugin entries belong in global `cli.json`,
not `tui.json`. Preserve unrelated configuration during installation/uninstallation.
Prefer supported CLI package management when appropriate; do not assume the repo's
legacy installer scripts have already been ported.

## Agent Guidance and Skills

Keep project constraints and task routing in [AGENTS.md](../../AGENTS.md).
Keep conditional procedures in the bundled skills rather than copying upstream
manuals into the persistent instructions.

V2 still discovers `.agents/skills` as a compatibility source. Do not move it
without a concrete reason. Discovery advertises metadata; bodies and supporting
files load on demand. See the official [skills](https://opencode.ai/docs/skills),
[instructions](https://opencode.ai/docs/instructions), and
[agents](https://opencode.ai/docs/agents) references for current behavior.

## Verification and Related References

Verify fresh installed-package loading, explicit locations, multiple sessions and
clients, account changes, recovery, stale/error states, and unload cleanup.
Source review is not runtime proof.

- [Client and SDK choices](sdk-reference.md)
- [Ecosystem resources](ecosystem-reference.md)
- [V1 plugin migration](https://opencode.ai/docs/build/plugins/migrate-v1)
