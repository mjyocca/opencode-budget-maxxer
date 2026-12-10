# OpenCode Plugin Architecture

This reference describes Budget Maxxer's current V2 architecture and the
boundaries to preserve. The server quota service, shared RPC contract, reactive
sidebar, and provider commands are implemented against 2.4.4. Source checks,
registration-helper tests, and headless package rendering pass; live quota
responses and interactive TUI behavior still need host validation.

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

The package uses the documented TS/TSX source-export layout. Its allowlist ships
the reachable service, fetch, contract, and presentation modules. Imports must
resolve outside the development workspace; no alias rewriting or copied `dist`
entrypoint is used.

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
server filesystem state. It may import dependency-free provider-domain types and
pure normalization/calculation helpers; keep host API calls and lifecycle
management in the owning server or TUI layer. Shared provider labels and aliases
should be lightweight data, not an import path that initializes server
implementations.

Each `src/providers/<provider>/catalog.ts` owns its lightweight provider metadata.
`src/lib/core/provider-catalog.ts` defines the shared source/capability contract,
and `src/lib/core/providers.ts` explicitly composes entries into the canonical
catalog used by both plugin parts. RPC snapshots contain discriminated states only
for server-polled providers; TUI-owned workspace budgets remain direct
usage-limits reads and are not represented as server `unconfigured` states.

Shared budget state and snapshot types live in
`src/lib/core/budget-contract.ts`; `src/rpc.ts` owns the validated wire schema
and re-exports those types for package consumers. Keep the server service
independent of the RPC schema module.

Keep fresh quota state in server memory and ordinary persistent preferences in
plugin storage. The quota service depends on the JSON storage port in
`src/lib/core/storage.ts`; the server entrypoint injects `ctx.storage`. Verify
storage scope and concurrency before choosing keys. Storage is not an assumed
secure credential vault or transaction API.

The read-only legacy importer treats the old cache file as a migration input, not
a cross-process transport. Its in-memory mutex cannot prevent separate processes
overwriting each other. Import old overrides deliberately and idempotently; do not
treat cached quota as fresh or silently associate it with a different account.

## Server Lifecycle

Register hooks on their owning domains and definitions through synchronous,
repeatable transforms. Setup owns polling, subscriptions, and cancellation;
return cleanup for those resources. Dispose partially initialized resources on
failure, and allow all provider cleanup attempts even if one fails.

`src/index.ts` is the server plugin definition; `src/server/setup.ts` composes
the typed adapter registry, credential resolvers, quota service, and RPC handlers.
`src/server/rpc-handlers.ts` owns the RPC boundary and session-location checks.
`src/lib/core/provider-adapter.ts` owns a shared data-fetch result contract;
server `ProviderAdapter` extends it with credential resolution, while
`src/tui/opencode-zen/usage-limits.ts` implements it with an injected, typed
OpenCode SDK usage client. Keep these ownership-specific dependencies at their
composition boundaries.
`src/server/provider-adapters.ts` composes the provider-owned server adapters.
Keep each server-only credential policy in `src/providers/<provider>/credentials.ts`
and its credential-to-fetch wiring in `src/providers/<provider>/server-adapter.ts`.
The quota service owns shared polling, retries, state, and cleanup. Provider
parsers remain independent of OpenCode initialization and fixture-testable.
TUI-owned providers such as Zen do not implement this server adapter contract.

Go uses the documented OpenCode usage endpoint with the native OpenCode
integration token (or an explicit `OPENCODE_API_KEY` fallback). Zen/Console
workspace budgets come from the TUI client's official usage-limits endpoint;
credit balance and auto-reload remain unavailable without a public API.
Copilot's internal quota endpoint uses the verified GitHub integration connection
or explicit token environment overrides.

## Event Reference

There are three distinct mechanisms:

- Server: `ctx.event.subscribe({ types, signal })` returns an async iterable.
- TUI native data: `context.data.on(type, callback)` returns unsubscribe.
- Plugin RPC: `rpc.events.on(name, callback)` returns unsubscribe.

Use inferred payload types, not V1 `event.properties` assumptions. Native and RPC
client subscriptions are live-only and can terminate on source failure. Subscribe
again after recovery and fetch a fresh snapshot; revisions must protect against
out-of-order responses. Scope RPC method requests and filter event locations.

The server's `ctx.location` identifies the plugin instance, not the session in an
RPC request. Before reading or changing session-keyed state, resolve the session
with `ctx.session.get({ sessionID })` and require its
`location.directory` to match `ctx.location.directory`. Fail closed when the
session cannot be resolved or belongs to another location.

For request tracking, do not let auxiliary title or compaction calls change the
displayed provider. Prefer the selected prompt model in the TUI for auto-follow.
See [server hooks](https://opencode.ai/docs/build/plugins/server#hooks) and
[client subscriptions](https://opencode.ai/docs/build/client#stream-events).

## TUI Integration

The official sidebar slot is `sidebar.content` (also `sidebar.footer`), registered
through `context.ui.slot`. Its input includes a required `sessionID`.
Other slots have distinct inputs; consult the target SDK's slot map.

`src/tui.tsx` composes command registration and the sidebar contribution from
`src/tui/commands.ts` and `src/tui/sidebar.tsx`. Use `context.keymap.layer` for
commands, `context.ui.dialog.select` for provider selection,
`context.ui.toast.show` for notifications, and `usePlugin()` for context inside
host-rendered components. Keep model, props, and semantic theme reads reactive.
Resolve command session context from the current route even when the sidebar is
hidden.

Keep JSX presentation in `src/tui/components/`. Provider-specific TUI data
adapters and lifecycle helpers belong under `src/tui/<provider>/`; for example,
`src/tui/opencode-zen/usage-limits.ts` owns the host API call and retry
composition, while the Zen polling lifecycle receives its fetch function as a
dependency.

Use Solid cleanup for component resources and returned setup cleanup for plugin
resources. Do not wrap or inspect internal host prompt/renderable structures.
See [the official TUI API](https://opencode.ai/docs/build/plugins/cli).

## Configuration and Loading

A single package-directory entry under `plugins` in `opencode.json(c)` loads both
server and TUI parts. Configured single-file paths are not supported. Discovered
plugin files and package directories follow the separate
[discovery rules](https://opencode.ai/docs/plugins#discover).

V2 terminal preferences and TUI-only plugin entries belong in global `cli.json`,
not `tui.json`. The repo's `dev:install`/`plugin:install` aliases now use the same
V2 helper to register this checkout once in server config; uninstall removes only
its local entries. The helper preserves options/comments, converts legacy-only
registration lists, and refuses conflicting mixed lists without writing.
It never clones/deletes source or edits terminal configs. See the
[installation workflow](../../README.md#installation) for paths and explicit
`--config` selection. Installed npm packages can use the supported OpenCode CLI
package-management commands instead.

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
