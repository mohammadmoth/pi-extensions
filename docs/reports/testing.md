# Independent Testing Report

## Overall Status

**PASS.** All required and practically executable checks passed. The three previously blocking testing findings were independently re-verified: malformed workflow checkpoints/artifacts are rejected without mutation, stale acquisition leases recover with single-owner exclusivity, and all authoritative runners leave the invoking workflow trace unchanged.

## Test Cycle

- Independent remediation cycle for the former VF-015 through VF-017 findings.
- Repository root and command working directory: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi` unless noted.
- Toolchain: Node `v22.23.1`, npm `10.9.8`, Pi `0.83.0`, Bun `1.3.14` supplied through `npx --yes -p bun`.
- Pi package path: `/home/mohmm/.nvm/versions/node/v22.23.1/lib/node_modules/@earendil-works/pi-coding-agent`.
- No source, test, fixture, manifest, lockfile, dependency, snapshot, branch, commit, or worktree was changed by testing. Only this report was rewritten.

## Tested Revision and Diff Scope

- Branch/revision: `feature-1` at `f963f4501ca7d659950c9bfdb498784f0d8f32f0`, three commits ahead of `origin/feature-1` (`653eb6a4494d49bc3a82e6a38e37601e117b531d`).
- Plan baseline: `b1228198dbf0a10eda432d7b5a8e9c7674312fc7`.
- Initial current-tree scope: nine modified tracked files and one untracked test file. The implementation changes were limited to workflow persistence/tests and the five authoritative runner boundaries, plus `docs/reports/development.md`.
- No staged changes were present. The final source/test status matched the initial status.
- The broader baseline range contains 48 files and includes previously documented `.gitignore`/`LICENSE` changes; those were not part of this remediation and were not modified.
- Applicable instructions: `APPEND_SYSTEM.md` and the testing-phase read-only constraints.
- Basis read independently: `docs/plan.md`, `docs/reports/development.md`, the prior testing/review reports, package metadata, authoritative scripts, current changed files, staged/unstaged diffs, and repository status.
- No repository CI workflow or root package manifest exists. Commands were taken from `docs/plan.md`, checked-in scripts, and `extensions/workflow/package.json`.

## Requirement-to-Check Matrix

| Acceptance requirement | Evidence | Result |
|---|---|---|
| Legacy contracts, strict YAML/default precedence, model/thinking behavior | VF-005, VF-008 | PASS |
| Automatic/explicit Skills, native loading verification, nested scope | VF-005, VF-006, VF-008 | PASS |
| Persistent follow-up/history/lazy reload and lifecycle races | VF-005 | PASS |
| Strict checkpoint enums, artifact identity/shape, non-mutation | VF-003, VF-008, VF-012 | PASS |
| Crash-recoverable exclusive workflow ownership | VF-003, VF-008, VF-013 | PASS |
| Resume/retry/from-phase and durable output reuse | VF-008 | PASS |
| Trace lineage and runner isolation | VF-005, VF-006, VF-008, VF-009 | PASS |
| Type safety and complete regression suites | VF-004 through VF-008 | PASS |
| Real Pi extension source-entry loading | VF-014 | PASS |
| Builds, dependency resolution, package independence | VF-010, VF-011 | PASS |
| Cleanup and no durable test residue | VF-009, VF-015 | PASS |

## Commands and Results

- **VF-001 — PASS — repository basis.** `pwd; env | grep '^PI_'; git rev-parse --show-toplevel; git status --short --branch; git rev-parse HEAD; git diff --cached; git diff --stat; git diff --name-status; git diff --name-status b122819..HEAD` — exit 0. Root, revision, branch, current diff, staged state, and baseline range matched the scope above.
- **VF-002 — PASS — instructions, manifests, and toolchain.** Read the basis files and authoritative scripts; ran `node --version; npm --version; pi --version; npx --yes -p bun -c 'bun --version'` — exit 0 with the versions listed above.
- **VF-003 — PASS — focused workflow remediation suite.** `extensions/workflow/tests/run-tests.sh extensions/workflow/tests/persistence-selection.test.ts` under Bun 1.3.14 — internal exit 0: **16 passed, 0 failed**, 48 assertions. This includes illegal enum/artifact rejection, stale acquisition recovery, lease cleanup retry, token safety, malformed/live/remote ownership refusal, retention, no-follow traversal, and provider allowlisting.
- **VF-004 — PASS — Subagents typecheck.** `extensions/subagents/tests/run-typecheck.sh` — internal exit 0 with no diagnostics.
- **VF-005 — PASS — complete Subagents suite.** `extensions/subagents/tests/run-tests.sh` — internal exit 0: **274 passed, 0 failed**, 18,571 assertions across 24 files.
- **VF-006 — PASS — nested environment regression.** `extensions/subagents/tests/run-nested-env-regression.sh` — internal exit 0: **20 passed, 0 failed**, 10,123 assertions. The injected `PI_SUBAGENT_*`, `PI_WORKFLOW_*`, and forged `PI_EXECUTION_CONTEXT` controls were absent inside the runner.
- **VF-007 — PASS — workflow typecheck.** `extensions/workflow/tests/run-typecheck.sh` — internal exit 0 with no diagnostics.
- **VF-008 — PASS — complete workflow suite.** `extensions/workflow/tests/run-tests.sh` — internal exit 0: **65 passed, 0 failed**, 242 assertions across 6 files, including the new workflow runner-environment regression.
- **VF-009 — PASS — live trace isolation.** Counted and sorted immediate agent directories under the active trace before and after VF-003 through VF-008. Result: **7 before, 7 after, zero path differences**. Repository residue searches found no temporary test dependency links or workflow lock artifacts.
- **VF-010 — PASS — documented builds, dependency tree, and consistency.** `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=/tmp/subagents-build.js` — exit 0, 507,872 bytes. Equivalent workflow build — exit 0, 172,785 bytes. `npm ls --prefix extensions/workflow --omit=dev` — exit 0 with only `yaml@2.9.0`. Both `git diff --check` forms exited 0, and traps removed both bundles.
- **VF-011 — PASS — package boundary and portable fixture searches.** Corrected literal searches found zero cross-extension runtime imports and zero `EXAMPLE.yml`/`EXAMPLE.md`/`/home/h4ni0` workflow-test references. The first combined helper invocation had a shell-quoting parse error after the builds, dependency check, and diff checks had already succeeded; the corrected search completed with the decisive zero-match result.
- **VF-012 — PASS — independent checkpoint adversarial probe.** A disposable `/tmp` Bun probe created hash-valid illegal-enum and cross-attempt artifact checkpoints, invoked `readCheckpoint`/`validateCheckpointForWorkflow`, and compared checkpoint bytes before/after. Exit 0: `{"illegalEnums":"REJECTED","mismatchedArtifactPayload":"REJECTED","enumsUnchanged":true,"artifactUnchanged":true}`. The probe and temporary root were removed.
- **VF-013 — PASS — independent two-process stale-lease race.** A disposable Bun process harness started two synchronized contenders against a dead, stale acquisition owner for 20 fresh roots. Exit 0: `{"rounds":20,"exactOne":20,"anomalies":[]}`. Every round produced exactly one owner; the contender refused. Roots and probe were removed.
- **VF-014 — PASS — real Pi source-entry loading.** In separate isolated temporary homes with live workflow/subagent controls removed, piped RPC `get_commands` into `pi --mode rpc --no-session --no-skills --no-extensions -e <entry>`. Subagents and workflow each exited 0, reported their expected command from the repository source path, and wrote zero stderr bytes. Temporary homes were removed.
- **VF-015 — PASS — final status, consistency, and cleanup.** `git status --short --branch; git diff --check; git diff --cached --check` — checks exited 0 and source/test status matched the initial tree. No temporary bundles/probes or test-created dependency symlinks remained, and no current unstaged implementation file was outside the allowed extension/report scope.

## Runtime and Packaging Verification

- Both documented source entry points bundle successfully with packages external.
- Both entries load through the real Pi 0.83.0 RPC runtime in isolated homes.
- Workflow runtime dependency resolution remains exactly `yaml@2.9.0`; manifests and lockfiles were unchanged.
- Searches found no workflow↔Subagents runtime import, preserving independent directory deployment.
- Full suites exercise RPC cleanup, process-group/cgroup lifecycle behavior, retries, cancellation, persisted history, workflow resume boundaries, trace inspection, and negative security paths.
- A clean-copy `npm ci` was not run because this phase prohibits dependency installation. Existing lock-installed resolution, builds, full tests, and real loading all passed.

## Verified Defects

None in the current implementation.

## Environment Blockers

None. Bun, Pi, the installed dependency, descriptor-relative filesystem support, isolated temporary homes, and multi-process execution were available.

The external workflow configurator referenced by `extensions/workflow/AUDIT.md` remains outside this repository and is a separate conditional deployment gate, not an in-repository blocker.

## Previously Reported Findings Re-verified

- **Former VF-015 — PASS:** VF-003 and VF-012 prove illegal checkpoint enums and wrong phase/attempt artifact envelopes reject before mutation; checkpoint bytes remain unchanged.
- **Former VF-016 — PASS:** VF-003 and VF-013 prove dead stale acquisition evidence is recoverable and synchronized contenders produce one owner without dual acquisition.
- **Former VF-017 — PASS:** VF-006, VF-008, and VF-009 prove all five authoritative runners sanitize inherited Subagent, workflow, and execution-context controls and do not alter the invoking trace.
- Prior review findings CR-001 through CR-012 remain covered by the complete suites and focused persistence tests; no regression was reproduced in the current tree.

## Untested or Partially Tested Risks

- Literal power-loss/fsync interruption, PID reuse, and non-Linux descriptor behavior were not physically reproduced.
- Manual TUI focus, IME, accessibility, and visual-width interaction was not exercised; checked-in render/headless tests passed.
- No paid-provider multi-phase workflow was run; deterministic fake transports and real source-entry loading cover the contracts without paid calls.
- Clean installation in a copied package was not run because dependency installation is prohibited in this phase.
- External configurator schema parity cannot be tested without its separately maintained source.

## Required Re-verification

No development remediation is required. Before a release that includes the external configurator, regenerate and test that sidecar separately. On materially different operating systems, repeat descriptor/no-follow and stale-lock recovery tests; when installation is permitted, repeat a clean lockfile install in an isolated copy.
