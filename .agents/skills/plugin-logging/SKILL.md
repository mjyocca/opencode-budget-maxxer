---
name: plugin-logging
description: Add safe diagnostics to OpenCode V2 server and TUI plugins. Use when changing logging adapters, debug procedures, error visibility, or credential redaction; verify the target version's supported sink.
---

# V2 Plugin Diagnostics

Read the [official server guide](https://opencode.ai/docs/build/plugins/server)
for plugin examples and [troubleshooting](https://opencode.ai/docs/troubleshooting)
for service/log behavior. Check the target SDK before choosing a sink.

The current `src/lib/core/logger.ts` is a V1 adapter and still needs migration.
Do not mandate the old `client.app.log()` contract or hide an unavailable method
behind optional chaining and call that successful logging.

## Server Diagnostics

The V2 server guide uses `console.log`/`console.error` in server plugin examples.
This does not establish a universal SDK structured-logger API or the exact
behavior of every sink in the target release.

Before implementing a shared logger:

1. Verify the supported sink and how output reaches the target build's logs.
2. Keep the project's logger interface only if it still serves its consumers.
3. Include stable plugin/provider identifiers, operation, status, and safe context.
4. Handle debug filtering consistently with the target logging environment.
5. Confirm logger failures cannot stop quota polling or prevent cleanup.

Do not dump entire hook events, HTTP headers, credential objects, or upstream
dashboard HTML. Expected failures should also update the quota status so a user
does not need debug logs to understand stale or unavailable data.

## TUI Diagnostics

Do not write directly to stdout/stderr as an unverified fallback; it can corrupt
the terminal UI. Do not assume the TUI exposes the old server log endpoint.

For user-action feedback use the documented
`context.ui.toast.show({ message, variant })`. It returns `void` in 2.4.4.
For ongoing quota failures, prefer a bounded sidebar error/stale state rather
than a toast on every failed poll.

For developer diagnostics, verify a host-supported logging route for the target
release before implementing it. If that remains unresolved, report it as an
implementation gate rather than inventing an API or silently dropping messages.

## Inspect Installed Logs

The official troubleshooting guide identifies the installed-build log:

```text
~/.local/share/opencode/log/opencode.log
```

Read/filter existing logs without changing service state:

```bash
grep 'role=server' ~/.local/share/opencode/log/opencode.log
grep 'opencode-budget-maxxer' ~/.local/share/opencode/log/opencode.log
```

An empty result does not prove a plugin failed: verify the path, run ID, log
level, and whether the plugin's selected sink includes that identifier.

When more detail is needed, use `OPENCODE_LOG_LEVEL=DEBUG` on the process actually
being diagnosed. A separately running service does not inherit a newly opened
TUI shell's environment. Do not recommend legacy `--log-level`/`--print-logs`
flags without checking the target CLI.

## Redaction and Failure Handling

- Never include API keys, dashboard cookies, authorization headers, full prompts,
  file contents, or credential resolution output.
- Log a safe credential source/status, not a token prefix or whole config.
- Avoid unrestricted quota payload logging; account and organization details may
  be sensitive even when no bearer token is present.
- Catch expected async diagnostic failures without hiding operational failures.
- Separate normal unavailable/unconfigured states from unexpected exceptions.
- Keep repeated polling failures bounded through backoff or deduplication.

## Verification

Use synthetic secrets to test redaction. Verify both visible failure state and
the actual diagnostic sink in an approved test environment. Report source review,
static checks, and live sink verification separately.

For lifecycle and service troubleshooting, read
[opencode-troubleshooting](../opencode-troubleshooting/SKILL.md).
