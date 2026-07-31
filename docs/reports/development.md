# Development Report

## Status

**COMPLETE.** Confirmed and remediated the current findings in `docs/reports/review.md`. Developer-side checks pass; independent testing and review are not claimed.

## Implemented Acceptance Criteria

- Workflow stale-lock recovery validates owner metadata, serializes acquisition with an exclusive guard, and checks directory identity so a replacement live lock cannot be mistaken for the inspected stale lock.
- Resume considers only the latest non-superseded attempt for the current phase visit; older loop outputs cannot bypass retry acknowledgment.
- Definition hashes omit only top-level provenance and retain all nested `path`/`source` semantics.
- Resume validates checkpoint phase sets, cursors, attempts, transitions, status, and artifact relationships before mutation.
- Persistent-agent Skill changes are staged under an operation token and committed only after reload and native Skill verification.
- Nested agents consume the hash-pinned inherited maximum Skill catalog and propagate that maximum while loading only their selected subset.
- Version-3 Subagent snapshots preserve requested/intended/effective model, thinking, Skills, and trace metadata while field-absent older snapshots remain readable.
- Workflow inspection performs bounded no-follow discovery of nested agent manifests and exposes parent/session/artifact links.
- Global workflow settings support a bounded provider credential-name allowlist; project settings cannot broaden child environment capability.
- Subagent event writes and manifest inspection use descriptor-anchored, no-follow traversal.
- Validated unlocked terminal workflow runs have configurable bounded retention; active, locked, corrupt, and unsafe evidence is preserved.

## Files Changed

- `extensions/workflow/persistence.ts`, `runner.ts`, `settings.ts`, `index.ts` — lock, hash, checkpoint, resume, trace inspection, environment settings, and retention remediation.
- `extensions/workflow/tests/persistence-selection.test.ts` — regressions for semantic hashes, corrupt checkpoints, stale/malformed locks, retention, trace symlinks, and environment filtering.
- `extensions/workflow/README.md`, `DEPLOYMENT.md`, `AUDIT.md` — provider allowlist and retention operation guidance.
- `extensions/subagents/runtime/collaboration-manager.ts`, `root-tree-broker.ts`, `execution-context.ts`, `event-log.ts`, `turn-controller.ts`, `extension.ts`, and `types.ts` — transactional Skill reconfiguration, inherited scope, durable history, and anchored filesystem access.
- `extensions/subagents/tests/config-selection.test.ts`, `state-foundation.test.ts` — inherited scope, symlink, event-log, and history round-trip regressions.
- `docs/reports/development.md` — this report.

## Key Design and Dependency Decisions

- Extended the existing broker, collaboration manager, workflow runner, and persistence abstractions; no replacement lifecycle authority was introduced.
- Kept workflow and Subagents independently deployable with no runtime imports between them.
- Used only Node built-ins for locking, hashing, descriptor-relative access, settings, and retention. No dependency or package manifest change was required; workflow remains pinned to `yaml@2.9.0`.
- Global settings alone may broaden the workflow child environment. Trusted project settings may only narrow terminal-run retention.
- Diagnostic event failures remain non-authoritative and cannot commit or roll back child capability state.

## Tests and Checks Run

Successful current-tree checks:

- `extensions/subagents/tests/run-typecheck.sh` — exit 0.
- `extensions/subagents/tests/run-tests.sh` — 274 passed, 0 failed.
- `extensions/subagents/tests/run-nested-env-regression.sh` — 20 passed, 0 failed.
- `extensions/workflow/tests/run-typecheck.sh` — exit 0.
- `extensions/workflow/tests/run-tests.sh` — 61 passed, 0 failed.
- Both documented Bun entry-point builds — exit 0; temporary bundles removed.
- `npm ls --prefix extensions/workflow --omit=dev` — exit 0; only `yaml@2.9.0`.
- `git diff --check` and `git diff --cached --check` — exit 0.
- Final searches found no host-only workflow test fixtures or cross-extension runtime imports.

Bun 1.3.14 was supplied through `npx --yes -p bun`; `PI_CODING_AGENT_MODULE_DIR` pointed to the installed NVM Pi package. The first direct typecheck attempts exited 127 because Bun is not on `PATH`; both were rerun through the documented `npx` workaround and succeeded. No repository dependency was installed.

## Existing User Changes Preserved

- The working tree was clean before this remediation; the branch was already one commit ahead of its remote.
- No reset, checkout, commit, branch, worktree, or destructive Git operation was used.
- The pre-existing ignored `extensions/workflow/node_modules` installation was not modified or removed.

## Confirmed Remediation Findings Addressed

- **CR-001–CR-004:** stale lock exclusivity, latest-attempt resume, semantic definition hashing, and fail-closed checkpoint validation.
- **CR-005–CR-008:** transactional persistent Skill reload, inherited maximum Skill scope, version-3 history metadata, and restart-safe nested trace inspection.
- **CR-009:** supported global custom-provider environment allowlisting with immutable blocked controls.
- **CR-010–CR-011:** no-follow Subagent event logging and manifest inspection.
- **CR-012:** bounded terminal-run retention with safety exclusions.

Each report item was confirmed against the current source before editing. `docs/reports/testing.md` was treated only as prior evidence; no independent verification claim is made.

## Deviations From Plan

- No dependency changes were needed.
- Retention cleanup is intentionally best-effort after the terminal checkpoint and lock release so cleanup failure cannot alter the completed run outcome.
- The external workflow configurator referenced by `AUDIT.md` was not changed because its source is outside this repository and remains a separate deployment gate.

## Remaining Risks and Independent Checks Needed

- Independent review should adversarially repeat simultaneous stale-lock recovery and manager-level cancellation at every Skill reconfiguration boundary.
- Retention does not delete Pi-owned child session artifacts outside workflow run directories.
- Provider allowlists require operator configuration and reload before use.
- The external configurator schema parity remains unverified when that sidecar is deployed.

## Blockers

None.
