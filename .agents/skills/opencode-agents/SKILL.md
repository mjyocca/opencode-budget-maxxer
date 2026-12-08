---
name: opencode-agents
description: Configure OpenCode V2 agents, ordered permissions, and subagent access. Use when creating or editing agent definitions; not for unrelated plugin implementation tasks.
---

# V2 Agent Configuration

Fetch the [official agents guide](https://opencode.ai/docs/agents) before changing
definitions. For V1 input, also read the
[migration guide](https://opencode.ai/docs/migrate-v1#agent-files).
Do not change agent access or launch subagents merely because this skill describes
those capabilities.

## Files and Fields

Use `.opencode/agents/<id>.md` for project agents or
`~/.config/opencode/agents/<id>.md` globally. A nested path contributes to the ID.
Optional frontmatter `name` can override that ID; otherwise keep the path-derived
ID and use the same key in any JSON configuration.

Illustrative project agent:

```markdown
---
description: Reviews changes without modifying files
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

Review the supplied changes. Report findings with file and line references.
```

The Markdown body is the system prompt. In `opencode.json(c)`, define agents
under `agents` and use `system` for the prompt:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "agents": {
    "reviewer": {
      "description": "Reviews changes",
      "mode": "subagent",
      "system": "Report actionable findings without editing files.",
      "permissions": [
        { "action": "edit", "resource": "*", "effect": "deny" },
      ],
    },
  },
}
```

Choose a model only when required. Model strings use `provider/model#variant`
when a variant is selected. Do not invent model availability or carry forward
old model IDs from templates.

## Modes and Built-ins

`primary` runs as the main agent and is the default for a new custom agent;
`subagent` runs in a child session; `all` supports either role.

The documented visible built-ins are `build`, `plan`, `general`, and `explore`.
V2 has no built-in `scout`. Check actual configured agents before making
assumptions about availability or tool access.

Subagents run in fresh background sessions. The parent receives reports when
they go idle; do not describe them as blocking tool calls. The parent's
`subagent` permission controls launch access; children use their own permissions.
Repository/session instructions still determine whether delegation is authorized.

## Permissions

Use ordered rules under `permissions`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "agents": {
    "reviewer": {
      "permissions": [
        { "action": "shell", "resource": "*", "effect": "ask" },
        { "action": "shell", "resource": "git status", "effect": "allow" },
      ],
    },
  },
}
```

The last matching rule wins. Use V2 actions such as `shell`, `subagent`, `edit`,
and `skill`, not V1 `bash` or `task`. Resource interpretation depends on the
action; do not assume shell strings expand like filesystem paths.

Changing permissions is a security/access change, not just a documentation edit.
Preserve unrelated rules and ask before materially expanding access.

## Other Options and Migration

- `disabled` removes an agent at that config stage; do not use V1 `disable`.
- `hidden` controls visibility, not security.
- `steps` is a positive model-step limit.
- `default_agent` selects the fallback for sessions without a selected agent;
  it does not replace an existing session's stored choice.
- Configure generation settings on the model/provider variant. Do not retain
  V1 agent-level `temperature`, `top_p`, `prompt`, `permission`, or `tools` in
  new native V2 entries.
- V2 currently preserves agent `request` overlays without sending them to model
  requests; do not recommend that field as a working generation-settings path.

V1 agent files can remain supported migration input. Convert an individual
definition coherently rather than mixing native and legacy nested field shapes.
Do not rewrite unrelated definitions merely to normalize their spelling.

## Verification

Check the chosen ID, discovery scope, schema/field shapes, and permission ordering.
Validate against the target release and test selection/launch behavior only when
authorized. Do not guess keyboard shortcuts; consult current CLI keybind docs
when the task actually concerns navigation.
