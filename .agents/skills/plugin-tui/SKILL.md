---
name: plugin-tui
description: Develop OpenCode V2 TUI plugins using official slots, keymap layers, dialogs, model state, and RPC. Use for sidebar and terminal UI changes; use solidjs-tui for reactive ownership and async state.
---

# V2 TUI Plugin Development

Fetch the [official TUI guide](https://opencode.ai/docs/build/plugins/cli) before
changing host integration. Check the target SDK's exported types; the examples
below follow the V2 API, initially targeting 2.4.4 for Budget Maxxer.

## Entrypoint and Slot

Illustrative `tui.tsx`:

```tsx
/** @jsxImportSource @opentui/solid */
import { Plugin, usePlugin } from "@opencode/plugin/tui"

function SessionLabel(props: { sessionID: string }) {
  const context = usePlugin()
  return <text fg={context.theme.text.base}>{props.sessionID}</text>
}

export default Plugin.define({
  id: "example.tui",
  setup(context) {
    return context.ui.slot({
      append: "sidebar.content",
      render: (input) => <SessionLabel sessionID={input.sessionID} />,
    })
  },
})
```

Import the official TUI entrypoint directly. Keep inferred SDK types rather than
an `api: any` compatibility layer. JSX requires a compatible OpenTUI/Solid setup;
do not assume a special copied `dist/tui.tsx` file is the only supported layout.

Slots use dot-separated paths and `prepend`, `append`, `before`, `after`, or
`replace`. Prefer additive placement so contributions coexist. The sidebar input
has `sessionID: string`; prompt slots may have optional session IDs. Consult the
typed slot map instead of imposing one optional signature on every slot.

## Commands and Dialogs

This setup fragment registers an illustrative selector:

```ts
context.keymap.layer(() => ({
  mode: "global",
  commands: [{
    id: "example.provider",
    title: "Choose provider mode",
    group: "Example",
    palette: true,
    slash: { name: "example-provider", arguments: true },
    async run(input) {
      const selected = input?.trim() || await context.ui.dialog.select({
        title: "Provider mode",
        options: [{ title: "Auto", value: "auto" }],
      })
      if (selected === undefined) return
      context.ui.toast.show({ message: selected, variant: "info" })
    },
  }],
}))
```

The layer factory must be pure. The host scopes layers to plugin lifetime and
the component/computation that created them; `layer` does not return a disposer.
Do not guard a legacy `registerLayer` method and silently omit commands.

Resolve the active session through `context.ui.router.current()` when a command
runs. Handle non-session routes, and revalidate the session after an awaited
dialog if the action is supposed to target the current session. A hidden sidebar
must not leave commands pointing at its last session.

Dialogs return promises; cancellation resolves `undefined`. Toasts use
`context.ui.toast.show`, which returns `void` in 2.4.4. Do not await it or append
promise-only error handling.

## Reactive Data and Model Following

- Read selected model state with `context.ui.model.current()` in a Solid
  computation. Handle `undefined` and unsupported provider IDs explicitly.
- Use slot props for the rendered session, not a global session-select listener.
- Keep theme token reads reactive, for example `context.theme.text.base` inside
  JSX. Verify other semantic token paths against the target theme types.
- Use `context.data` for cached native session/location data, with its documented
  synchronization methods. Do not repeatedly scan message history for model choice.

Read [solidjs-tui](../solidjs-tui/SKILL.md) for ownership, async cancellation, and
late-result protection.

## Server Communication

Use `context.client.rpc(contract)` with the shared contract. Pass location in
method request options; filter event envelopes by location. Do not import server
auth/polling modules or read a server cache file from the client filesystem.

Subscribe before initial snapshot retrieval, reconcile revisions, and resnapshot
after recovery. The client event source does not replay missed updates or
automatically reconnect. Unsubscribe and cancel requests when the owning view or
plugin is disposed. Keep browser-opening actions on the TUI machine.

## Cleanup and Packaging

Return a cleanup function from `setup` for plugin-owned resources. Use Solid
`onCleanup` for resources owned by mounted components; do not assume an async
callback retains its previous reactive owner.

Expose `./tui` beside the server part and configure the package once through
`plugins` in `opencode.json(c)`. TUI-only packages use global `cli.json`.
Use compatible OpenTUI/Solid peers and do not bundle another host runtime.
See [the package reference](../../../docs/instructions/sdk-reference.md).

## Verification

Check session switching, hidden sidebar, cancelled dialogs, unsupported models,
theme changes, remote locations, reconnects, and repeated reloads. Report static
API review separately from target-SDK compilation and live UI testing.
Never use terminal stdout/stderr as an unverified TUI logging fallback; read
[plugin-logging](../plugin-logging/SKILL.md) for diagnostics.
