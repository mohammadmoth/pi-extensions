# Development Report

## Status

**COMPLETE.** Fixed the independently confirmed VF-018 workflow trace-manifest defect and completed all developer-side checks required by `docs/plan.md`. Independent testing/review has not been rerun and is not claimed.

## Implemented Acceptance Criteria

- Every persisted workflow lifecycle boundary now atomically refreshes a versioned workflow-root `node.json` and all known phase-attempt node manifests.
- Workflow-root manifests carry stable trace/run identity, definition identity, terminal status/timestamps, parent session linkage, active phase, and bounded child-node links.
- Phase-attempt manifests retain trace context and requested/intended/effective configuration while adding lifecycle status, timestamps, session linkage, immutable result/output artifact references and hashes, errors, and supersession metadata.
- Successful phase nodes finish as `succeeded` with output linkage; failed and aborted nodes finish with matching terminal states; from-phase history is retained and marked `superseded`; durable raw/validated resume rewrites the same attempt node without another prompt.
- Trace metadata is persisted in checkpoint attempts so resumed runs can reconstruct terminal manifests without relying on live in-memory context.
- Existing workflow definitions, runner surfaces, checkpoint authority, event logging, package boundaries, and dependencies remain unchanged.

## Files Changed

- `extensions/workflow/runner.ts` — centralized workflow/phase trace-manifest projection at persistence boundaries, persisted phase trace context and parent session linkage, and removed startup-only node writes.
- `extensions/workflow/schema.ts` — added optional, backward-compatible phase trace and parent-session fields.
- `extensions/workflow/tests/runner.test.ts` — added success, failure, abort, resume, artifact-link, workflow-root, and supersession manifest assertions.
- `docs/reports/development.md` — recorded implementation and validation evidence.

## Key Design and Dependency Decisions

- Reused `writeRunArtifact`, `runDirectory`, the existing checkpoint snapshots, and the existing sequential `WorkflowRunner`; no second trace or persistence subsystem was added.
- Kept checkpoint state authoritative. Node manifests remain restart-safe projections refreshed immediately after checkpoint writes.
- Stored the already validated execution context on each attempt so future resume updates retain the exact trace root and hash-pinned Skill-scope reference.
- Derived fallback trace identity for field-absent legacy attempts, preserving backward compatibility without rewriting checkpoint versions.
- Represented from-phase history as `superseded` only in trace projections while retaining the immutable attempt status/history in checkpoints.
- Added no dependencies and did not change `package.json` or the lockfile. Workflow remains independently deployable with only `yaml@2.9.0`.

## Tests and Checks Run

All commands succeeded:

- Focused workflow runner test: `extensions/workflow/tests/run-tests.sh extensions/workflow/tests/runner.test.ts` — 18 passed, 0 failed.
- `extensions/workflow/tests/run-typecheck.sh` — exit 0.
- `extensions/workflow/tests/run-tests.sh` — 55 passed, 0 failed.
- `extensions/subagents/tests/run-typecheck.sh` — exit 0.
- `extensions/subagents/tests/run-tests.sh` — 271 passed, 0 failed.
- `extensions/subagents/tests/run-nested-env-regression.sh` — 20 passed, 0 failed.
- `bun build extensions/workflow/index.ts --target=node --packages=external --outfile=/tmp/workflow-build.js` — exit 0; bundle removed.
- `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=/tmp/subagents-build.js` — exit 0; bundle removed.
- `npm ls --prefix extensions/workflow --omit=dev` — exit 0; only `yaml@2.9.0`.
- Real Pi offline/no-session RPC loading smoke for both extension entry points — exit 0 with successful `get_commands`; temporary HOME/output removed.
- `git diff --check` — exit 0.
- Residue inspection found no generated test dependency links beyond the declared workflow package's existing `.bin/yaml`, no extension lock directories, and no temporary build bundles.

Bun 1.3.14 was supplied through `npx --yes -p bun`; `PI_CODING_AGENT_MODULE_DIR` pointed at the installed NVM Pi package. No dependency was installed into the repository.

## Existing User Changes Preserved

- The original checkout was clean. The only pre-existing modification when the user requested this retry was this phase's earlier blocked development report.
- No user source changes were present or overwritten.
- No reset, checkout, commit, branch, worktree, generated dependency installation, or destructive Git operation was performed.

## Confirmed Remediation Findings Addressed

- **VF-018:** confirmed against current source. Previously, `createWorkflowExecutionContext` and `runPhase` wrote phase nodes only during creation/startup, leaving successful nodes at `running`, omitting output references, and never creating a workflow-root node.
- The runner now refreshes root and phase manifests from durable state on every persistence boundary. Tests directly assert terminal success/failure/abort states, root existence and terminal status, result/output hash references, parent/session/child links, durable resume, and from-phase supersession.

## Deviations From Plan

- This retry implemented only the current independently confirmed remediation defect rather than reimplementing already-present plan features.
- No external workflow configurator regeneration was attempted because its source remains absent and outside this repository, as documented in the plan and audit.
- No paid/provider-backed model call was run; deterministic fake transports and offline Pi loading were used as required.
- The initial required Subagent startup attempt failed because the workflow child could not reconstruct inherited `workflow_phase_result`. After the user explicitly requested another attempt, implementation proceeded directly without retrying/fanning out Subagents.

## Remaining Risks and Independent Checks Needed

- Independent testing/review should rerun the original VF-018 reproduction and adversarially inspect terminal manifests across crash boundaries.
- A provider-backed workflow → phase → nested-agent trace was not run, consistent with the no-paid-call requirement.
- TUI visual interaction, cross-platform descriptor behavior, exhaustive fsync fault injection, PID-reuse lock behavior, and the external configurator parity gate remain independent release checks.

## Blockers

None for the in-repository implementation or developer-side verification.
