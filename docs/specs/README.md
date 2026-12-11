# Plugin Specs

Use a spec for significant behavior, architecture, or API changes. Small copy
fixes do not need a new spec; dependency changes that break APIs may.

## Workflow

```text
draft → user review → approved scope → implementation → reconciliation
```

Reuse an existing spec and decisions instead of asking the user to repeat them.
Keep current behavior, target behavior, assumptions, and verification evidence
separate. A draft is not proof of approval, and completed documentation is not
proof that a runtime migration works.

Load [plugin-spec](../../.agents/skills/plugin-spec/SKILL.md) when a significant
feature needs a specification. The
[template](../../.agents/skills/plugin-spec/spec-template.md) provides the default
structure; omit sections that do not help the task.

## Shared Specs

Use `docs/specs/000N-feature-name.md` for a new repository-shared specification,
checking existing numbering first. Shared specs may be committed with the user's
normal review workflow; creating one is not authorization to commit or publish.

Do not put task progress or one-session machine state in persistent `AGENTS.md`
instructions merely because an agent will read the spec.

## Local-Only Specs

When explicitly requested, use a clearly named file such as
`docs/specs/feature.local.md` and an exact repository-local exclusion in
`.git/info/exclude`. Preserve existing exclude rules and verify with:

```bash
git check-ignore -v docs/specs/feature.local.md
```

The filename above is a placeholder for the requested spec. A local spec is not
present in a normal clone or published package, and is not necessarily copied
into another worktree. `git stash --include-untracked` normally omits ignored
files. Arrange an explicit handoff/backup if needed; do not force-add it or include
it in broad stash/delete operations without a request.

Do not link a private local spec as a required resource from shared instructions.
When continuing in another session on the same checkout, name its exact path in
the handoff prompt.

## Completion

Record implementation deviations, remaining questions, and the checks actually
performed. Mark a spec implemented only when its acceptance criteria are met.
Distinguish source-reviewed examples, compiled snippets, test results, and live
integration validation.
