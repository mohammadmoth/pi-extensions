# Development Report

## Status

**COMPLETE.** Fixed nested Subagent startup from structured workflow phases. Developer-side checks completed successfully; independent testing/review is not claimed.

## Implemented Acceptance Criteria

- `workflow_phase_result` remains available to the direct structured workflow phase that owns it.
- The phase-scoped terminal result tool is no longer inherited by nested Subagents.
- Nested startup no longer tries to reconstruct the workflow extension provider solely for `workflow_phase_result`.
- Defensive child activation ignores the scoped result tool if an older or external parent includes it in `PI_SUBAGENT_ACTIVE_TOOLS`.
- Other active built-in and loadable extension tools retain the existing fail-closed inheritance behavior.

## Files Changed

- `extensions/subagents/runtime/tool-list.ts` — classified `workflow_phase_result` as non-inheritable and applied the rule consistently to child tool snapshots, provider preflight, and child activation.
- `extensions/subagents/tests/fork-context.test.ts` — added helper-level, manager-level launch-environment, spawn-preflight, and defensive child-activation regressions.
- `docs/reports/development.md` — recorded this implementation and validation.

## Key Design and Dependency Decisions

- Fixed the issue in this project’s Subagent inheritance boundary; Pi Core was not modified.
- Kept the workflow and Subagent extensions independently deployable. No runtime import was added between them.
- Used the existing exact tool-name contract because `workflow_phase_result` is intentionally a phase-local terminal tool, not a capability nested workers should receive.
- Added no dependencies and changed no package manifest or lockfile.

## Tests and Checks Run

All commands succeeded:

- `extensions/subagents/tests/run-tests.sh extensions/subagents/tests/fork-context.test.ts` — 11 passed, 0 failed.
- `extensions/subagents/tests/run-typecheck.sh` — exit 0.
- `extensions/subagents/tests/run-tests.sh` — 273 passed, 0 failed.
- `extensions/subagents/tests/run-nested-env-regression.sh` — 20 passed, 0 failed.
- `extensions/workflow/tests/run-typecheck.sh` — exit 0.
- `extensions/workflow/tests/run-tests.sh` — 55 passed, 0 failed.
- `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=/tmp/subagents-build.js` — exit 0; temporary bundle removed.
- `bun build extensions/workflow/index.ts --target=node --packages=external --outfile=/tmp/workflow-build.js` — exit 0; temporary bundle removed.
- `npm ls --prefix extensions/workflow --omit=dev` — exit 0; only `yaml@2.9.0`.
- `git diff --check` and `git diff --cached --check` — exit 0.
- Live structured-phase startup successfully spawned and collected a read-only Subagent with the scoped terminal tool omitted from its child capabilities.

Bun 1.3.14 was supplied through `npx --yes -p bun`; `PI_CODING_AGENT_MODULE_DIR` pointed at the installed NVM Pi package. No dependency was installed into the repository.

## Existing User Changes Preserved

- The pre-existing staged Subagent source/test changes and unstaged development report were retained and integrated; the regression test was strengthened without resetting the index.
- The existing HEAD workflow trace-manifest remediation and all workflow source were left unchanged.
- No reset, checkout, commit, branch, worktree, or destructive Git operation was performed.

## Confirmed Remediation Findings Addressed

- Confirmed root cause: structured phases include `workflow_phase_result` in their active tools; Subagent inheritance treated every non-collaboration tool as inheritable, so nested children were required to reconstruct a tool that the workflow extension intentionally registers only in the direct phase process.
- The regressions prove the scoped tool is absent from nested tool snapshots, provider-source preflight, and the actual spawned child tool environment, and that stale inherited environment input no longer causes `Cannot reconstruct inherited active tools in child: workflow_phase_result`.
- The `docs/reports/testing.md` VF-018 trace-manifest finding was candidate evidence from revision `8fc87d2`; current HEAD already contains its remediation. Current workflow tests confirmed terminal root/phase manifests and passed, so no duplicate workflow change was made.

## Deviations From Plan

- None. The change stays within the planned package-local integration and nested capability boundary.
- No provider-backed product integration test was added or used as acceptance evidence; deterministic focused tests remain authoritative.

## Remaining Risks and Independent Checks Needed

- Any Pi process that loaded the extension before this source change requires `/reload` before retrying a workflow.
- Independent testing should repeat a controlled structured workflow → nested Subagent run and confirm the direct phase still finishes with `workflow_phase_result`.

## Blockers

None.
