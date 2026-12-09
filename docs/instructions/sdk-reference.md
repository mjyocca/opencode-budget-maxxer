# OpenCode SDK Reference

Use this page to choose the right V2 API, not as a copied endpoint catalog.
Budget Maxxer's public source entrypoints use `@opencode/plugin@2.4.4`. The V2
source and development type-check no longer depend on V1 plugin/SDK packages.
The server/RPC/TUI source is type-checked and the packed TUI is headlessly rendered;
live provider data and interactive host behavior are not yet validated in OpenCode.

## Choose an API

| Task | Package or supplied context | Official reference |
|------|-----------------------------|--------------------|
| Server plugin lifecycle, hooks, transforms | `@opencode/plugin`, `setup(ctx)` | [Server plugins](https://opencode.ai/docs/build/plugins/server) |
| TUI slots, commands, dialogs, model state | `@opencode/plugin/tui`, `setup(context)` | [TUI plugins](https://opencode.ai/docs/build/plugins/cli) |
| Shared plugin methods/events | `@opencode/plugin/rpc` | [Plugin RPC](https://opencode.ai/docs/build/plugins/rpc) |
| External HTTP client | `@opencode/client` | [JavaScript client](https://opencode.ai/docs/build/client) |
| In-process embedding | V2 SDK | [SDK](https://opencode.ai/docs/build/sdk) |

Plugins already receive a context/client. Do not start another OpenCode server or
create a second client solely to call plugin APIs. In-process SDK embedding is not
required for this sidebar.

## Verify the Target Contract

Before writing integration code:

1. Confirm the OpenCode version and the package version being targeted.
2. Read the relevant official V2 page.
3. Inspect the package's public exports and declaration files for that version.
4. Compile against that dependency in the implementation phase.
5. Exercise the installed package in an approved environment.

Published 2.4.4 declarations checked during this documentation pass:

- [Package exports](https://unpkg.com/@opencode/plugin@2.4.4/package.json)
- [Server exports](https://unpkg.com/@opencode/plugin@2.4.4/dist/promise/index.d.ts)
- [TUI context](https://unpkg.com/@opencode/plugin@2.4.4/dist/tui/context.d.ts)
- [RPC export](https://unpkg.com/@opencode/plugin@2.4.4/dist/rpc.d.ts)

Rolling docs may contain later additions. Report discrepancies rather than
guessing a replacement or importing private host modules.

## Client Calls and Responses

The server context exposes domain methods directly, such as
`ctx.session.get({ sessionID })`. The TUI supplies `context.client` plus reactive
cached data through `context.data`. Use their actual types rather than assuming
V1 `{ path, body }` arguments or universally unwrapping `.data`.

An illustrative external-client module, not code required inside this plugin:

```ts
import { OpenCode } from "@opencode/client"

const client = OpenCode.make({ baseUrl: "http://localhost:4096" })
const session = await client.session.get({ sessionID: "example-session-id" })
```

The URL/session ID are placeholders. Reuse the intended server's authentication
and location context; do not connect anonymously to a guessed service endpoint.
For local service discovery, use the official client's service API only when the
task requires it and account for its process-starting side effects.

## RPC Calls and Events

Define the contract in a side-effect-free module and register it on the server.
The TUI creates a typed subclient with `context.client.rpc(contract)`.

Method request options carry `location`, `signal`, and optional headers separately
from the contract's input. No location is selected merely by creating a subclient.
Events carry `data` and `location`; subscriptions can receive multiple locations.
On the server, `ctx.location` identifies the plugin instance, not an incoming
session. In `@opencode/plugin@2.4.4`, `ctx.session.get({ sessionID })` returns a
session with `location.directory`; compare that value to `ctx.location.directory`
before exposing or mutating session-scoped RPC state, and fail closed if the
session cannot be verified.

Native and RPC event streams are live-only, without automatic replay or client
reconnection. Handle source failures, resubscribe after recovery, and refetch a
snapshot. A callback failure can end an RPC listener; handle expected failures
without silently losing updates.

Never return credentials in RPC output. Keep state revision and session/account
isolation checks on both sides of the boundary.

## Package Validation

Source TS/TSX exports are documented by V2. If using them, publish the entire
runtime dependency graph and use imports the installed host can resolve.
If retaining a compiled build, verify the emitted extensions and declarations.

`pnpm check:package` tests packed imports and headless rendering in a temporary
consumer. It installs dependencies without lifecycle scripts and requires Bun,
npm, and network access. It does not test actual OpenCode registration/reload.
Keep that distinction when reporting V2 compatibility.

For project-specific responsibilities, see
[OpenCode Plugin Architecture](opencode-plugin-architecture.md).
