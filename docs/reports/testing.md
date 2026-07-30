# Independent Testing Report

## Overall Status

**FAIL.** The two previously reported workflow defects are fixed: descriptor-anchored persistence rejects intermediate symlinks/replacement races, and hash-pinned raw/validated artifacts resume without another child prompt. All authoritative focused suites, typechecks, builds, dependency checks, and real Pi loading smokes pass.

Three additional acceptance defects were independently reproduced:

- VF-016: the subagent execution-context parser accepts a lexically contained Skill-scope path whose intermediate directory is a symlink outside the trace root.
- VF-017: loaded-Skill verification accepts a selected Skill when Pi command metadata omits the loaded path, so exact path identity is not proven fail-closed.
- VF-018: successful workflow checkpoints omit requested/effective model, thinking, and Skill-selection metadata from phase attempts.

## Tested Revision and Diff Scope

- Repository root: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`
- Branch/revision: `feature-1` at `b1228198dbf0a10eda432d7b5a8e9c7674312fc7`
- Scope before this report update: 42 staged files, 2,302 additions, 155 deletions, and no unstaged files.
- Basis read: `docs/plan.md`, `docs/reports/development.md`, the prior testing report, `extensions/README.md`, both affected extension READMEs, workflow deployment/package/lock files, checked-in test scripts, staged/unstaged diffs, and relevant implementation/tests.
- No root instruction file or CI workflow was present. Commands came from the plan, checked-in scripts, package manifest, and extension documentation.
- Runtime: Node 22.23.1, npm 10.9.8, Pi CLI 0.83.0, disposable Bun 1.3.14 via `npx`.
- Verification did not edit source, tests, manifests, lockfiles, snapshots, or dependencies. Temporary outputs and HOME/state directories were removed.

## Requirement-to-Check Matrix

| Acceptance requirement | Evidence | Result |
|---|---|---|
| Existing calls/YAML remain valid | VF-007, VF-010 | PASS |
| Optional exact model/thinking, inheritance, and startup checks | VF-006 through VF-010 | PASS for covered paths |
| Automatic/explicit minimal Skill selection and native loading | VF-007, VF-010, VF-015 | **FAIL** for missing-path fail-closed verification (VF-017) |
| Nested trust/path/capability envelope | VF-008, VF-016 | **FAIL** for intermediate-symlink scope path (VF-016) |
| Persistent-agent follow-up reload, lifecycle, races, cleanup | VF-007, VF-008 | PASS |
| Strict workflow defaults/phase precedence and shipped YAML | VF-010 | PASS for checked schema/runtime paths |
| Private descriptor-anchored workflow persistence | VF-005, VF-010 | PASS; previous VF-014 remediation verified |
| Hash-pinned raw/validated artifacts and validation-only resume | VF-005, VF-010 | PASS; previous VF-015 remediation verified |
| Durable attempts retain requested/effective configuration and Skill selection | VF-018 | **FAIL** |
| Resume/from-phase attempt history, locking, integrity rejection | VF-005, VF-010 | PASS for covered paths |
| Runs/inspect/resume registration and real entry-point loading | VF-010, VF-013 | PASS for loading and focused contracts |
| Builds, dependency boundary, portable fixtures, no cross-package runtime imports | VF-002, VF-004, VF-011, VF-012, VF-019 | PASS |
| Cleanup/no generated residue | VF-020 | PASS |

## Commands and Results

All commands ran from the repository root unless stated otherwise.

- **VF-001 — PASS (basis/status inspection).** `pwd; git rev-parse --show-toplevel; git status --short --branch; git diff --stat; git diff --cached --stat; git diff --name-status; git diff --cached --name-status` exited 0. Decisive output: repository root matched the working directory; 42 staged files and no unstaged diff.
- **VF-002 — PASS (format and boundary check).** `git diff --cached --check; git diff --check; <cross-extension import grep>` exited 0. Both diff checks were silent and no workflow↔subagents runtime import was found.
- **VF-003 — PASS (toolchain/dependency baseline).** `node --version; npm --version; pi --version; npm ls --prefix extensions/workflow --omit=dev` exited 0. Output: Node 22.23.1, npm 10.9.8, Pi 0.83.0, and only `yaml@2.9.0`.
- **VF-004 — PASS (generated dependency baseline).** Inspected `extensions/subagents/node_modules`, `extensions/workflow/node_modules`, and workflow package directories. Subagents had no `node_modules`; workflow had its lock-installed `yaml` and empty temporary-link namespaces.
- **VF-005 — PASS (focused remediation tests).** `PI_CODING_AGENT_MODULE_DIR=/home/mohmm/.nvm/versions/node/v22.23.1/lib/node_modules/@earendil-works/pi-coding-agent npx --yes -p bun -c 'extensions/workflow/tests/run-tests.sh extensions/workflow/tests/persistence-selection.test.ts extensions/workflow/tests/runner.test.ts'` exited 0: **22 passed, 0 failed**. Decisive cases rejected intermediate symlinks, remained anchored across ancestor replacement, rejected artifact tampering, and resumed raw/validated crash boundaries with no new client.
- **VF-006 — PASS (subagents typecheck).** Same environment with `extensions/subagents/tests/run-typecheck.sh` exited 0 with no diagnostics.
- **VF-007 — PASS (subagents suite).** Same environment with `extensions/subagents/tests/run-tests.sh` exited 0: **269 passed, 0 failed**, 24 files.
- **VF-008 — PASS (nested environment regression).** Same environment with `extensions/subagents/tests/run-nested-env-regression.sh` exited 0: **20 passed, 0 failed**.
- **VF-009 — PASS (workflow typecheck).** Same environment with `extensions/workflow/tests/run-typecheck.sh` exited 0 with no diagnostics.
- **VF-010 — PASS (workflow suite).** Same environment with `extensions/workflow/tests/run-tests.sh` exited 0: **52 passed, 0 failed**, 5 files.
- **VF-011 — PASS (subagents build).** `npx --yes -p bun -c 'bun build extensions/subagents/index.ts --target=node --packages=external --outfile=<mktemp>'` exited 0: 50 modules, 497,455 bytes. Trap removed the bundle.
- **VF-012 — PASS (workflow build).** Equivalent documented build for `extensions/workflow/index.ts` exited 0: 9 modules, 145,404 bytes. Trap removed the bundle.
- **VF-013 — PASS (real Pi extension loading).** With a disposable HOME and inherited workflow/subagent controls removed, `printf <get_commands> | PI_OFFLINE=1 timeout 30 pi --mode rpc --no-session --no-skills --no-extensions -e <entry>` exited 0 for both entries. Workflow registered `workflow`; subagents registered `agents` and `subagent-enter`.
- **VF-014 — PASS (real Pi Skill metadata smoke).** Loaded a disposable local Skill through real Pi RPC with `--no-skills --skill <temporary SKILL.md>` and requested `get_commands`. Exit 0; Pi 0.83.0 returned `source:"skill"` and exact `sourceInfo.path`, scope, source, origin, and base directory.
- **VF-015 — PASS (package/docs fixture audit).** Grep found no stale `EXAMPLE.*` or `/home/h4ni0` references in affected tests, no cross-extension runtime imports, and package/lock dependencies both pinned only `yaml@2.9.0`.
- **VF-016 — FAIL (execution-context path containment).** The disposable Bun reproduction described below exited 0 and printed `accepted:true` while `realPath` was outside `traceRoot`.
- **VF-017 — FAIL (loaded-Skill path verification).** `bun -e 'import { assertLoadedSkills } ...; assertLoadedSkills(selection,[{name:"typescript",source:"skill"}])'` exited 0 and printed `accepted:true` despite no loaded path metadata.
- **VF-018 — FAIL (workflow configuration persistence).** A disposable fake-transport runner executed a workflow with `defaults.thinking: high` and `skills: []`, then inspected its durable checkpoint. Exit 0 and successful workflow, but the attempt keys were only `attempt,cursor,endedAt,output,outputArtifact,resultArtifact,startedAt,status`; requested/effective thinking and Skill selection were absent.
- **VF-019 — PASS (revision/diff accounting).** `git rev-parse HEAD; git diff --cached --numstat; git diff --numstat` exited 0 and confirmed revision/scope stated above.
- **VF-020 — PASS (cleanup audit).** `git status --short --branch; find <test link namespaces> -type l; find /tmp <bundle patterns>; find extensions -type d -name lock; pgrep -P $$ -a` exited 0. No generated test symlinks, temporary bundles, repository locks, or surviving direct child processes were found.

## Runtime and Packaging Verification

- Both documented extension entry points bundled successfully with external packages.
- Real Pi 0.83.0 loaded both staged extensions without a provider prompt or paid call.
- Real Pi confirmed the expected loaded-Skill command metadata shape, including an exact path (VF-014), but the extension still does not fail closed if that path is absent (VF-017).
- Workflow resolves its sole production dependency, `yaml@2.9.0`; package and lock pins match.
- No runtime import crosses between the independently deployable workflow and subagents directories.
- `npm pack` is not applicable because the workflow package is private and documents directory-plus-lockfile deployment. A clean install was not performed because this verification phase is prohibited from installing dependencies; the existing lock-installed dependency was inspected instead.

## Verified Defects

### VF-016 — Intermediate Skill-scope symlink escapes the trace root

- **Result:** FAIL
- **Severity:** HIGH
- **Category:** security / execution-context path containment
- **Affected file/component:** `extensions/subagents/runtime/execution-context.ts` (`parseExecutionContext`)
- **Exact command/reproduction:** Create temporary sibling `trace` and `outside` directories; symlink `trace/phases` to `outside`; place a valid version-1 `skill-scope.json` under `outside/x/attempt-1`; construct an envelope whose lexical `skillScope.path` is `trace/phases/x/attempt-1/skill-scope.json` and whose SHA-256 matches the outside file; call `parseExecutionContext(JSON.stringify(envelope))` through Bun.
- **Expected result:** Reject because every component of the trace/scope path must be a non-symlink directory/file contained beneath the private trace root.
- **Actual result:** The parser returns the envelope. Reproduction output showed `accepted:true`, a lexical path under `trace`, and a real path under sibling `outside`.
- **Evidence:** `contained()` checks lexical `path.resolve` containment and `lstatSync` checks only the final scope file; intermediate symlinks are followed.
- **Likely ownership:** implementation
- **Required fix:** Open/validate the trace root and every scope-path component with no-follow descriptor-relative traversal, then read and hash the scope through the anchored descriptor. Validate source/path metadata before admitting the inherited scope.
- **Exact re-verification:** Rerun the VF-016 reproduction and require rejection; add intermediate-symlink and deterministic replacement-race tests for every scope component, then rerun subagents typecheck, full suite, and nested regression.

### VF-017 — Loaded-Skill verification does not require exact path evidence

- **Result:** FAIL
- **Severity:** MEDIUM
- **Category:** security / startup capability verification
- **Affected file/component:** `extensions/subagents/skill-selector.ts` and duplicate `extensions/workflow/skill-selector.ts` (`assertLoadedSkills`)
- **Exact command/reproduction:** Call `assertLoadedSkills` with one selected Skill at `/trusted/typescript/SKILL.md` and one loaded command `{name:"typescript", source:"skill"}` lacking `sourceInfo.path`.
- **Expected result:** Fail closed because the child’s loaded Skill path cannot be proven equal to the selected trusted real path.
- **Actual result:** The function returns successfully (`accepted:true`). It compares paths only when `sourceInfo.path` is truthy.
- **Evidence:** VF-014 confirms current Pi supplies a path in normal operation, but VF-017 proves malformed/incompatible command metadata bypasses exact path identity instead of producing the required compatibility error.
- **Likely ownership:** implementation
- **Required fix:** Require a non-empty absolute loaded path for every selected Skill, compare canonical/no-symlink file identity, reject duplicate/ambiguous loaded commands, and reject any missing or malformed metadata.
- **Exact re-verification:** Rerun VF-017 and require a clear missing-path error; add missing, relative, symlinked, mismatched, duplicate, and extra loaded-Skill cases to both selector suites; rerun both complete suites and real Pi metadata smoke.

### VF-018 — Workflow attempts omit requested/effective configuration and Skill selection

- **Result:** FAIL
- **Severity:** HIGH
- **Category:** persistence / retry state consistency / traceability
- **Affected file/component:** `extensions/workflow/schema.ts` (`PhaseAttempt`), `extensions/workflow/runner.ts`, phase `node.json` manifests
- **Exact command/reproduction:** Run `WorkflowRunner` with a disposable state root/fake transport, workflow defaults `{thinking:"high", skills:[]}`, and a child state reporting `thinkingLevel:"high"`; after success call `inspectRun(runId)` and inspect the phase attempt.
- **Expected result:** The immutable attempt/checkpoint and phase trace manifest record requested and verified effective model/thinking, explicit/automatic Skill selection, selected paths/IDs, reasons/version, and catalog fingerprint.
- **Actual result:** The successful attempt contains only lifecycle/output fields. Reproduction output reported `hasRequestedThinking:false`, `hasEffectiveThinking:false`, and `hasSkillSelection:false`; `PhaseAttempt` declares no configuration fields, and phase `node.json` contains only the execution envelope.
- **Evidence:** VF-018 completed successfully and printed the durable attempt keys. Source inspection confirms configuration and selection are local variables in `runPhase` and are never assigned to the attempt/checkpoint.
- **Likely ownership:** implementation
- **Required fix:** Extend field-absent-compatible attempt/checkpoint and node-manifest schemas; persist requested/intended/effective model/thinking, explicit inputs, selected/verified Skills, reasons/version/fingerprint, and relevant tool scope before prompting. On retry/resume, verify/reuse immutable prior selection according to the plan and record any permitted reselection.
- **Exact re-verification:** Rerun VF-018 and require complete requested/effective metadata; add checkpoint round-trip, raw/validated crash-resume, retry with unchanged/changed catalog fingerprint, and inspect-output tests proving immutable attempt configuration.

## Environment Blockers

No unresolved environment blocker affected the in-repository checks. Descriptor-relative `/proc/self/fd` support, Bun, Pi, and the pinned workflow dependency were available.

The external workflow configurator referenced by `extensions/workflow/AUDIT.md` is not present in this repository. Its schema parity remains a separate deployment gate if that sidecar is deployed; it does not explain or block the verified source defects above.

## Untested or Partially Tested Risks

- A provider-backed workflow → phase → agent → nested-agent execution was not performed; the plan avoids paid-model test dependencies. Fake transports and real no-prompt Pi loading cover local executable surfaces.
- Cross-platform `/dev/fd` behavior was not testable on this Linux host; only `/proc/self/fd` was exercised.
- Retention policy, PID reuse, stale-lock recovery, and every persistence fault boundary are not comprehensively covered by the 52-test workflow suite.
- The workflow checkpoint writer has no explicit write-side size rejection; only read-side limits were observed. Large multi-phase checkpoint behavior remains partially tested.
- The private package has no publication artifact, so pack/install-content checks were not applicable; a deployment clean install was not performed under the read-only/no-install verification constraint.

## Required Re-verification

1. Fix VF-016 with component-wise anchored scope validation and adversarial symlink/replacement-race tests.
2. Fix VF-017 in both package-local selectors and prove missing/malformed/mismatched loaded-path metadata fails before prompting.
3. Fix VF-018 by persisting and rendering immutable per-attempt requested/effective configuration and verified Skill-selection metadata, including retry/resume behavior.
4. Rerun all five checked-in focused scripts, both documented builds, `npm ls`, diff checks, both real Pi extension-loading smokes, and the real Skill metadata smoke.
5. Repeat crash/resume, tamper, concurrent lock, nested trace, and cleanup checks with temporary state roots; require no child process, lock, temp file, or escaped artifact.
6. Complete the external configurator parity gate separately if that sidecar is part of deployment.
