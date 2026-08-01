# Development Report

## Status

**COMPLETE.** The verified testing failures were remediated, independently re-verified, and all developer-side release checks passed. The repository is ready to transition directly to independent testing.

## Entry Reason

The user requested a direct transition to testing. Current `docs/reports/testing.md` nevertheless contained three authoritative blocking findings (VF-015 through VF-017), so this development entry remediated only those verified defects before transition. The earlier review findings were already addressed at current HEAD.

## Implemented Acceptance Criteria

- Workflow checkpoint reads now reject illegal workflow, phase, and attempt statuses/cursors.
- Hash-valid result/output artifacts are validated for protocol version, owning phase, attempt number, and required payload shape before resume can acquire a lock or mutate state.
- Rejected checkpoints and artifacts remain unchanged as evidence.
- Workflow lock acquisition uses private descriptor-anchored owner and recovery leases with complete owner validation, conservative same-host/dead-PID/stale-age proof, serialized recovery, and inode identity verification.
- Concurrent stale recovery produces one owner; live, young, remote-host, malformed, or replaced leases fail closed.
- Acquisition-lease cleanup failure after durable lock creation cannot hide the caller's ownership token; release retries token-matched cleanup.
- Empty persistent acquisition directories do not incorrectly exempt terminal runs from retention.
- All five authoritative test/typecheck runners strip inherited `PI_EXECUTION_CONTEXT`, every `PI_WORKFLOW_*`, and every `PI_SUBAGENT_*` control before loading extension or test code.
- Runner regressions verify the sanitized environment while permitting individual tests to add explicit fixture contexts after startup.

## Files Changed

- `extensions/workflow/persistence.ts` — strict persisted-state/artifact validation and crash-safe acquisition/recovery leases.
- `extensions/workflow/tests/persistence-selection.test.ts` — invalid enum/artifact, no-mutation, stale/live/remote/malformed lease, exclusivity, cleanup retry, and retention regressions.
- `extensions/workflow/tests/run-tests.sh`
- `extensions/workflow/tests/run-typecheck.sh`
- `extensions/workflow/tests/runner-environment.test.ts` (new)
- `extensions/subagents/tests/run-tests.sh`
- `extensions/subagents/tests/run-typecheck.sh`
- `extensions/subagents/tests/run-nested-env-regression.sh`
- `extensions/subagents/tests/runner-environment.test.ts`
- `docs/reports/development.md` — this report.

## Subagents Used and Workstream Ownership

All agents used `openai-codex/gpt-5.6-terra` with medium thinking.

| Agent | Role and scope | Result | Affected files |
|---|---|---|---|
| `/root/investigate_current_state` | Read-only plan/current-state investigation | Confirmed VF-015–VF-017 remained and identified exact workstreams | None |
| `/root/fix_workflow_persistence` | Initial VF-015/VF-016 implementation | Added strict validation and first guard recovery implementation; focused checks passed | Workflow persistence and persistence tests |
| `/root/isolate_test_controls` | VF-017 implementation | Sanitized all five runners and added environment regressions | Subagent/workflow test runners and environment tests |
| `/root/verify_remediation` | Independent read-only verification | Passed VF-015/VF-017; found an unsafe replacement/cleanup race in the first VF-016 fix | None |
| `/root/investigate_guard_race` | Focused read-only race investigation | Produced identity-checked persistent lease design and exact acceptance criteria | None |
| `/root/fix_guard_race` | Focused VF-016 remediation | Implemented serialized, identity-checked leases and cleanup-safe ownership | Workflow persistence and persistence tests |
| `/root/reverify_guard_and_full_diff` | Final independent read-only verification | PASS; two-process stale recovery produced exactly one owner | None |

No required agent remains running or failed without handling.

## Key Design and Dependency Decisions

- Extended the existing workflow persistence and lock authority rather than introducing a second runner or lock manager.
- Kept acquisition evidence in a persistent private `lock.acquire` directory; exclusive owner/recovery lease files, not directory replacement, define ownership.
- Used existing descriptor-relative/no-follow helpers and Node built-ins only. No dependency, manifest, or lockfile changes were needed.
- Test runner sanitization occurs at process boundaries; tests may still establish explicit isolated fixture contexts afterward.
- All authoritative scripts were run sequentially because they deliberately guard temporary `node_modules` symlinks against concurrent use.

## Tests and Checks Run

Final current-tree checks all passed:

- `extensions/subagents/tests/run-typecheck.sh` — exit 0.
- `extensions/subagents/tests/run-tests.sh` — **274 passed, 0 failed**, 18,571 assertions.
- `extensions/subagents/tests/run-nested-env-regression.sh` — **20 passed, 0 failed**, 10,123 assertions.
- `extensions/workflow/tests/run-typecheck.sh` — exit 0.
- `extensions/workflow/tests/run-tests.sh` — **65 passed, 0 failed**, 242 assertions.
- `bun build extensions/subagents/index.ts --target=node --packages=external --outfile=/tmp/subagents-build.js` — exit 0; temporary bundle removed.
- `bun build extensions/workflow/index.ts --target=node --packages=external --outfile=/tmp/workflow-build.js` — exit 0; temporary bundle removed.
- `npm ls --prefix extensions/workflow --omit=dev` — exit 0; only `yaml@2.9.0`.
- `git diff --check` and `git diff --cached --check` — exit 0.
- Independent isolated two-process stale-lease probe — exactly one acquisition succeeded; the contender refused as already owned, with one durable owner and preserved stale evidence.
- Final residue inspection found no build bundles, test `node_modules` links, or repository lock-acquisition artifacts.

Bun 1.3.14 was supplied with `npx --yes -p bun`; `PI_CODING_AGENT_MODULE_DIR` used the installed NVM Pi package. No repository dependency was installed.

## Existing User Changes Preserved

- The working tree was clean at entry; the branch was already three commits ahead of its remote.
- Pre-existing baseline-range changes to `.gitignore` and `LICENSE` were not modified or reverted.
- No reset, checkout, commit, branch, worktree, dependency installation, or destructive Git operation was used.
- The ignored workflow dependency installation was not changed.

## Verified Testing Findings Addressed

- **VF-015:** strict checkpoint enum/state validation and artifact envelope ownership/shape checks now fail closed without mutation.
- **VF-016:** acquisition guards are recoverable after a proven dead stale owner while retaining exclusivity, replacement identity safety, and reachable durable ownership.
- **VF-017:** authoritative runners cannot attach fake fixtures to an invoking live workflow/subagent trace.

## Verified Review Findings Addressed

The current source already contained the prior CR-001 through CR-012 remediation documented by the preceding development report. This entry preserved those changes. The new VF-015/VF-016 corrections strengthen CR-001/CR-004 persistence guarantees; VF-017 closes the remaining trace-residue failure.

## Deviations From Plan

- No functional deviation from `docs/plan.md`.
- The user-requested immediate testing transition was delayed only long enough to remediate the authoritative testing failures; transitioning with those known blockers would have violated the plan acceptance criteria.
- No external workflow configurator work was attempted because its source remains outside this repository and outside scope.

## Remaining Risks and Independent Checks Needed

- Independent testing should rerun its exact VF-015/VF-016/VF-017 adversarial probes, including a fresh structured workflow trace count before and after all five scripts.
- Literal power-loss/fsync behavior, PID reuse, and non-Linux descriptor behavior remain platform-level risks identified by the plan.
- External configurator schema parity remains a separate deployment gate when that sidecar is deployed.

## Blockers

None.
