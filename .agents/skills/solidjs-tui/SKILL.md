---
name: solidjs-tui
description: Apply SolidJS signals, memos, resources, stores, control flow, and ownership to OpenCode V2 terminal components. Use for reactive state, async races, or lifecycle cleanup; use plugin-tui for host APIs.
---

# SolidJS in V2 TUI Plugins

Use this skill for reactivity and resource ownership, not a catalog of OpenCode
internals. Before changing host integration, read
[plugin-tui](../plugin-tui/SKILL.md) and the
[official TUI guide](https://opencode.ai/docs/build/plugins/cli).
Check OpenTUI helpers against the installed peer version's public exports rather
than assuming a hook exists because an older guide listed it.

## Context and Reactive Reads

Components rendered through a host slot, route, or dialog can use
`usePlugin()` from `@opencode/plugin/tui`. The context is not a global variable.

```tsx
/** @jsxImportSource @opentui/solid */
import { usePlugin } from "@opencode/plugin/tui"
import { createMemo, Show } from "solid-js"

export function ProviderLabel() {
  const context = usePlugin()
  const providerID = createMemo(() => context.ui.model.current()?.providerID)

  return (
    <Show when={providerID()} fallback={<text>No model selected</text>}>
      {(id) => <text fg={context.theme.text.base}>{id()}</text>}
    </Show>
  )
}
```

Keep prop accesses inside JSX or reactive computations. Destructuring a changing
prop or capturing `context.ui.model.current()` once can freeze its initial value.
Read theme tokens inside reactive rendering too.

## Choose a Primitive

| Need | Primitive |
|------|-----------|
| Local scalar state | `createSignal` |
| Derived value | `createMemo` |
| Side effect responding to dependencies | `createEffect` |
| Async result with loading/error state | `createResource` |
| Nested state with fine-grained updates | `createStore` from `solid-js/store` |
| Conditional rendering | `Show`, `Switch`, `Match` |
| List rendering | `For`, or `Index` when position is the intended identity |
| Owned resource teardown | `onCleanup` |

Use accessors in JSX rather than invoking a component as an ordinary function to
capture a one-time result. Effects are not a substitute for derived values.
Do not perform network calls in memos or keymap layer factories.

## Async Data

An illustrative component using the native TUI cache:

```tsx
/** @jsxImportSource @opentui/solid */
import { usePlugin } from "@opencode/plugin/tui"
import { createResource, Show } from "solid-js"

export function SessionTitle(props: { sessionID: string }) {
  const context = usePlugin()
  const [session] = createResource(
    () => props.sessionID,
    async (sessionID) => {
      await context.data.session.sync(sessionID)
      return context.data.session.get(sessionID)
    },
  )
  return (
    <Show when={!session.loading} fallback={<text>Loading session…</text>}>
      <text fg={context.theme.text.base}>
        {session.error ? "Could not load session" : session()?.title ?? "Session"}
      </text>
    </Show>
  )
}
```

This illustrates one refresh per source change, not a quota-state implementation.
For Budget Maxxer quota data, use the shared RPC contract and revisioned snapshots.
Do not import server auth or read the server's files.

For manual async effects:

1. Capture the requested session/location and a generation or revision.
2. Register cleanup synchronously; abort cancellable work and unsubscribe.
3. Before applying a response, check that its owner/source is still current.
4. Handle expected transport failures without leaving an unhandled rejection.
5. Keep old data explicitly stale if displayed; do not silently relabel it fresh.

`createResource` manages resource state, but it does not automatically abort every
underlying fetch or dispose external subscriptions. Cancellation and server
snapshot ordering still need an explicit design.

## Ownership and Cleanup

Solid computations and cleanups belong to their reactive owner. Do not equate
signals with timers: signals hold state; timers/listeners need resource cleanup.

```tsx
/** @jsxImportSource @opentui/solid */
import { createSignal, onCleanup } from "solid-js"

export function Elapsed() {
  const [seconds, setSeconds] = createSignal(0)
  const timer = setInterval(() => setSeconds((value) => value + 1), 1000)
  onCleanup(() => clearInterval(timer))
  return <text>{seconds()}s</text>
}
```

- In mounted components, register cleanup with `onCleanup`.
- For plugin-level resources, return cleanup from V2 `setup`.
- Detached `createRoot` owners require their disposer to be called. If a detached
  root is needed, register cleanup for its timers/listeners inside that root and
  connect its disposer to the owning plugin.
- An `await` does not preserve the previous Solid owner automatically. Do not
  create computations in asynchronous continuations without checking ownership.
- Use `getOwner`/`runWithOwner` only for an identified ownership need; do not add
  detached roots everywhere to hide leaks.

OpenCode's `context.keymap.layer` is explicitly scoped by the host, including
calls from setup after an await. Do not infer the same guarantee for all Solid
primitives. Check each API's documented lifecycle.

## Control Flow and Errors

Use `Show` for nullable provider data and `For` for stable item identity.
Keep mutable props reactive inside child components. Catch asynchronous errors at
their promise boundary; a rendering error boundary alone cannot catch an
unhandled background promise.

Do not wrap the internal built-in prompt or inspect host renderable structure.
Use documented slots to add content. For lower-level rendered resources such as
syntax styles, follow the target OpenTUI owner and idle-destruction contract in
the official TUI guide.

## Verification

Exercise source changes, unmounts, reloads, rejected requests, theme changes, and
out-of-order responses. Confirm listeners and timers stop after disposal.
Read [plugin-logging](../plugin-logging/SKILL.md) before adding diagnostics.
Report source inspection separately from compiled or live behavior.
