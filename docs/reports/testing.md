# Independent Testing Report

## Overall Status

**PASS.** The current implementation passed the authoritative focused test, typecheck, regression, build, dependency-resolution, real Pi extension-loading, and live structured-workflow-to-nested-Subagent checks. No verified implementation or packaging defect remains in the requested verification scope.

Per the user's explicit instruction, the previously reported root-file scope item identified as VF-015 was excluded from this decision and was not re-raised as a finding.

## Tested Revision and Diff Scope

- Repository root: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`
- Branch/revision: `feature-1` at `653eb6a4494d49bc3a82e6a38e37601e117b531d`, matching `origin/feature-1`.
- Plan baseline: `b1228198dbf0a10eda432d7b5a8e9c7674312fc7`.
- Working tree at test start: clean; no staged, unstaged, or untracked files.
- Implementation range reviewed: `b122819..HEAD`, concentrating on `docs/**`, `extensions/subagents/**`, and `extensions/workflow/**` as directed by the plan and user waiver.
- Applicable instructions and evidence read: `APPEND_SYSTEM.md`, `docs/plan.md`, `docs/reports/development.md`, the prior testing report, both extension READMEs, workflow deployment/audit documentation, workflow package manifest/lockfile, all five checked-in test scripts, relevant source/tests, Git status, staged/unstaged diffs, and implementation history.
- No root package manifest or CI workflow is present. Authoritative commands came from `docs/plan.md`, extension documentation, checked-in scripts, and `extensions/workflow/package.json`.
- Verification modified no source, tests, snapshots, fixtures, manifests, lockfiles, dependencies, commits, branches, or worktrees. Only this report was rewritten. Temporary build/loading directories were removed.

## Requirement-to-Check Matrix

| Acceptance requirement | Evidence | Result |
|---|---|---|
| Existing calls/YAML remain compatible | VF-005, VF-007, VF-010 | PASS |
| Canonical/inherited model and thinking; effective-state mismatch rejection | VF-007, VF-010, VF-013 | PASS |
| Deterministic automatic/explicit minimal Skills and exact native loading | VF-007, VF-010, VF-013 | PASS |
| Nested trust, environment, depth, ownership, and capability restrictions | VF-005, VF-007, VF-008, VF-013, VF-014 | PASS |
| Direct workflow phase retains `workflow_phase_result`; nested agent does not inherit it | VF-005, VF-013, VF-014 | PASS |
| Persistent follow-up, lazy reload, races, cancellation, repeated-run cleanup | VF-007, VF-008 | PASS |
| Strict workflow defaults/phase precedence and shipped YAML/docs examples | VF-010 | PASS |
| Private persistence, no-symlink writes, replacement races, locks, hashes | VF-010 | PASS |
| Durable raw/validated resume without duplicate child prompt | VF-010 | PASS |
| Retry/from-phase immutable attempt history and catalog reselection | VF-010 | PASS |
| Trace lineage across workflow, phase, and nested Subagent | VF-010, VF-014 | PASS |
| Static typing and focused/full regression suites | VF-005 through VF-010 | PASS |
| Real entry-point loading and live structured-phase nested behavior | VF-012 through VF-014 | PASS |
| Build and standalone workflow dependency resolution | VF-003, VF-011, VF-012 | PASS |
| No generated test/build/process residue | VF-004, VF-008, VF-011, VF-012, VF-014 | PASS |

## Commands and Results

Unless noted otherwise, commands ran from `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`. Test wrappers used `PI_CODING_AGENT_MODULE_DIR=/home/mohmm/.nvm/versions/node/v22.23.1/lib/node_modules/@earendil-works/pi-coding-agent`; Bun 1.3.14 was provided with `npx --yes -p bun` without installing into the repository.

- **VF-001 — PASS (repository basis).** `pwd; git rev-parse --show-toplevel; git rev-parse HEAD; git status --short --branch; git diff --cached; git diff` — exit 0. Decisive output: expected root and revision; branch matched origin; staged, unstaged, and untracked scopes were empty.
- **VF-002 — PASS (instructions, plan, manifests, and source inspection).** Read the basis listed above and inspected `tool-list.ts`, the remediation regressions, workflow resume/inspection registrations, persistence/selection tests, deployment metadata, and implementation history. Repository search found no applicable `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, root package manifest, or CI configuration.
- **VF-003 — PASS (toolchain and runtime dependency).** `node --version; npm --version; pi --version; npx --yes -p bun -c 'bun --version'; npm ls --prefix extensions/workflow --omit=dev` — all exit 0. Output: Node `v22.23.1`, npm `10.9.8`, Pi `0.83.0`, Bun `1.3.14`, and exactly `yaml@2.9.0`.
- **VF-004 — PASS (consistency, fixtures, package boundary, and residue baseline).** `git diff --check; git diff --cached --check`, searches for cross-extension runtime imports and host-only `EXAMPLE.*`/`/home/h4ni0` test fixtures, and repository temp/link/lock inspections — exit 0 for the required checks; searches returned no prohibited matches. An initial ad hoc grep wrapper had a shell-quoting syntax error before its searches ran; the corrected inspection was executed successfully and is the recorded evidence.
- **VF-005 — PASS (focused remediation regression).** `extensions/subagents/tests/run-tests.sh extensions/subagents/tests/fork-context.test.ts` — exit 0: **11 passed, 0 failed**. Coverage includes scoped-tool filtering, provider preflight, stale child activation, actual spawn environment/CLI tool omission, rollback, and fork behavior.
- **VF-006 — PASS (Subagents typecheck).** `extensions/subagents/tests/run-typecheck.sh` — exit 0 with no diagnostics.
- **VF-007 — PASS (Subagents full suite).** `extensions/subagents/tests/run-tests.sh` — exit 0: **273 passed, 0 failed**, 18,561 assertions across 24 files. This includes negative model/thinking/Skill configuration, exact Skill-path verification, trust/symlink checks, persistent reconfiguration, broker/race/cancellation behavior, RPC cleanup, security, compatibility, and UI contracts.
- **VF-008 — PASS (nested environment regression).** `extensions/subagents/tests/run-nested-env-regression.sh` — exit 0: **20 passed, 0 failed**, 10,123 assertions. Inherited `PI_SUBAGENT_*` controls were sanitized; concurrent durable completion tests passed.
- **VF-009 — PASS (workflow typecheck).** `extensions/workflow/tests/run-typecheck.sh` — exit 0 with no diagnostics.
- **VF-010 — PASS (workflow full suite).** `extensions/workflow/tests/run-tests.sh` — exit 0: **55 passed, 0 failed**, 212 assertions across 5 files. Coverage includes strict schema/docs parsing, configuration precedence, tool/configuration failure paths, cancellation/shutdown, concurrency rejection, terminal manifests, durable raw/validated resume without another prompt, from-phase supersession, descriptor-anchored replacement-race protection, symlink refusal, hashes, locks, RPC cleanup, and headless contracts.
- **VF-011 — PASS (documented entry-point builds).** `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=<temp>/subagents-build.js` and the equivalent workflow command — both exit 0. Outputs were 501,542 and 152,206 bytes; the temporary directory was removed by trap.
- **VF-012 — PASS (real Pi offline loading smoke).** Piped RPC `get_commands` requests into `PI_OFFLINE=1 timeout 30 pi --mode rpc --no-session --no-skills --no-extensions -e <source-entry>` using isolated temporary HOME directories. Both commands exited 0; Pi reported the `agents` and `workflow` command surfaces from the expected source paths; stderr was empty and temporary directories were removed.
- **VF-013 — PASS (live structured workflow to nested Subagent).** Invoked the real `delegate` tool from this structured testing phase with fresh context, `thinking: off`, and `skills: []`. The child completed and returned `PROBE_OK` plus `workflow_phase_result available: no`. The old startup failure did not recur.
- **VF-014 — PASS (live trace, effective configuration, and cleanup inspection).** Read the active run checkpoint and workflow/phase/Subagent manifests, then ran final Git/residue/process inspections. The direct phase's intended/effective tools contain `workflow_phase_result`; the nested manifest is closed/completed with explicit empty Skills; trace IDs match; its parent is `phase:testing:attempt:1`; no repository test links, temporary bundles, fake RPC children, or repository locks remained. `git diff --check` and `git diff --cached --check` exited 0.

## Runtime and Packaging Verification

- Both documented source entry points bundled successfully with packages external.
- Real Pi 0.83.0 loaded both source entry points through RPC in isolated temporary homes.
- A real provider-backed nested delegate started and completed from the active structured workflow phase. The parent phase retained its terminal result tool while the nested child did not expose it.
- Workflow runtime dependency resolution is exactly the pinned `yaml@2.9.0`; no runtime import crosses between the independently deployable workflow and Subagent directories.
- `npm pack` is not the documented deployment path for the private, versionless workflow directory. A clean `npm ci` was not run because this read-only phase forbids installing dependencies; lock-installed resolution, full tests, builds, and real Pi loading all passed.
- Temporary build and loading roots were cleaned. Test-created module links were removed by the checked-in script traps.

## Verified Defects

None.

## Environment Blockers

None prevented critical in-repository verification. Bun, Pi, the pinned workflow dependency, Linux process-isolation facilities, and descriptor-relative filesystem support were available.

The external workflow configurator referenced by `extensions/workflow/AUDIT.md` is not in this repository. Its parity/regeneration remains a separate conditional deployment gate if that sidecar is deployed; repository documentation correctly marks it unverified.

## Untested or Partially Tested Risks

- A clean-copy `npm ci` was not performed because verification is prohibited from installing dependencies. Existing lock-based resolution, builds, full tests, and real loading passed.
- External configurator parity could not be tested because its source is absent.
- Manual TUI focus, width, IME, and accessibility interaction was not exercised; checked-in render/headless tests passed.
- Non-Linux descriptor behavior, PID-reuse lock behavior, literal power-loss/fsync behavior, and exhaustive retention limits were not independently exercised.
- The live probe verified one nested delegate and trace linkage, not an additional sub-subagent or a paid multi-phase provider run. Deterministic suites cover the broader nested and workflow state-machine paths.

## Required Re-verification

No implementation fix is required for the tested scope.

Before deployment:

1. Rerun all five authoritative scripts, both builds, and `npm ls --prefix extensions/workflow --omit=dev` on the deployment host.
2. Run a clean lockfile installation in an isolated release copy when dependency installation is permitted.
3. Regenerate and test the external configurator schema separately if that sidecar is part of deployment.
4. Run `/reload` in any Pi process that loaded the extension before this implementation.
