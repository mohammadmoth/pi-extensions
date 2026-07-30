# Independent Testing Report

## Overall Status

**FAIL.** The current remediation fixes the previously reported VF-016, VF-017, and VF-018 cases: descriptor-anchored Skill-scope reads reject intermediate symlinks, both extensions require exact canonical loaded-Skill path identity, and workflow attempts persist requested/intended/effective configuration and selection metadata. All authoritative focused suites, typechecks, builds, dependency checks, and real Pi loading smokes pass.

One additional acceptance defect was independently reproduced:

- **VF-018:** a successfully completed workflow leaves its durable phase `node.json` at `status: "running"`, omits terminal output/artifact linkage from that node, and creates no workflow root node manifest. The checkpoint is correct, but the required restart-safe trace tree is stale and incomplete.

## Tested Revision and Diff Scope

- Repository root: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`
- Branch/revision: `feature-1` at `8fc87d2f882f2404c10dfa588364d2bb6c32a138`
- Scope before this report update: 10 unstaged modified files, 350 insertions, 50 deletions; no staged or untracked files.
- Changed implementation scope: subagent execution-context validation and loaded-Skill verification; workflow loaded-Skill verification, phase configuration persistence/inspection, and corresponding tests; development report.
- Basis read: `APPEND_SYSTEM.md`, `docs/plan.md`, `docs/reports/development.md`, the prior testing report, affected extension documentation, workflow package/lock/TypeScript configuration, checked-in test scripts, Git status, staged/unstaged diffs, and relevant changed implementation/tests.
- No `.github` CI directory or root package manifest exists. Authoritative commands came from `docs/plan.md`, checked-in test scripts, `extensions/workflow/README.md`, and `extensions/workflow/package.json`.
- Runtime: Node 22.23.1, npm 10.9.8, Pi CLI 0.83.0, cached disposable Bun 1.3.14.
- Verification did not modify source, tests, manifests, lockfiles, snapshots, dependencies, commits, branches, or worktrees. Temporary scripts, state roots, HOME directories, and build outputs were removed.

## Requirement-to-Check Matrix

| Acceptance requirement | Evidence | Result |
|---|---|---|
| Existing calls/YAML remain compatible | VF-009, VF-012 | PASS |
| Exact/inherited model and thinking; startup verification | VF-006 through VF-012 | PASS for covered paths |
| Automatic/explicit minimal Skill selection and exact native loading | VF-006, VF-007, VF-012, VF-016, VF-019 | PASS |
| Nested trust/path/capability envelope and no symlink escape | VF-006, VF-009, VF-010, VF-019 | PASS |
| Persistent-agent follow-up reload, lifecycle, races, cancellation, cleanup | VF-009, VF-010 | PASS |
| Strict workflow defaults/phase precedence and shipped YAML | VF-007, VF-012 | PASS |
| Private descriptor-anchored persistence, locks, artifact hashes, resume boundaries | VF-007, VF-012 | PASS for covered paths |
| Durable requested/intended/effective phase configuration and retry provenance | VF-007, VF-012, VF-017 | PASS |
| Resume/from-phase immutable history and no duplicate completed prompt | VF-007, VF-012 | PASS |
| Restart-safe trace manifests with terminal status and navigable links | VF-018 | **FAIL** |
| Real extension loading and Pi Skill metadata compatibility | VF-015, VF-016 | PASS |
| Build/dependency/deployment boundary and portable fixtures | VF-003, VF-004, VF-013 | PASS |
| Cleanup/no generated residue | VF-020 | PASS |

## Commands and Results

All commands ran from the repository root unless noted.

- **VF-001 — PASS (repository basis and diff scope).** `pwd; env | grep '^PI_'; git rev-parse --show-toplevel; git status --short --branch; git status --porcelain=v2; git diff --cached; git diff --stat; git diff --name-status; git ls-files --others --exclude-standard; git rev-parse HEAD` exited 0. Root/revision matched the values above, staged and untracked sets were empty, and the unstaged scope was the 10 files listed in the development report.
- **VF-002 — PASS (instructions, plan, and authoritative-command inspection).** Read `APPEND_SYSTEM.md`, `docs/plan.md`, `docs/reports/development.md`, both affected READMEs, workflow manifest/lock/config, and all five test scripts. A `.github` lookup reported that the directory is absent; no CI commands were available. One broad repository search initially used an invalid regular expression and was replaced by successful literal searches; this was an inspection-query error, not product execution.
- **VF-003 — PASS (format/boundary/fixture audit).** `git diff --check; git diff --cached --check; <literal cross-extension import searches>; git grep -nE 'EXAMPLE\.(yml|yaml|md)|/home/h4ni0' -- extensions/subagents/tests extensions/workflow/tests` exited 0 with clean diffs, no workflow↔subagents runtime import, and no stale host-only fixture references.
- **VF-004 — PASS (toolchain and dependency baseline).** `node --version; npm --version; pi --version; npm ls --prefix extensions/workflow --omit=dev` exited 0. Output: Node 22.23.1, npm 10.9.8, Pi 0.83.0, and only `yaml@2.9.0`.
- **VF-005 — PASS (pre-test residue baseline).** `find extensions/subagents extensions/workflow/node_modules -maxdepth 3 -type l; find ~/.pi/agent/workflows/runs -type d -name lock; find extensions -type d -name lock` exited 0. Only the lock-installed workflow `.bin/yaml` link and this active verification workflow's pre-existing ownership lock were present.
- **VF-006 — PASS (focused subagent remediation).** With the installed Pi module directory and cached Bun on `PATH`, `extensions/subagents/tests/run-tests.sh extensions/subagents/tests/config-selection.test.ts` exited 0: **7 passed, 0 failed**.
- **VF-007 — PASS (focused workflow remediation).** `extensions/workflow/tests/run-tests.sh extensions/workflow/tests/persistence-selection.test.ts extensions/workflow/tests/runner.test.ts` exited 0: **25 passed, 0 failed**.
- **VF-008 — PASS (subagents typecheck).** `extensions/subagents/tests/run-typecheck.sh` exited 0 with no diagnostics.
- **VF-009 — PASS (subagents full suite).** `extensions/subagents/tests/run-tests.sh` exited 0: **271 passed, 0 failed**, 24 files.
- **VF-010 — PASS (nested environment regression).** `extensions/subagents/tests/run-nested-env-regression.sh` exited 0: **20 passed, 0 failed**.
- **VF-011 — PASS (workflow typecheck).** `extensions/workflow/tests/run-typecheck.sh` exited 0 with no diagnostics.
- **VF-012 — PASS (workflow full suite).** `extensions/workflow/tests/run-tests.sh` exited 0: **55 passed, 0 failed**, 5 files. This includes schema/docs parsing, failure/cancellation paths, concurrency rejection, shutdown, resume/retry/from-phase, artifact integrity, locks, RPC cleanup, and the remediation tests.
- **VF-013 — PASS (documented entry-point builds).** `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=<temporary>` and the equivalent workflow build both exited 0. Outputs were 501,392 and 150,140 bytes and were removed by a trap.
- **VF-014 — RETESTED (loading-smoke harness setup).** The first disposable-HOME loading wrapper exited 1 before invoking Pi because one Bash `local` declaration expanded an unset variable. The corrected wrapper separated declarations and is the VF-015 command. This was a verification-script error, not product evidence.
- **VF-015 — PASS (real Pi extension loading).** `printf <get_commands> | env -u PI_EXECUTION_CONTEXT ... HOME=<temporary> PI_OFFLINE=1 timeout 30 pi --mode rpc --no-session --no-skills --no-extensions -e <entry>` exited 0 for both entry points. Workflow registered its workflow surface; subagents registered the agents surface. Temporary HOME/output directories were removed.
- **VF-016 — PASS (real Pi Skill metadata).** Real Pi RPC loaded a temporary `SKILL.md` via `--no-skills --skill <absolute path>` and served `get_commands`; exit 0. The command was `skill:verification-demo` with `sourceInfo.path` exactly equal to the canonical selected file.
- **VF-017 — PASS (configuration persistence remediation).** The focused fake-transport run from VF-007 completed successfully and its checkpoint/node assertions proved requested, intended, effective, selection fingerprint/reasons, and `verifiedAt` persistence. An independent disposable runner reproduction likewise reported a succeeded checkpoint. Its first invocation exited 1 because a temporary importer lacked package resolution; rerunning with the installed global module root in `NODE_PATH` exited 0.
- **VF-018 — FAIL (terminal trace-manifest consistency).** The corrected independent fake-transport reproduction described below exited 0 and printed `{"workflowStatus":"succeeded","attemptStatus":"succeeded","phaseNodeStatus":"running","workflowNodeExists":false,"outputReferenceInNode":false}`.
- **VF-019 — PASS (independent adversarial remediation reproduction).** `NODE_PATH=<installed-global-modules> bun <temporary-check.ts>` exited 0. It independently rejected an intermediate Skill-scope symlink, rejected six missing/relative/symlinked/mismatched/duplicate/extra loaded-Skill metadata cases in each extension, and accepted exact canonical metadata in each extension.
- **VF-020 — PASS (final scope and cleanup audit).** `git status --short --branch; git diff --stat; git diff --check; find <dependency-link roots>; find /tmp <verification patterns>; find ~/.pi/agent/workflows/runs -type d -name lock` exited 0. No temporary verification directories, bundles, test dependency links, or repository locks remained. The only workflow lock was the same active parent-phase lock present before testing.

## Runtime and Packaging Verification

- Both extension entry points bundled successfully with external packages.
- Real Pi 0.83.0 loaded both extensions without a provider prompt or paid call.
- Real Pi supplied the exact absolute `sourceInfo.path` now required by both loaded-Skill verifiers.
- Workflow resolves its sole production dependency, `yaml@2.9.0`; package and lock pins agree.
- No runtime import crosses the independently deployable workflow/subagents package boundary.
- `npm pack` is not an authoritative deployment path for this private directory extension; deployment is documented as directory plus lockfile. A clean `npm ci` copy was not performed because this read-only verification phase forbids installing dependencies. Existing lock-installed resolution and both external-package builds passed.
- TUI visual interaction and a provider-backed workflow→nested-agent run were not used. Headless command/tool contracts, fake transports, lifecycle suites, and real no-prompt entry-point loading covered executable local surfaces.

## Verified Defects

### VF-018 — Workflow trace manifests remain stale and incomplete after terminal completion

- **Result:** FAIL
- **Severity:** MEDIUM
- **Category:** tracing / durable state consistency / restart inspection
- **Affected file/component:** `extensions/workflow/execution-context.ts`; `extensions/workflow/runner.ts` phase `node.json` lifecycle
- **Exact command/reproduction:** Create a temporary-state `WorkflowRunner` with the same deterministic fake RPC transport shape used by `extensions/workflow/tests/runner.test.ts`; run one phase with `thinking: off` and `skills: []`; after `runner.run()` returns, read `<stateRoot>/<runId>/phases/run/attempt-1/node.json` and test `<stateRoot>/<runId>/node.json`. Execute with `NODE_PATH=/home/mohmm/.nvm/versions/node/v22.23.1/lib/node_modules PATH=<cached-bun>:$PATH bun /tmp/workflow-node-repro.<id>/repro.ts`.
- **Expected result:** A succeeded workflow has a workflow root manifest and a terminal phase manifest whose status is `succeeded` and whose session/result/output artifact links match the immutable succeeded attempt/checkpoint.
- **Actual result:** Workflow and attempt statuses are `succeeded`, but phase `node.json` remains `running`, contains no output reference, and the workflow root `node.json` does not exist.
- **Evidence:** Reproduction output: `{"workflowStatus":"succeeded","attemptStatus":"succeeded","phaseNodeStatus":"running","workflowNodeExists":false,"outputReferenceInNode":false}`. Source search finds phase-node writes only during context creation, startup, and post-start verification; there is no terminal rewrite or workflow-root node creation.
- **Likely ownership:** implementation
- **Required fix:** Create/update a workflow root node at run lifecycle boundaries. Atomically rewrite each phase-attempt node after raw completion, validation, failure, interruption, abort, retry supersession, and terminal completion, preserving requested/intended/effective configuration while adding terminal status, timestamps, session, result/output artifact references, and parent/child links. Keep checkpoint authority and bounded inspection behavior unchanged.
- **Exact re-verification:** Rerun the VF-018 reproduction and require `workflowNodeExists:true`, `phaseNodeStatus:"succeeded"`, and terminal result/output links matching checkpoint hashes. Add succeeded, failed-before-prompt, failed-after-prompt, aborted, interrupted, raw-complete-resume, validated-resume, and from-phase supersession node-manifest tests; then rerun both workflow focused scripts, real loading smoke, builds, and cleanup audit.

## Environment Blockers

No unresolved environment blocker prevented in-repository verification. Bun, Pi, descriptor-relative `/proc/self/fd`, and the pinned workflow dependency were available.

The external workflow configurator referenced by `extensions/workflow/AUDIT.md` is absent from this repository. Its schema parity remains a separate deployment gate if that sidecar is deployed; it does not explain or block VF-018.

## Untested or Partially Tested Risks

- A provider-backed workflow→phase→agent→nested-agent execution was not performed; the plan explicitly avoids paid-model dependencies. Fake transports and real no-prompt Pi loading cover local integration surfaces.
- Cross-platform `/dev/fd` behavior was not testable on this Linux host; `/proc/self/fd` behavior passed.
- The subagent descriptor-anchored reader passed intermediate-symlink tests. A deterministic injected ancestor-replacement seam is not present in that module, so replacement-race assurance additionally relies on source inspection of descriptor-relative traversal.
- PID reuse, every stale-lock age branch, retention limits, and every fsync fault boundary are not exhaustively covered by the current workflow suite.
- TUI visual width/focus behavior was not manually exercised.
- Clean-copy dependency installation and the external configurator parity gate remain unperformed under the read-only/environment constraints described above.

## Required Re-verification

1. Fix VF-018 by creating the workflow root trace node and making phase node manifests terminally consistent with immutable checkpoints/artifact references.
2. Add terminal manifest tests for success, all failure/cancellation states, crash-boundary resume, retry, and from-phase supersession.
3. Rerun all five checked-in focused scripts, both documented builds, `npm ls`, diff checks, real Pi extension loading, real Skill metadata, adversarial scope/loaded-Skill checks, and cleanup audit.
4. Complete the external configurator parity gate separately if that sidecar is part of deployment.
