# Development Report

## Status

**COMPLETE.** Implemented and developer-validated the three current remediation findings (VF-016, VF-017, and VF-018). This status means implementation and developer-side checks completed; independent testing/review has not been rerun and is not claimed.

## Implemented Acceptance Criteria

- Execution-context Skill scopes are opened from a no-follow, descriptor-anchored trace-root walk. Intermediate symlinks and ancestor replacement cannot redirect the validated read outside the trace root; the opened file is owner-checked, bounded, hashed, and parsed from the same descriptor-backed bytes.
- Both independently deployable extensions now fail closed unless every loaded Skill command has a non-empty absolute path pointing to the exact canonical, regular, non-symlink selected file. Missing/relative/symlinked/mismatched paths, duplicate names, ambiguous expected names, and extra loaded Skills are rejected.
- Workflow phase attempts now durably retain field-absent-compatible requested, intended, and verified effective model/thinking/Skill/tool configuration, selection reasons/version/fingerprint, and verification time.
- Phase trace manifests include the same requested/intended/effective configuration and verified Skill-selection metadata before prompting and after startup verification.
- Retry metadata records whether selection reused an unchanged catalog fingerprint or changed after catalog drift; existing attempt records remain immutable.
- `/workflow inspect` renders requested/effective model and thinking plus selected Skill mode/fingerprint, while labeling older field-absent attempts as legacy/unrecorded.

## Files Changed

- `extensions/subagents/runtime/execution-context.ts` — descriptor-anchored, no-follow Skill-scope validation.
- `extensions/subagents/skill-selector.ts` — exact loaded-Skill path and identity verification.
- `extensions/subagents/tests/config-selection.test.ts` — intermediate-symlink and malformed/exact loaded-Skill regressions.
- `extensions/workflow/skill-selector.ts` — standalone equivalent exact loaded-Skill verification.
- `extensions/workflow/schema.ts` — optional durable phase configuration/selection record types.
- `extensions/workflow/runner.ts` — persist requested/intended/effective configuration, trace metadata, and retry selection provenance.
- `extensions/workflow/index.ts` — expose persisted configuration in workflow inspection output.
- `extensions/workflow/tests/persistence-selection.test.ts` — loaded-Skill verification regressions.
- `extensions/workflow/tests/runner.test.ts` — checkpoint/node metadata and unchanged/changed retry fingerprint coverage.
- `docs/reports/development.md` — this report.

## Key Design and Dependency Decisions

- Reused the descriptor-relative `/proc/self/fd` or `/dev/fd` pattern already established by workflow persistence instead of adding a filesystem dependency.
- Kept workflow and subagent verification implementations package-local so each extension remains independently deployable; no cross-extension runtime import was introduced.
- Compared both canonical paths and filesystem device/inode identity after regular-file/no-symlink checks. Missing path metadata is treated as a Pi compatibility failure rather than accepted by name alone.
- Added only optional checkpoint fields, preserving reads of existing field-absent checkpoints.
- Added no dependencies and changed no package or lockfile. Workflow remains pinned solely to `yaml@2.9.0`.

## Tests and Checks Run

Successful commands:

- Focused subagent remediation test: 7 passed, 0 failed.
- Focused workflow remediation tests: 24 passed, 0 failed.
- `extensions/subagents/tests/run-typecheck.sh` — exit 0.
- `extensions/workflow/tests/run-typecheck.sh` — exit 0 (including final rerun).
- `extensions/subagents/tests/run-tests.sh` — 271 passed, 0 failed.
- `extensions/workflow/tests/run-tests.sh` — final run: 55 passed, 0 failed.
- `extensions/subagents/tests/run-nested-env-regression.sh` — 20 passed, 0 failed.
- `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=<temporary>` — exit 0; temporary bundle removed.
- `bun build extensions/workflow/index.ts --target=node --packages=external --outfile=<temporary>` — exit 0; temporary bundle removed.
- `npm ls --prefix extensions/workflow --omit=dev` — exit 0; only `yaml@2.9.0`.
- `git diff --check` — exit 0.
- Residue scan found no test dependency symlinks, run lock directories, or temporary build bundles.

One initial workflow typecheck invocation was mistakenly started concurrently with the workflow test script and exited 1 because both scripts attempted to create the same temporary dependency link (`ln: Already exists`). The scripts cleaned the link, and the typecheck was rerun sequentially with exit 0. This was test-harness contention, not a source/typecheck failure.

## Existing User Changes Preserved

- The checkout was clean before editing: no staged or unstaged changes were present.
- No reset, checkout, commit, branch, worktree, generated dependency installation, or destructive Git operation was performed.
- Changes remain limited to the planned subagent/workflow source, tests, and this report.

## Confirmed Remediation Findings Addressed

- **VF-016:** confirmed in the prior parser and fixed with component-wise no-follow descriptor traversal plus a regression proving an intermediate symlink cannot escape the trace root.
- **VF-017:** confirmed in both duplicated selectors and fixed fail-closed. Both suites now cover missing, relative, symlinked, mismatched, duplicate, extra, and exact loaded paths.
- **VF-018:** confirmed in `PhaseAttempt`/`runPhase` and fixed in checkpoint attempts, phase node manifests, retry provenance, and inspection rendering. Tests verify successful persistence, immutable retry reuse, and catalog-change reselection metadata.

## Deviations From Plan

- This remediation phase targeted the three independently confirmed defects rather than reimplementing already-present plan features.
- No external configurator regeneration was attempted because its source is absent and outside this repository, as already documented in the plan and audit.
- No paid/provider-backed model call was run; all behavior checks use deterministic fake transports or local build/test paths as required.

## Remaining Risks and Independent Checks Needed

- Independent testing/review should rerun the VF-016/VF-017/VF-018 adversarial reproductions and complete the broader release review; this development phase does not claim that result.
- A real Pi no-prompt Skill metadata smoke can independently reconfirm the deployed Pi still supplies canonical `sourceInfo.path` metadata.
- Descriptor-relative validation depends on `/proc/self/fd` or `/dev/fd` availability and intentionally fails closed elsewhere.
- External workflow configurator schema parity remains a separate deployment gate if that sidecar is deployed.
- Provider-backed workflow → nested-agent execution remains intentionally untested to avoid paid model calls.

## Blockers

None for the in-repository implementation or developer-side verification.
