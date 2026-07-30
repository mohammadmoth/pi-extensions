# Independent Testing Report

## Overall Status

**FAIL.** Runtime, static, regression, build, dependency-resolution, real Pi loading, and live structured-workflow-to-nested-Subagent checks passed. The prior workflow trace-manifest defect is covered by passing terminal success/failure/abort/resume/supersession tests, and a live nested delegate started successfully without inheriting `workflow_phase_result` while the direct phase retained that tool.

The implementation nevertheless violates the plan's explicit final change-boundary acceptance criterion: relative to the stated clean baseline `b122819`, commit `8fc87d2` deletes the repository `LICENSE` and changes root `.gitignore`. This verified packaging/scope defect is **VF-015**.

## Tested Revision and Diff Scope

- Repository root: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`
- Branch/revision: `feature-1` at `4d005332b5c8d8cf8146adc546c2e72beb3ef92d`, matching `origin/feature-1`.
- Plan baseline: `b1228198dbf0a10eda432d7b5a8e9c7674312fc7`.
- Latest remediation commit: `4d00533`, changing `extensions/subagents/runtime/tool-list.ts` and `extensions/subagents/tests/fork-context.test.ts` (79 insertions, 4 deletions).
- Full implementation range `b122819..HEAD`: 45 files, 2,744 insertions, 182 deletions. It includes planned extension/docs work but also the out-of-scope `.gitignore` modification and `LICENSE` deletion.
- Working tree before this report rewrite: no staged or untracked files; one pre-existing unstaged modification, `docs/reports/development.md` (32 insertions, 39 deletions).
- Applicable instructions/basis read: `APPEND_SYSTEM.md`, `docs/plan.md`, `docs/reports/development.md`, prior `docs/reports/testing.md`, both extension READMEs, workflow deployment/audit docs, workflow package/lock/config, all five checked-in test scripts, current source/tests, Git status, staged/unstaged diffs, and implementation commit range.
- No root package manifest or `.github` CI workflow exists. Authoritative commands came from `docs/plan.md`, extension READMEs/deployment docs, checked-in scripts, and `extensions/workflow/package.json`.
- Verification changed no source, test, manifest, lockfile, snapshot, dependency, commit, branch, or worktree. Only this report was rewritten. Temporary build and Pi-loading directories were removed.

## Requirement-to-Check Matrix

| Acceptance requirement | Evidence | Result |
|---|---|---|
| Existing calls/YAML and public behavior remain compatible | VF-007, VF-010 | PASS |
| Canonical/inherited model and thinking; startup/effective-state checks | VF-007, VF-010, VF-013 | PASS for covered and live paths |
| Deterministic automatic/explicit minimal Skills and exact native loading | VF-007, VF-010 | PASS |
| Nested trust/tool/environment/depth/capability limits | VF-005, VF-007, VF-008, VF-013, VF-014 | PASS |
| Direct phase retains `workflow_phase_result`; nested agent does not inherit it | VF-005, VF-013, VF-014 | PASS |
| Persistent follow-up, reload, lifecycle, races, cancellation, repeated-run cleanup | VF-005, VF-007, VF-008 | PASS |
| Strict workflow defaults/phase precedence and shipped YAML | VF-010 | PASS |
| Private persistence, locks, artifact hashes, checkpoint/resume boundaries | VF-010 | PASS |
| Terminal workflow/phase trace manifests and nested lineage | VF-010, VF-014 | PASS |
| Resume/retry/from-phase immutable history and no duplicate completed prompt | VF-010 | PASS |
| Static typing, focused/full tests, and generated/diff consistency | VF-004 through VF-010 | PASS |
| Real entry-point loading and actual workflow-to-nested-agent behavior | VF-012 through VF-014 | PASS |
| Build/dependency/package-directory deployment boundary | VF-003, VF-004, VF-011, VF-012, VF-015 | **FAIL — out-of-scope root files** |
| Final diff restricted to requested extension/test/documentation scope | VF-015 | **FAIL** |
| No generated test/build/lock residue | VF-004, VF-011, VF-015, VF-016 | PASS |

## Commands and Results

All shell commands ran from `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`. Wrappers reported the tested command's exit code while keeping the harness available to record failures.

- **VF-001 — PASS (repository basis).** `pwd; env | grep '^PI_'; git rev-parse --show-toplevel; git status --short --branch` and staged/unstaged `git diff` inspection completed successfully. Root and branch matched the scope above; staged diff was empty; only `docs/reports/development.md` was unstaged.
- **VF-002 — PASS (instructions, plan, manifests, and source inspection).** Read the basis files listed above and inspected `git show HEAD`, current `tool-list.ts`, the added regressions, package/lock/config, deployment docs, and authoritative scripts. Repository search found no `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, root package manifest, or `.github` workflow.
- **VF-003 — PASS (toolchain/dependency baseline).** `node --version; npm --version; pi --version; npx --yes -p bun -c 'command -v bun; bun --version'; npm ls --prefix extensions/workflow --omit=dev` exited 0 for both recorded subchecks. Decisive output: Node `v22.23.1`, npm `10.9.8`, Pi `0.83.0`, Bun `1.3.14`, and only `yaml@2.9.0`.
- **VF-004 — PASS (format, fixture, package-boundary, and residue baseline).** `git diff --check; git diff --cached --check; <cross-extension import search>; <host-only fixture search>; find ... -type l; find ... -name lock` exited 0. No cross-package runtime import or stale host fixture was found. Only the declared workflow `.bin/yaml` link and this active parent workflow's ownership lock existed.
- **VF-005 — PASS (focused remediation regression).** With Bun on `PATH` and `PI_CODING_AGENT_MODULE_DIR` set to the installed NVM Pi package, `extensions/subagents/tests/run-tests.sh extensions/subagents/tests/fork-context.test.ts` exited 0: **11 passed, 0 failed**. It covered helper filtering, provider preflight, stale child activation, actual spawn environment/CLI tools, rollback, and fork behavior.
- **VF-006 — PASS (subagents typecheck).** `extensions/subagents/tests/run-typecheck.sh` exited 0 with no diagnostics.
- **VF-007 — PASS (subagents full suite).** `extensions/subagents/tests/run-tests.sh` exited 0: **273 passed, 0 failed**, 18,561 assertions across 24 files. This includes negative configuration, exact Skill paths, symlink/trust checks, persistent reload, broker/race/cancellation, RPC cleanup, security, compatibility, UI, and the remediation regression a second time.
- **VF-008 — PASS (nested environment regression).** `extensions/subagents/tests/run-nested-env-regression.sh` exited 0: **20 passed, 0 failed**, 10,123 assertions. Inherited `PI_SUBAGENT_*` controls were sanitized and concurrent durable completion behavior passed.
- **VF-009 — PASS (workflow typecheck).** `extensions/workflow/tests/run-typecheck.sh` exited 0 with no diagnostics.
- **VF-010 — PASS (workflow full suite).** `extensions/workflow/tests/run-tests.sh` exited 0: **55 passed, 0 failed**, 212 assertions across 5 files. Coverage includes schema/docs parsing, phase configuration, sticky tool failures, structured correlation, cancellation/shutdown, concurrency rejection, terminal root/phase manifests, raw/validated resume without another prompt, from-phase supersession, descriptor-anchored writes, replacement races, hashes, locks, RPC cleanup, and headless behavior.
- **VF-011 — PASS (documented entry-point builds).** `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=<temp>/subagents-build.js` and the equivalent workflow command exited 0. Outputs were 501,542 and 152,206 bytes; the temporary directory was removed.
- **VF-012 — PASS (real Pi offline loading smoke).** For each entry point, `printf '{"type":"get_commands","id":"verify"}\n' | env -u PI_EXECUTION_CONTEXT HOME=<temp> PI_OFFLINE=1 timeout 30 pi --mode rpc --no-session --no-skills --no-extensions -e <entry>` exited 0 after sanitizing `PI_SUBAGENT_*`. Pi reported the `agents` and `workflow` command surfaces respectively; temporary HOME/output directories were removed.
- **VF-013 — PASS (live structured phase to nested Subagent).** Invoked the real `delegate` tool from this structured `03-testing` phase with fresh context, `thinking: off`, and `skills: []`. The disposable child completed, reported the correct cwd, and confirmed `workflow_phase_result` was absent from its available tool list. No child tool was invoked and Git scope remained unchanged.
- **VF-014 — PASS (live direct-phase/nested trace and capability inspection).** Read the active workflow root, phase, nested agent node, and nested `agent.json`. The phase's intended/effective tools include `workflow_phase_result`; the delegate started and completed without it; trace IDs match; the nested node's parent is `phase:testing:attempt:1`; and its process is closed with completed turn outcome.
- **VF-015 — FAIL (final revision and scope audit).** `git diff --stat b122819..HEAD; git diff --name-status b122819..HEAD; git diff b122819..HEAD -- .gitignore; git diff --summary b122819..HEAD -- LICENSE; git status --short --branch; git diff --check; git diff --cached --check; <residue searches>` completed with diff checks at exit 0, but decisively showed `M .gitignore` and `D LICENSE`. `git log` attributes both to implementation commit `8fc87d2`. Runtime/test residue remained clean apart from the declared YAML link and active parent workflow lock.
- **VF-016 — PASS (report publication and final cleanup).** `git status --short --branch; git diff --check; git diff --cached --check; <test-link and lock searches>; wc -c < docs/reports/testing.md` completed with both diff-check exits 0. Status contained only the pre-existing development report and this permitted testing report; no generated test links, repository locks, or build outputs remained. The sole YAML binary link is lock-installed, and the sole workflow lock belongs to this active verification phase.

