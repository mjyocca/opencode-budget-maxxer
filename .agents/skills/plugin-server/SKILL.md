---
name: plugin-server
description: Develop OpenCode V2 server plugins using Plugin.define, domain hooks and transforms, tools, RPC, and cleanup. Use when editing server initialization, provider polling, or the server side of the TUI contract.
---

# V2 Server Plugin Development

Before implementation, fetch the
[official server guide](https://opencode.ai/docs/build/plugins/server) and compare
the chosen APIs with the target release's exported types. For a V1 port, also read
the [migration guide](https://opencode.ai/docs/build/plugins/migrate-v1).
Do not use internal host source paths as public API contracts.

## Entrypoint and Context

```ts
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "example",
  async setup(ctx) {
    const directory = ctx.location.directory
    const enabled = ctx.options.enabled !== false
    await ctx.storage.set("last-load", { directory, enabled })
  },
})
```

The context exposes domains such as `ctx.session`, `ctx.integration`, `ctx.tool`,
`ctx.rpc`, and `ctx.storage`. It is not the V1 `{ client, directory, $ }` input.
`ctx.location` describes this instance, not every session/event it may observe.

## Hooks and Transforms

- Intercept operations with domain hooks, for example
  `await ctx.session.hook("model.request", event => { ... })`.
- Register definitions through domain transforms. Keep transform callbacks
  synchronous, cheap, and repeatable; perform one-time I/O outside them.
- Registrations are scoped to plugin lifetime. Keep a registration only when
  earlier explicit disposal is necessary.
- Read the hook's semantics, not just its closest V1 name. Prompt admission
  precedes model resolution; model context and native HTTP are different layers.
- For provider tracking, auxiliary title/compaction/generate requests must not
  override the selected provider. Check `kind` when using request hooks.

## Tools

Illustrative complete server module:

```ts
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "example.tools",
  async setup(ctx) {
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "greeting",
        description: "Return a greeting.",
        input: {
          type: "object",
          properties: { name: { type: "string" } },
          required: ["name"],
          additionalProperties: false,
        },
        async execute(input) {
          const { name } = input as { name: string }
          return { content: `Hello ${name}!` }
        },
      })
    })
  },
})
```

Use the target SDK's supported input schemas and structured result. Pass executor
`context.signal` to cancellable work. Do not swallow permission denials as
successful tool output.

## Events and Resource Ownership

Use `ctx.event.subscribe({ types, signal })`, an async iterable, for public events.
Abort the stream during cleanup and handle unexpected stream failure explicitly.
Do not copy V1 `event.properties` payload assumptions; use inferred event types.

Return cleanup from `setup` for owned timers, requests, sockets, and subscriptions.
If setup fails after allocating resources, clean up those resources before
rethrowing. Prevent overlapping polls, handle asynchronous errors, and abort
in-flight requests when unloaded. One provider's cleanup failure must not stop
the others from cleaning up.

## RPC Boundary

Before defining methods/events, read the
[RPC guide](https://opencode.ai/docs/build/plugins/rpc) and
[project architecture](../../../docs/instructions/opencode-plugin-architecture.md).

1. Define a shared validated contract with `Rpc.define` from
   `@opencode/plugin/rpc`; do not import provider implementations into it.
2. Register implementations with `await ctx.rpc.register(contract, handlers)`.
3. Use the registration's `events.emit` for validated object event payloads.
4. Declare expected errors; reserve `rpc.*` names for the framework.
5. Propagate cancellation and validate session/location association. In
   `@opencode/plugin@2.4.4`, `ctx.location` is the plugin instance's location,
   not the incoming session's location. Before reading or mutating session-keyed
   state, resolve the session with `await ctx.session.get({ sessionID })` and
   compare `session.location.directory` with `ctx.location.directory`. Fail
   closed if lookup fails or the locations differ, and pass the RPC
   `context.signal` to the lookup. Verify the return shape again when targeting
   a different SDK release.

Every method needs input/output schemas, and the contract needs an `events` map,
even when empty. A no-value method can accept and return `{}` under object schemas;
do not return `undefined` when an object is required.

The server owns credentials and quota state. Never expose secrets through RPC.
Serialize durable override changes and publish revisions so stale responses cannot
replace newer state. Events are live-only, not a durable queue.

## Configuration and Credentials

Use `ctx.options` for plugin options and `ctx.storage` for ordinary durable JSON
state. Inspect storage scope and concurrency behavior; do not assume transactions.
Read [plugin-config-patterns](../plugin-config-patterns/SKILL.md) before changing
credentials. The provider API key and a dashboard browser cookie are not
interchangeable.

## Verification

Test registration, invalid input, errors, account/location isolation, cancellation,
and reload cleanup. Test the actual published file layout. For diagnostics, use
[plugin-logging](../plugin-logging/SKILL.md); never dump credential objects.
