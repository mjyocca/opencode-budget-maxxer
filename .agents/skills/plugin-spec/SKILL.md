---
name: plugin-spec
description: Create or reconcile a plugin feature specification covering behavior, architecture, ordered work, and acceptance checks. Use for significant changes or when the user requests a spec; reuse supplied decisions and respect local-only storage requests.
---

# Plugin Specification Workflow

## Establish Scope

Read the relevant code, existing specification, and project instructions before
drafting. Reuse decisions already supplied; ask only about consequential gaps.
Do not restart generic project onboarding or turn a focused migration into a
new product/credential-storage feature.

Choose the requested mode:

- Draft/review: describe the problem, use cases, proposal, alternatives, and
  unresolved decisions; do not implement.
- Implement: follow approved/requested scope, track progress, and reconcile
  deviations.
- Audit: report gaps and proposed corrections without changing files unless asked.

Discuss approval explicitly; do not mark a draft approved merely because its
author thinks it looks good. A request to implement a bounded part does not
automatically approve unrelated phases.

## Choose the Artifact

Paths in prose below are repository-root-relative unless linked:

- Shared spec: `docs/specs/000N-feature-name.md`; check existing numbering.
- Explicitly requested local-only spec: a descriptive
  `docs/specs/feature.local.md`, excluded by an exact `.git/info/exclude` rule.
- Honor any host mode restrictions on where plans may be written. If those
  restrictions conflict with the requested location, explain before writing.
- Keep task-specific progress in the spec, not in reusable skills or `AGENTS.md`.
- Do not create a new plan file when the user only requested discussion.

Read the [spec workflow](../../../docs/specs/README.md) for storage and handoff
details. The [template](spec-template.md) is relative to this skill directory.
Verify ignored status explicitly for a local-only file and preserve other rules.
Ignored specs are not automatically backed up by commits, clones, or ordinary
untracked-file stashes.

## Draft the Contract

Use the supplied problem and decisions to cover:

1. **Problem and use cases:** who is affected and what observable behavior matters.
2. **Baseline versus target:** record what exists and what remains proposed.
3. **Versioned sources:** official V2 pages plus target package types for API work.
4. **Design and boundaries:** server/TUI/RPC ownership, data flow, credentials,
   locations/accounts/sessions, and lifecycle cleanup where relevant.
5. **Alternatives and non-goals:** preserve decisions and prevent scope expansion.
6. **Ordered work:** specific tasks with dependencies and testable phase exits.
7. **Acceptance and evidence:** invalid input, failures, recovery, isolation, and
   installed-package checks as appropriate.
8. **Open questions:** mark unknowns rather than guessing an API or approval.

For V2 API examples, read the
[official plugin guide](https://opencode.ai/docs/build/plugins). Avoid duplicating
a large API manual inside a spec.

## Include Guidance Migration

When APIs or architecture change, inventory `AGENTS.md`, applicable skills, human
docs, examples, scripts, and templates. Correct misleading implementation guidance
before agents rely on it, update each owner alongside its code changes, and
reconcile documentation at the end.

Explicitly separate maintained repository guidance from ignored local artifacts
and historical material. Do not automatically rewrite global skills, generated
local dependency manifests, preserved stashes, or unrelated user documents.

## Implement and Reconcile

Once requested/approved:

- Work in reviewable increments and keep checkboxes tied to actual completion.
- Record material deviations and ask about changes that expand scope.
- Run checks in an isolated environment appropriate to their side effects.
- Distinguish source inspection, static checks, compilation, tests, and live proof.
- Mark implemented only when acceptance checks pass; document any remaining gaps.
- Do not commit, publish, install globally, or change service settings merely
  because the implementation plan includes such a future step.

For implementation details, load only the relevant
[server](../plugin-server/SKILL.md) or [TUI](../plugin-tui/SKILL.md) skill.