## Runtime and Packaging Verification

- Both extension entry points bundled successfully with packages external.
- Real Pi 0.83.0 loaded both source entry points through RPC.
- A real provider-backed nested delegate was spawned from this structured workflow phase and collected successfully. The direct phase's durable effective configuration contains `workflow_phase_result`; the nested child does not expose it.
- Workflow resolves its sole runtime dependency, exactly `yaml@2.9.0`; package and lock pins agree.
- No runtime import crosses between the independently deployable workflow and Subagent directories.
- `npm pack` is explicitly not the deployment path for this private, versionless directory package. A clean temporary `npm ci` was not run because this verification phase is prohibited from installing dependencies; installed lock-based resolution, real loading, and both builds passed.
- The repository package boundary itself fails because `LICENSE` was removed and root `.gitignore` was changed outside the plan's allowed final scope.

## Verified Defects

### VF-015 — Implementation commit deletes the repository license and changes an out-of-scope root file

- **Result:** FAIL
- **Severity:** MEDIUM
- **Category:** packaging / change-boundary compliance
- **Affected file/component:** root `LICENSE`; root `.gitignore`; implementation commit `8fc87d2`
- **Exact command/reproduction:** From the repository root run `git diff --name-status b122819..HEAD -- .gitignore LICENSE; git diff b122819..HEAD -- .gitignore; git diff --summary b122819..HEAD -- LICENSE; git log --oneline --all -- LICENSE .gitignore`.
- **Expected result:** Per `docs/plan.md`, the final implementation diff is limited to `docs/plan.md`, `extensions/subagents/**`, `extensions/workflow/**`, their tests/docs, and phase reports; the existing repository license remains present.
- **Actual result:** The range reports `M .gitignore` and `D LICENSE`. `.gitignore` removes the `docs/plan.md` ignore entry, and the 22-line MIT license is absent from HEAD. Both changes entered in `8fc87d2`.
- **Evidence:** `git diff --summary b122819..HEAD -- LICENSE` prints `delete mode 100644 LICENSE`; `git diff b122819..HEAD -- .gitignore` shows deletion of `docs/plan.md` from the ignore list; the full range contains 45 files rather than only the permitted extension/docs boundary.
- **Likely ownership:** packaging / implementation
- **Required fix:** Restore `LICENSE` byte-for-byte from `b122819`, restore the root `.gitignore` policy unless a separately approved repository-level change exists, and keep already tracked plan/report files without unrelated root-policy changes.
- **Exact re-verification:** Run `git diff --name-status b122819..HEAD -- .gitignore LICENSE` and require no output; run `git show HEAD:LICENSE` and compare its SHA-256 with `git show b122819:LICENSE`; then rerun VF-004 through VF-016.

