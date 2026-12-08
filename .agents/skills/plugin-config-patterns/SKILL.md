---
name: plugin-config-patterns
description: Resolve OpenCode V2 plugin options and server-side credentials without duplicating host config discovery. Use for configuration, connection/account changes, JSONC edits, and legacy credential migration.
---

# V2 Plugin Configuration and Credentials

Before changing config behavior, fetch the official
[configuration](https://opencode.ai/docs/config),
[plugin options](https://opencode.ai/docs/build/plugins/server#options), and
[integration](https://opencode.ai/docs/build/plugins/server#integrations)
references. Verify the target SDK contract instead of copying V1 fields.

## Plugin Options

Use the configured plugin entry's `options`, read through `ctx.options`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [{
    "package": "/absolute/path/to/plugin",
    "options": { "compact": true },
  }],
}
```

Budget Maxxer implements `copilotTokenEnv` as a non-secret selector for one of
`GITHUB_TOKEN`, `COPILOT_TOKEN`, or `COPILOT_GITHUB_TOKEN`. Never put the token
value in plugin options. Validate supported options with explicit defaults. Do
not put arbitrary plugin settings in the host's `experimental` namespace or
invent a general config mutation hook.

## Configuration Files

- Server/project config uses `opencode.json(c)` and native V2 fields such as
  `plugins`, `providers`, and `permissions`.
- Global user config is under `~/.config/opencode` by default, respecting documented
  XDG/override behavior. Do not substitute macOS Application Support as the user
  default; system/managed config has a different role.
- Terminal-only config is global `cli.json`. It is not layered project `tui.json`.
- Let OpenCode resolve effective config and connections when an API exists.
  Reading the first file found does not reproduce merged configuration or policy.
- In a shared server, use explicit location data rather than `process.cwd()` as
  a proxy for every session's directory.

For the full discovery/precedence rules, read the current official config page.
Native V2 examples use `providers.<id>.settings.apiKey`, not the V1
`provider.<id>.options.apiKey` path. Prefer env references to inline secrets.

## Credentials Stay on the Server

For OpenCode-managed credentials, use the integration connection API where
supported. The server guide illustrates:

```ts
const connection = await ctx.integration.connection.active("github")
const credential = connection
  ? await ctx.integration.connection.resolve(connection)
  : undefined
```

This fragment is an upstream API example, not proof that `"github"` resolves
the token required by Budget Maxxer's Copilot quota endpoint. Discover and verify
the actual integration ID and credential shape. Do not log `credential`.

Preserve documented explicit environment overrides. Environment values must reach
the server process; starting a new TUI shell does not update an already-running
shared service. Changing service environment is an explicit user configuration
action, not a side effect of testing or setup diagnostics.

For Go/Zen, retain the current `OPENCODE_GO_AUTH_COOKIE` and
`OPENCODE_GO_WORKSPACE_ID` flow during the initial port. A dashboard cookie is
not the API key used for model inference. Do not write it into native provider
credentials. New persistent cookie storage is separate scope.

Re-resolve credentials when the relevant connection/configuration changes, and
invalidate account-specific quota state. Never reuse the previous account's
snapshot as if it belongs to a newly selected connection.

## JSONC and Safe Edits

Before changing a file:

1. Identify the intended user/project scope and the documented path.
2. Parse using a real JSONC/comment-preserving parser when comments must survive.
   Do not strip comments with regular expressions: URLs and quoted content break.
3. Preserve unrelated fields, plugin entries, options, and comments.
4. Fail on invalid existing content instead of overwriting it as an empty config.
5. Make the smallest necessary change and inspect the resulting diff.

Use env references such as `{env:VARIABLE}` where the host supports them.
Do not expand arbitrary repo-supplied env names into secrets for unrelated remote
requests; limit custom resolution to the intended credential sources.

## Storage and Legacy Reads

Use plugin storage for ordinary durable JSON preferences, not as an assumed
encrypted vault. Verify scope, key naming, and read-modify-write concurrency.

Direct filesystem discovery of host `auth.json` is legacy migration input, not
the normal V2 credential API. If a narrow fallback is necessary, document why,
validate its format/path, and do not mutate the host's authentication store.
Never read server auth/cache files from the TUI machine to support a remote server.

## Verification

Test missing/invalid options, explicit env precedence, connection switching,
location boundaries, invalid JSONC, comment preservation, and secret redaction.
Keep fixtures synthetic and isolate test directories. Do not alter global config
or service environment without approval.
