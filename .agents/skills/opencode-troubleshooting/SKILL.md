---
name: opencode-troubleshooting
description: Diagnose OpenCode V2 plugin loading, TUI integration, service health, skill discovery, and config problems. Use for failures, not routine installation or changes to global service state.
---

# V2 Troubleshooting

Fetch the [official troubleshooting page](https://opencode.ai/docs/troubleshooting)
and the relevant [plugin](https://opencode.ai/docs/build/plugins) or
[skills](https://opencode.ai/docs/skills) page before diagnosing host behavior.
First distinguish a client problem, shared server problem, or location-specific
plugin problem. Do not assume an implementation has migrated because its docs have.

## Plugin Does Not Load

1. Inspect the target version, active configuration, and actual package exports.
2. Confirm default exports use V2 `Plugin.define({ id, setup })`, with the right
   server/TUI SDK entrypoint. A V1 function returning hooks is not a V2 plugin.
3. Check `plugins` in `opencode.json(c)`. Configured local paths must be directories.
   Do not point at a compiled server file or register the TUI twice.
4. Verify the server part is active for the intended location. The TUI loads its
   package's TUI part; TUI-only packages use global `cli.json`.
5. Inspect import resolution in the actual installed package. Workspace aliases,
   missing declarations, or mismatched emitted extensions can hide build defects.
6. Check available errors/logs without changing registrations or wiping caches.
   The repo's unified V2 helper can target an isolated config with `--config FILE`;
   do not run it against user config as a side effect of diagnostics.

For TUI failures, verify compatible OpenTUI/Solid peers, JSX handling, official
`@opencode/plugin/tui` imports, dot-separated slot names, and typed slot inputs.
Do not replace types with `any`, copy files blindly to `dist`, or silently disable
commands through guards around removed APIs.

## Service and Logs

Inspect service registration/health without changing configuration:

```bash
opencode service status
```

The documented API health command is:

```bash
opencode api get /api/info
```

Unlike a passive status read, `opencode api` can start the background service if
needed. Use it only when that side effect is acceptable.

Installed logs are documented at:

```text
~/.local/share/opencode/log/opencode.log
```

Filter by `role=server` or `role=cli`, then the relevant `run` and plugin ID.
See [plugin-logging](../plugin-logging/SKILL.md) for redaction and sink verification.

Use a private `opencode --standalone` instance only in an approved reproduction
environment. Restart a shared service only if unhealthy and the user approves
the interruption. Do not edit/delete its database, registration, or service files.

## Sidebar or Commands Do Not Update

- `sidebar.content` supplies `sessionID`, not V1 `session_id`.
- Keep slot props, model selection, and theme reads inside reactive computations.
- Resolve command sessions from the current route rather than the last sidebar.
- Use `context.keymap.layer`, `context.ui.dialog.select`, and
  `context.ui.toast.show` with target-version signatures.
- Check the server RPC registration and explicit method location.
- Filter RPC events by location. After subscription failure, re-establish the
  subscription and refetch state; there is no event replay or automatic client
  reconnection to assume.
- Check stale response/revision handling before adding more polling timers.

## Skill Missing or Wrong Content

V2 skill facts to verify against the official page:

- Native project source: `.opencode/skills`; this repo's `.agents/skills` remains
  a supported compatibility source.
- A source can contain a root Markdown file or a directory with `SKILL.md`.
- The path determines the exact, case-sensitive skill ID. Frontmatter `name` is
  a display label, not necessarily the ID.
- A clear `description` is needed for model advertisement. Runtime frontmatter
  is otherwise optional; recommended kebab-case naming is not enforced validation.
- `metadata.opencode/autoinvoke: false` hides model advertisement but still
  permits explicit loading, subject to permissions.
- Later sources can override the same ID. Check source precedence rather than
  claiming duplicate IDs are categorically forbidden.
- Use V2 ordered `permissions` rules with action `skill` and the skill ID resource.

Check the file actually selected and load it explicitly to verify its body.
Supporting resources are not loaded merely because discovery lists their paths.
Do not move this repo's skill directory just to match the preferred native layout.

## Config and Credential Problems

Check the [current config rules](https://opencode.ai/docs/config), intended
location, and global versus project scope. V2 terminal settings belong in global
`cli.json`; edits to legacy `tui.json` are not the native V2 workflow.
Normal config changes reload automatically; `/reload` requests a full reload.
Unwatched local dependencies may need additional handling.

The shared service owns polling and credentials. A TUI shell variable does not
update an already-running server. Before changing credentials, read
[plugin-config-patterns](../plugin-config-patterns/SKILL.md).

V2 server authentication uses `OPENCODE_PASSWORD` (the legacy password alias
remains accepted); the username is fixed as `opencode`. Do not recommend the
removed username override.

## Report

Summarize the affected version, client/server/location boundary, reproduction,
evidence, and remaining unknowns. Redact secrets and user content. Distinguish
static investigation from a reproduced live failure, and do not publish an issue
or change global settings without authorization.