## Environment Blockers

No environment blocker prevented critical in-repository runtime verification. Bun was available through the cached `npx` package, the installed Pi module directory was usable, Linux descriptor-relative filesystem support was available, and the workflow dependency was installed.

The external workflow configurator referenced by `extensions/workflow/AUDIT.md` is absent. Its regenerated schema parity remains a separate deployment gate if that sidecar is deployed; it does not explain VF-015.

## Untested or Partially Tested Risks

- Clean-copy `npm ci` was not performed because this read-only verification phase forbids dependency installation. The existing lock-installed dependency, real Pi loading, and builds passed.
- The external configurator parity/regeneration gate could not be run because its source is outside this repository.
- Manual TUI focus, width, IME, and accessibility interaction was not exercised; checked-in render/headless tests passed.
- Non-Linux descriptor behavior, PID-reuse lock behavior, every fsync fault boundary, and exhaustive retention limits were not independently exercised.
- The live run proved phase-to-delegate startup and capability scoping. It did not create an additional sub-subagent because the disposable probe was intentionally read-only.

## Required Re-verification

1. Restore the out-of-scope root `LICENSE` and `.gitignore` state described in VF-015.
2. Rerun the focused fork-context regression, all five authoritative scripts, both builds, dependency check, real Pi loading smoke, and the live structured-phase nested delegate probe.
3. Recompare the complete implementation range with `b122819` and require no unapproved file outside the plan's extension/test/documentation boundary.
4. Complete the external configurator parity gate separately if that sidecar is part of deployment.
