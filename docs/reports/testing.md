# Independent Testing Report

## Overall Status

**FAIL.** The authoritative typechecks, focused/full suites, nested-environment regression, builds, dependency resolution, real Pi source-entry loading, and a live nested delegate all passed. Independent adversarial checks nevertheless verified three acceptance-blocking defects:

1. Workflow checkpoint validation accepts illegal runtime enums and hash-valid artifacts whose payload belongs to another phase/attempt.
2. A crash-created `lock.acquire` directory permanently blocks workflow resume because acquisition guards have no recoverable owner identity.
3. The authoritative Subagents test runners inherit `PI_EXECUTION_CONTEXT`/`PI_WORKFLOW_*` and polluted the active workflow trace with 54 fake test-agent nodes, including a false `running` node.

## Tested Revision and Diff Scope

- Repository root: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`
- Branch/revision: `feature-1` at `cac57a27d2305eea216bac9ae6aad51830284d7a`, two commits ahead of `origin/feature-1`.
- Plan baseline: `b1228198dbf0a10eda432d7b5a8e9c7674312fc7`.
- Plan-to-HEAD scope: 48 files, 3,381 insertions, 184 deletions; implementation is concentrated in `extensions/subagents/**` and `extensions/workflow/**`, with reports/docs. Root-file differences previously documented as user-waived/pre-existing were not re-raised.
- Working tree at test start: clean, with no staged, unstaged, or untracked changes. `extensions/workflow/node_modules` was pre-existing and ignored.
- Applicable instruction: `APPEND_SYSTEM.md`.
- Evidence read: `docs/plan.md`, `docs/reports/development.md`, `docs/reports/review.md`, manifests/lockfile, all five checked-in test scripts, changed source/tests/docs, Git status, staged/unstaged and commit-range diffs, and active durable trace/checkpoint evidence.
- No root package manifest or CI workflow exists. Authoritative commands came from `docs/plan.md`, checked-in test scripts, extension docs, and `extensions/workflow/package.json`.
- Verification changed no source, tests, fixtures, snapshots, manifests, lockfiles, dependencies, commits, branches, or worktrees. Only this report was rewritten.

## Requirement-to-Check Matrix

| Acceptance requirement | Evidence | Result |
|---|---|---|
| Legacy calls/YAML and strict defaults/phase overrides | VF-006, VF-009 | PASS |
| Canonical/inherited model and thinking with startup verification | VF-006, VF-009, VF-014 | PASS |
| Automatic/explicit Skills and exact native loading | VF-003, VF-004, VF-006, VF-009, VF-014 | PASS |
| Nested capability/tool/environment restrictions | VF-006, VF-007, VF-014 | PASS, except test-control isolation in VF-017 |
| Persistent follow-up, history, lazy reload, races, cancellation | VF-006 | PASS in suite |
| Strict checkpoint integrity and corrupt-state preservation | VF-004, VF-009, VF-015 | **FAIL** |
| Exclusive, restart-safe stale lock recovery | VF-004, VF-009, VF-016 | **FAIL** |
| Resume/retry/from-phase and durable output reuse | VF-009, VF-015 | **FAIL** for malformed persisted state |
| Trace lineage, bounded inspection, and state consistency | VF-004, VF-009, VF-014, VF-017 | **FAIL** |
| Test isolation and no durable residue | VF-007, VF-017 | **FAIL** |
| Static typing and regression suites | VF-003 through VF-009 | PASS |
| Real Pi extension loading and nested tool scoping | VF-012 through VF-014 | PASS |
| Builds, package boundary, and dependency resolution | VF-010, VF-011 | PASS |

## Commands and Results

Unless stated otherwise, commands ran from `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`. Checked-in scripts used `PI_CODING_AGENT_MODULE_DIR=/home/mohmm/.nvm/versions/node/v22.23.1/lib/node_modules/@earendil-works/pi-coding-agent`; Bun 1.3.14 was supplied by `npx --yes -p bun` without a repository install.

- **VF-001 — PASS — repository basis and scope.** `pwd; git rev-parse --show-toplevel; git rev-parse HEAD; git status --short --branch; git diff --cached --stat; git diff --stat; git diff --name-status origin/feature-1...HEAD; git diff --shortstat b122819..HEAD` — exit 0. Root and revision matched the values above; the initial tree was clean.
- **VF-002 — PASS — instructions, manifests, and toolchain.** Read the basis listed above; ran `node --version; npm --version; pi --version; npx --yes -p bun -c 'bun --version'` — exit 0. Versions: Node `v22.23.1`, npm `10.9.8`, Pi `0.83.0`, Bun `1.3.14`.
- **VF-003 — PASS — focused Subagents remediation tests.** `extensions/subagents/tests/run-tests.sh extensions/subagents/tests/config-selection.test.ts extensions/subagents/tests/state-foundation.test.ts` — exit 0: **15 passed, 0 failed**, 106 assertions.
- **VF-004 — PASS — focused workflow remediation tests.** `extensions/workflow/tests/run-tests.sh extensions/workflow/tests/persistence-selection.test.ts` — exit 0: **13 passed, 0 failed**, 35 assertions.
- **VF-005 — PASS — Subagents typecheck.** `extensions/subagents/tests/run-typecheck.sh` — exit 0 with no diagnostics.
- **VF-006 — PASS — Subagents full suite.** `extensions/subagents/tests/run-tests.sh` — exit 0: **274 passed, 0 failed**, 18,571 assertions across 24 files. The trace side effect discovered after this command is separately recorded as VF-017.
- **VF-007 — PASS — nested environment regression.** `extensions/subagents/tests/run-nested-env-regression.sh` — exit 0: **20 passed, 0 failed**, 10,123 assertions. It verifies `PI_SUBAGENT_*` cleanup but does not cover `PI_EXECUTION_CONTEXT`/`PI_WORKFLOW_*`; see VF-017.
- **VF-008 — PASS — workflow typecheck.** `extensions/workflow/tests/run-typecheck.sh` — exit 0 with no diagnostics.
- **VF-009 — PASS — workflow full suite.** `extensions/workflow/tests/run-tests.sh` — exit 0: **61 passed, 0 failed**, 228 assertions across 5 files.
- **VF-010 — PASS — documented entry builds.** `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=/tmp/subagents-build.js` and the workflow equivalent — both exit 0; outputs were 507,872 and 164,927 bytes. Traps removed both bundles.
- **VF-011 — PASS — dependency, consistency, and package boundary.** `npm ls --prefix extensions/workflow --omit=dev` — exit 0 with only `yaml@2.9.0`. `git diff --check origin/feature-1...HEAD; git diff --cached --check` — exit 0. Searches found no cross-extension runtime import or host-only workflow fixture.
- **VF-012 — PASS — real Pi Subagents loading.** Piped RPC `get_commands` into `HOME=<isolated-temp> PI_OFFLINE=1 timeout 30 pi --mode rpc --no-session --no-skills --no-extensions -e "$PWD/extensions/subagents/index.ts"` — exit 0. Pi returned the `agents` command from the expected source entry; stderr was empty; the temporary HOME was removed.
- **VF-013 — PASS — real Pi workflow loading.** Equivalent isolated RPC command for `extensions/workflow/index.ts` — exit 0. Pi returned the `workflow` command from the expected source entry; stderr was empty; the temporary HOME was removed.
- **VF-014 — PASS — live nested delegate and trace.** Invoked the real `delegate` tool with fresh context, `thinking: off`, and `skills: []`. It returned `PROBE_OK` and `workflow_phase_result available: no`. Its manifest records parent `phase:testing:attempt:1`, matching trace ID, closed process state, and a real session/artifact path.
- **VF-015 — FAIL — adversarial checkpoint validation.** Inline Bun probe imported `validateCheckpointForWorkflow`, wrote hash-valid temporary artifacts/checkpoints, and tested an illegal status/cursor checkpoint plus an artifact payload declaring the wrong phase/attempt. Corrected invocation used `NODE_PATH=/home/mohmm/.nvm/versions/node/v22.23.1/lib/node_modules`; exit 0 with `{"illegalEnums":"ACCEPTED","mismatchedArtifactPayload":"ACCEPTED"}`. The initial invocation lacked `NODE_PATH` and exited 1 before executing the probe; the corrected run is decisive.
- **VF-016 — FAIL — crash-boundary acquisition guard.** Inline Bun probe created a one-day-old `<run>/lock.acquire`, then called `acquireRunLock("run_1", root, 5000)` — exit 0 with `{"outcome":"Workflow run run_1 lock acquisition is already in progress","guardStillExists":true}`.
- **VF-017 — FAIL — test trace isolation and residue.** After VF-006, `find "$traceRoot/agents" -mindepth 1 -maxdepth 1 -type d | wc -l` reported **55** directories: one real VF-014 delegate and **54 fake test nodes**. Reads showed fake `/root/missing` pointing to `/tmp/fake-session-265534.jsonl` and fake `/root/retained` claiming `status:"running", processState:"alive"`; their temporary artifact authorities no longer exist. Source inspection showed the runners unset only `PI_SUBAGENT_*`. A first optional Bun aggregation helper mis-forwarded its path argument and exited 1; direct `find`, `grep`, and manifest reads succeeded and provide the decisive evidence.

## Runtime and Packaging Verification

- Both source entry points bundled with external packages and loaded under the real Pi 0.83.0 RPC entry point in isolated homes.
- A real provider-backed nested delegate completed; direct-phase `workflow_phase_result` remained available while the nested child did not inherit it.
- Workflow runtime resolution remains exactly `yaml@2.9.0`, and no runtime import crosses between independently deployable extension directories.
- No repository test symlink, temporary build bundle, or fake child process remained. However, VF-017 left durable false trace nodes under the active workflow run, so lifecycle cleanup acceptance is not met.
- `npm pack` is not the documented deployment path for this private versionless directory. A clean dependency installation was not performed because this phase prohibits dependency installation; existing lock-installed resolution, builds, full tests, and real loading passed.

## Verified Defects

### VF-015 — Workflow checkpoint validation is not fail-closed

- **Result:** FAIL
- **Severity:** HIGH
- **Category:** persistence integrity / resume correctness
- **Affected file/component:** `extensions/workflow/persistence.ts:236-265` (`validateCheckpointForWorkflow`, `readCheckpoint` artifact validation) and `extensions/workflow/runner.ts` resume preflight.
- **Exact reproduction:** Run the inline probe summarized in VF-015: construct a checkpoint with `status: "bogus"`, phase/attempt status `"bogus"`, cursor `"bogus"`; then construct a validated attempt whose correctly hashed `result.json`/`output.json` payload declares `phaseId:"wrong", attempt:99`; call `validateCheckpointForWorkflow(readCheckpoint(...), workflow)`.
- **Expected result:** Both checkpoints are rejected before lock acquisition or checkpoint mutation. Runtime enums and artifact envelope identity must be legal and consistent with phase ID, attempt number, cursor, and status.
- **Actual result:** Both were accepted.
- **Evidence:** `{"illegalEnums":"ACCEPTED","mismatchedArtifactPayload":"ACCEPTED"}`. The validator only special-cases selected cursor/status combinations and artifact paths/hashes; it does not validate all enum domains or artifact body ownership.
- **Likely ownership:** implementation
- **Required fix:** Strictly validate checkpoint/run/phase/attempt status and cursor enums, state identity, and every result/output envelope's version, phase ID, attempt number, and required shape during preflight. Preserve invalid evidence and do not enter `run()` or rewrite the checkpoint.
- **Exact re-verification:** Add checked-in negative cases to `extensions/workflow/tests/persistence-selection.test.ts` and runner resume tests, then run `extensions/workflow/tests/run-tests.sh`; rerun the VF-015 probe and require `REJECTED` for both fields plus byte-identical checkpoint content after refusal.

### VF-016 — A crashed acquisition guard permanently bricks resume

- **Result:** FAIL
- **Severity:** HIGH
- **Category:** concurrency / crash recovery
- **Affected file/component:** `extensions/workflow/persistence.ts:384-429`, especially bare `lock.acquire` creation and unconditional `EEXIST` refusal.
- **Exact reproduction:** Create `<stateRoot>/run_1/lock.acquire`, age it beyond both stale thresholds, and call `acquireRunLock("run_1", stateRoot, 5000)`.
- **Expected result:** An implementation-created guard left by a dead process is safely attributable and recoverable, while a live guard remains exclusive.
- **Actual result:** Acquisition always fails with `lock acquisition is already in progress`; the old guard remains. There is no owner token/PID/host/timestamp in the guard and no recovery path.
- **Evidence:** `{"outcome":"Workflow run run_1 lock acquisition is already in progress","guardStillExists":true}`; source comment at line 427 explicitly says a leftover guard fails future acquisition closed.
- **Likely ownership:** implementation
- **Required fix:** Make the acquisition guard itself tokenized and owner-validated with conservative dead-process stale recovery, or replace it with a crash-safe compare-and-claim design that cannot leave an unowned permanent blocker. Preserve evidence without making the run unrecoverable.
- **Exact re-verification:** Add a process-level fault test that SIGKILLs a claimant immediately after guard creation; after the configured stale age, exactly one of two contenders must recover/acquire, the other must refuse, and token-safe release must pass. Run `extensions/workflow/tests/run-tests.sh` twice.

### VF-017 — Authoritative Subagents tests pollute live workflow trace state

- **Result:** FAIL
- **Severity:** HIGH
- **Category:** test isolation / state consistency / cleanup
- **Affected file/component:** `extensions/subagents/tests/run-tests.sh`, `run-typecheck.sh`, `run-nested-env-regression.sh`; inherited execution-context consumption in Subagents trace creation.
- **Exact reproduction:** From a live workflow phase with `PI_EXECUTION_CONTEXT` and `PI_WORKFLOW_*` set, record the phase trace's `agents/` count, run `extensions/subagents/tests/run-tests.sh`, then recount and inspect the new `node.json` files.
- **Expected result:** Test boundaries remove all live broker/workflow/execution-context controls and tests write only under their temporary roots; the active production trace remains unchanged.
- **Actual result:** The current run contains 55 nodes after testing: 54 fake test nodes and one real delegate. Fake nodes are attached directly to the real testing phase, reference deleted `/tmp` fixtures, and one falsely claims to be running/alive.
- **Evidence:** The test runner only loops over `${!PI_SUBAGENT_@}`. Fake manifest examples include `/root/missing` with `/tmp/fake-session-265534.jsonl` and `/root/retained` with `status:"running"`; both use trace ID `e0df8dfe-6c1a-49b6-b92f-f388bb84bdd6` and parent `phase:testing:attempt:1`.
- **Likely ownership:** configuration (checked-in test runners)
- **Required fix:** At every focused test/typecheck boundary, unset `PI_EXECUTION_CONTEXT`, all `PI_WORKFLOW_*`, all `PI_SUBAGENT_*`, and future control namespaces before loading extension code; individual tests must add explicit fixture contexts only. Add a clean-environment assertion for all namespaces.
- **Exact re-verification:** Start a fresh workflow run, capture its trace agent count, run all five authoritative scripts, and require no count/content change. Then run explicit context fixture tests and confirm they write only to a temporary trace root. Repeat the full suites and verify no false `running` manifests or deleted `/tmp` artifact references remain.

## Environment Blockers

None prevented critical in-repository verification. Bun, Pi, the pinned dependency, real extension loading, process isolation, and descriptor-relative filesystem facilities were available.

The external workflow configurator referenced by `extensions/workflow/AUDIT.md` is absent and remains a separate conditional deployment gate, not the cause of this FAIL result.

## Untested or Partially Tested Risks

- Clean-copy dependency installation was not run because verification is prohibited from installing dependencies.
- External configurator schema parity could not be tested because its source is outside the repository.
- Manual TUI focus, width, IME, and accessibility interaction was not exercised; checked-in render/headless tests passed.
- A live sub-subagent and paid multi-phase provider workflow were not run; deterministic suites cover broader nested/state-machine behavior.
- Literal power-loss/fsync behavior, PID reuse, non-Linux descriptor behavior, and exhaustive retention races remain partially tested.

## Required Re-verification

1. Fix VF-015 through VF-017 and add the exact adversarial regressions above.
2. Rerun the two focused remediation commands, all five authoritative scripts, both documented builds, and `npm ls --prefix extensions/workflow --omit=dev`.
3. Repeat the checkpoint probes and process-level guard crash race; require strict rejection/recovery without checkpoint mutation or dual ownership.
4. Run all suites from a fresh structured workflow phase and prove its trace remains unchanged except for deliberately invoked real delegates.
5. Repeat real Pi RPC loading and the nested delegate tool-scope smoke.
6. Perform a clean lockfile install in an isolated release copy when dependency installation is permitted, and separately regenerate/test the external configurator if deployed.
