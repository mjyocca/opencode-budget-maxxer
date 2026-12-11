---
name: plugin-quick-start
description: Start a V2 OpenCode plugin task with official server entrypoints, tool registration, or a TUI sidebar slot. Use for a first plugin integration, not project renaming or requirements discovery.
---

# V2 Plugin Quick Start

Before using an example, read the
[official plugin guide](https://opencode.ai/docs/build/plugins) and verify the
target SDK version. Budget Maxxer's code is being migrated from V1; these are
V2 examples, not claims about the existing implementation.

## Choose the Part

- Server lifecycle, tools, polling, or RPC: read
  [plugin-server](../plugin-server/SKILL.md).
- Sidebar, commands, dialogs, or theme: read [plugin-tui](../plugin-tui/SKILL.md).
- If requirements or architecture are unresolved, use the existing spec or
  [plugin-spec](../plugin-spec/SKILL.md). Do not restart template onboarding,
  rename the project, or remove entrypoints without a request.

## Server Entrypoint

An illustrative V2 server module:

```ts
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "example",
  async setup(ctx) {
    await ctx.storage.set("loaded", true)
  },
})
```

Register tools through `ctx.tool.transform`; register hooks on their domains.
Do not return the V1 hooks object. See the server skill for a complete tool example.

## Sidebar Entrypoint

An illustrative `tui.tsx`:

```tsx
/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"

export default Plugin.define({
  id: "example.tui",
  setup(context) {
    return context.ui.slot({
      append: "sidebar.content",
      render: ({ sessionID }) => (
        <text fg={context.theme.text.base}>Session: {sessionID}</text>
      ),
    })
  },
})
```

Use the inferred context and slot types. The sidebar supplies `sessionID`, not
`session_id`. Keep changing props inside reactive reads.

## Package and Load

The official source-export layout is:

```json
{
  "name": "opencode-example",
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./tui": "./src/tui.tsx"
  }
}
```

This export fragment is not a full manifest. Include the exported sources,
compatible `@opencode/plugin` dependency, and OpenTUI/Solid peers described in the
[TUI publishing guide](https://opencode.ai/docs/build/plugins/cli#publish-and-load).
Use relative imports that resolve in the installed package.

Configure the directory once in `opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-example"]
}
```

Both parts load from that entry. A TUI-only package instead belongs in global
`cli.json`; Budget Maxxer is not TUI-only. This repo's `pnpm dev:install` and
`pnpm plugin:install` both register the current checkout through one V2 helper.
Run them against user config only when requested, or pass `--config FILE` pointing
inside an isolated test directory. They do not download dependencies or edit
terminal config files.

## Completion

Check the package's actual scripts, type-check the implementation, and test the
installed package in an approved environment. Exercise cleanup on reload/disable.
Report which examples were source-reviewed, compiled, or live-tested.

For client and RPC choices, read
[the SDK reference](../../../docs/instructions/sdk-reference.md).
