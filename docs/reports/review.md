# Independent Review Report

## Overall Status

**FAIL.** The implementation range is identifiable and reviewable, but nine verified **HIGH** findings remain. They affect workflow lock exclusivity, resume correctness, definition/checkpoint integrity, persistent-agent Skill reconfiguration, nested Skill selection, restored history, trace inspection, and workflow provider compatibility. Three additional **MEDIUM** security/lifecycle findings are non-blocking.

## Reviewed Diff and Context

- Repository root: `/home/mohmm/.pi/agent/git/github.com/h4ni0/pi`.
- Applicable repository instruction: `APPEND_SYSTEM.md`.
- Plan baseline: `b1228198dbf0a10eda432d7b5a8e9c7674312fc7`.
- Reviewed implementation revision: `653eb6a4494d49bc3a82e6a38e37601e117b531d` (`feature-1`, matching `origin/feature-1`).
- Reviewed implementation range: `b122819..HEAD` — 45 files, 2,733 insertions, 182 deletions, centered on `extensions/subagents/**` and `extensions/workflow/**`.
- Working tree during review: no staged changes; `docs/reports/testing.md` was pre-existing and unstaged. This report is the only review-created file.
- Evidence read: `docs/plan.md`, `docs/reports/development.md`, `docs/reports/testing.md`, changed source/tests/docs, package metadata, surrounding broker/RPC/state code, staged and unstaged diffs, and commit-range history.
- Independent checks run: `git diff --check`, `git diff --cached --check`, implementation range/name inspection, cross-package runtime-import inspection, and `npm ls --prefix extensions/workflow --omit=dev` (resolved only `yaml@2.9.0`). The previously recorded full suites and live probe were treated as supporting evidence, not as a substitute for source review.

## Acceptance-Criteria Coverage

| Acceptance area | Review result |
|---|---|
| Optional canonical model/thinking and explicit/automatic Skills | Substantially implemented, including pre-prompt effective-state and loaded-Skill checks. |
| Legacy calls/YAML and workflow defaults/phase precedence | Covered by current schema/contracts and reported passing tests. |
| Durable workflow checkpoints, artifacts, events, and resume | **Not met:** CR-001 through CR-004. |
| Safe persistent-agent changed-domain follow-up | **Not met:** CR-005. |
| Independent nested selection within inherited maximum Skill scope | **Not met:** CR-006. |
| Requested/effective configuration retained through history | **Not met:** CR-007. |
| Restart-safe workflow/phase/subagent/sub-subagent inspection | **Not met:** CR-008. |
| Environment hardening without breaking supported providers | **Not met:** CR-009. |
| Bounded/private no-symlink event and inspection paths | Partially met; CR-010 and CR-011 remain. |
| Completed-run retention | Not implemented; CR-012. |
| Package boundary and Pi API compatibility | Runtime imports remain package-local; current reports show Pi 0.83.0 loading and pinned `yaml@2.9.0` resolution. |

## Verified Blocking Findings

### CR-001 — HIGH — Concurrency / stale workflow lock ownership

- **Affected:** `extensions/workflow/persistence.ts:247-269`, `acquireRunLock`.
- **Evidence and failure scenario:** stale recovery reads `lock/owner.json`, decides it is stale, renames `lock`, and creates a replacement without serializing recovery or proving that the directory being renamed is the one whose owner was read. Two processes can both read the old stale owner; process A can replace the lock, then process B can rename A's new live lock and create another. Both calls can return successfully with different tokens. Owner fields are also not type/range validated, so same-host values such as a nonnumeric PID/creation time are treated as dead and old enough.
- **Impact:** two resumptions can execute the same phase concurrently, duplicating external side effects despite the ownership-lock contract.
- **Why guards/tests do not prevent it:** token checking protects release only; it does not prevent dual acquisition. `persistence-selection.test.ts:60-64` covers sequential rejection of a live lock, not concurrent stale recovery or malformed owner metadata.
- **Required fix:** make stale recovery an exclusive compare-and-replace transaction, validate the complete owner schema, and fail closed on malformed state. A recovery claimant must prove the current lock identity still matches the inspected stale lock before replacement and must never rename a newly created live lock.
- **Required verification:** synchronize two independent contenders after stale-owner inspection and require exactly one acquisition; add malformed-owner, replacement-between-read-and-rename, live-owner, token-safe-release, and preserved-stale-evidence tests.

### CR-002 — HIGH — Resume correctness / older loop attempt is reused after a newer failure

- **Affected:** `extensions/workflow/runner.ts:507-515` (`resume`) and `673-688` (`executeWorkflow`).
- **Evidence and failure scenario:** both paths reverse all attempts and select the first attempt with a durable raw/validated artifact. If a loop completes attempt 1, revisits the same phase, and attempt 2 fails before raw completion, the search skips failed attempt 2 and selects successful attempt 1. Resume then bypasses retry acknowledgement and routes from stale output rather than retrying the latest phase visit.
- **Impact:** the resumed workflow can produce the wrong result and route, while bypassing the explicit at-least-once side-effect acknowledgement required for the failed latest attempt.
- **Why guards/tests do not prevent it:** artifact hashes prove the old artifact is intact, not that it belongs to the resumable attempt. Existing durable-boundary tests use a single attempt; the loop-plus-latest-failure case is absent.
- **Required fix:** derive resumability exclusively from the latest non-superseded attempt for the current phase visit. An older completed attempt must remain immutable history and must never satisfy a later failed attempt's resume gate.
- **Required verification:** complete a phase once, loop back, fail attempt 2 before `raw-complete`, and verify resume without retry acknowledgement refuses; acknowledged retry must create attempt 3 and must not reuse attempt 1 output.

### CR-003 — HIGH — Definition integrity / semantic hash collisions

- **Affected:** `extensions/workflow/persistence.ts:34-41`, `stable` and `definitionHash`.
- **Evidence and failure scenario:** `stable` recursively removes every object key named `path` or `source`, although only the derived top-level `WorkflowDefinition.path` and `.source` should be excluded. Valid nested semantics can use those names, including `output.data.fields.path`/`source` and object-valued routing conditions. Changing those contracts can leave the definition hash unchanged.
- **Impact:** resume can accept a semantically changed workflow and validate or route durable output under a different contract, defeating the definition-identity gate.
- **Why guards/tests do not prevent it:** exact `definitionPath` comparison does not detect edits to the same file. The hash test only round-trips one simple definition and has no collision fixture for nested `path`/`source` fields.
- **Required fix:** omit only explicitly derived top-level provenance fields, then canonicalize every remaining semantic key recursively without name-based deletion.
- **Required verification:** otherwise-identical workflows that differ in a structured `path`/`source` data field or nested routing object must produce different hashes; top-level file location/source changes alone should retain the intended normalization behavior.

### CR-004 — HIGH — Checkpoint integrity / corrupt cursor can become false success

- **Affected:** `extensions/workflow/persistence.ts:214-230`, `readCheckpoint`; `extensions/workflow/runner.ts:503-515` and `673-736`.
- **Evidence and failure scenario:** checkpoint reading validates basic run identity and artifact references but not workflow phase IDs, cursor/status consistency, attempt monotonicity, or `currentPhaseId`. A failed checkpoint with `currentPhaseId: "missing"` passes reading. With retry acknowledgement, `executeWorkflow` resolves no phase, skips the loop, and marks the run succeeded.
- **Impact:** semantically corrupt durable state is silently overwritten as a successful run without executing a phase.
- **Why guards/tests do not prevent it:** artifact hash/path checks do not validate the state machine. Tests cover malformed artifacts and JSON/protocol failures, not structurally inconsistent but parseable checkpoints.
- **Required fix:** validate checkpoints against the current definition before mutation: known unique phase IDs, valid current phase, legal phase/attempt statuses and cursors, monotonic attempts/transitions, and consistent artifact/cursor relationships. Preserve and report invalid checkpoints without rewriting them.
- **Required verification:** test unknown/duplicate phases, unknown current phase, impossible statuses/cursors, nonmonotonic attempts/transitions, and mismatched artifact ownership; every case must fail closed and leave the checkpoint unchanged.

### CR-005 — HIGH — Persistent-agent lifecycle / Skill metadata commits before reload succeeds

- **Affected:** `extensions/subagents/runtime/collaboration-manager.ts:226-252`, `prepare_followup`; `extensions/subagents/runtime/root-tree-broker.ts:2145-2161`, `activateMailboxTarget`.
- **Evidence and failure scenario:** `prepare_followup` immediately replaces `record.skillSelection`, clears `effectiveSkills`, emits an event, writes metadata, and persists before the broker unload/reload starts. Cancellation, event-log failure, unload failure, or a race after preparation can leave the original child resident with its old Skills while the manager records the new selection. A later identical follow-up compares against the already-updated metadata, returns no reconfiguration request, and delivers to the old child.
- **Impact:** actual child capabilities diverge from persisted/inspected effective configuration, violating the safe idle-reconfiguration contract.
- **Why guards/tests do not prevent it:** broker effect rollback restores broker state only; it does not restore manager metadata. `mailbox-routing.test.ts:87-126` verifies successful ordering with a fake preparation response, not manager mutation rollback or cancellation/failure boundaries.
- **Required fix:** make preparation non-mutating or transactional. Stage the proposed selection under an operation token, commit it only after successful reload and post-start Skill verification, and restore the prior selection/effective set on every failure or cancellation. Diagnostic event failure must not own lifecycle state.
- **Required verification:** inject failure/cancellation after preparation, during event logging, before/during unload, and during reload; retrying the same task must either retain the old metadata or perform and verify a reload before delivery.

### CR-006 — HIGH — Capability scope / nested agents cannot select independently from the inherited maximum

- **Affected:** `extensions/subagents/extension.ts:220-224`; `extensions/subagents/runtime/collaboration-manager.ts:241, 756, 1168, 1471-1475`; `extensions/subagents/runtime/execution-context.ts:85-124`; `extensions/workflow/runner.ts:903-910` and `extensions/workflow/execution-context.ts:24-50`.
- **Evidence and failure scenario:** the execution-context parser verifies the hash-pinned scope file but never exposes or consumes its Skill catalog. Every nested selection uses `state.trustedSkills`, populated from the current child process's loaded `systemPromptOptions.skills`. Because children start with `--no-skills` plus only the parent's selected subset, an automatic parent that loaded `docs` cannot later spawn a nested TypeScript worker from the broader admitted `docs` + `typescript` maximum. The newly written child scope is also built from the selected subset, further narrowing descendants.
- **Impact:** the required independent nested selection and cross-extension workflow-phase-to-subagent behavior fails for changed-domain nested tasks; explicit selection of an allowed-but-not-currently-loaded Skill is reported unknown/untrusted.
- **Why guards/tests do not prevent it:** hash validation prevents expansion but does not provide the permitted catalog to the selector. Current tests validate envelope/hash mechanics and direct selection separately; there is no deterministic workflow → phase → subagent → sub-subagent selection contract test.
- **Required fix:** parse and validate the inherited metadata-only scope into the nested selector's maximum catalog, intersect it with Pi-admitted trust, and write that maximum (not merely the currently selected subset) into descendant scope metadata while still loading only each node's selected subset.
- **Required verification:** with two admitted Skills, make a phase/parent automatically load one and a nested changed-domain task select the other; prove grandchild expansion beyond the inherited maximum is rejected and no filesystem scanning occurs.

### CR-007 — HIGH — Persistence compatibility / restored Subagent history loses configuration

- **Affected:** `extensions/subagents/types.ts:319-336`, `AgentSnapshot`; `extensions/subagents/runtime/collaboration-manager.ts:717-739`, `2435-2455`, and `2664-2674`; `extensions/subagents/runtime/turn-controller.ts:140-188`.
- **Evidence and failure scenario:** version-3 `agent.json` records requested/effective model, thinking, Skills, and trace fields, but session snapshots remain version 2 and `AgentSnapshot` contains none of them. `restoreHistorical` reconstructs UI records only from those sparse snapshots, so a restarted session loses the configuration and lineage shown by `/agents` history.
- **Impact:** the explicit acceptance criterion to retain requested/effective values through supported history paths is unmet; post-restart inspection can misrepresent how a historical child ran.
- **Why guards/tests do not prevent it:** lazy reload in the same runtime retains the full in-memory record, but restart restoration does not read it. History tests intentionally construct the old sparse shape and never assert override/Skill/trace round trips.
- **Required fix:** add optional version-3 snapshot fields and restore them into historical records while preserving version-2 field-absent compatibility; alternatively, safely hydrate from the contained version-3 manifest with equivalent bounds and no-symlink checks.
- **Required verification:** persist an agent with explicit model/thinking/Skills and trace metadata, start a fresh manager/session restore, and assert `/agents` history and details retain the exact requested/effective values; retain old snapshot compatibility tests.

### CR-008 — HIGH — Trace contract / inspection cannot navigate nested agents after restart

- **Affected:** `extensions/workflow/runner.ts:408-473`, `persistTraceManifests`; `extensions/workflow/index.ts:417-430`, `/workflow inspect`; `extensions/subagents/runtime/execution-context.ts:130-165`, `inspectAgentManifest`.
- **Evidence and failure scenario:** the workflow root manifest lists only phase-attempt children, and `/workflow inspect` renders only checkpoint attempts. Subagent nodes are written separately under `<run>/agents/<id>/node.json`, but no bounded discovery/merge adds them or their descendants to workflow inspection. `/agents inspect` is rooted at the Subagent session artifact directory and cannot substitute for workflow-tree navigation from a run.
- **Impact:** the required restart-safe parent → workflow → phase → subagent → sub-subagent trace navigation is unavailable through the public inspection surfaces.
- **Why guards/tests do not prevent it:** runner tests assert only phase children in `rootNode.children`; the live test report manually read files rather than exercising the commands. No checked-in cross-extension inspection harness covers nested descendants.
- **Required fix:** add bounded, descriptor-anchored discovery of validated agent node manifests under the run trace root, construct parent/child edges, and expose the complete permitted tree through `/workflow inspect` with stable artifact/session links.
- **Required verification:** create a deterministic workflow phase with a subagent and sub-subagent, restart the runner, and assert command-level inspection navigates every node without reviving handles; add corrupt, oversized, symlink, cycle, and count-bound fixtures.

### CR-009 — HIGH — Backward compatibility / provider credentials cannot be allowlisted

- **Affected:** `extensions/workflow/settings.ts:1-23`, `buildWorkflowChildEnvironment`; `extensions/workflow/runner.ts:906-911`.
- **Evidence and failure scenario:** the baseline runner passed `process.env`; the new hardening removes provider credentials unless named in `additionalAllowlist`. The runner never supplies that argument, no workflow settings loader exposes it, and documentation only says custom providers may require supported credential configuration without defining one. Environment-authenticated custom providers therefore fail in workflow children with no supported migration path.
- **Impact:** previously working workflows can become unusable for custom/env-authenticated providers.
- **Why guards/tests do not prevent it:** `HOME` preserves Pi's built-in auth store but does not help arbitrary provider extensions. Fake-client tests inspect workflow control variables only and do not exercise a configured provider credential or settings precedence.
- **Required fix:** implement the planned trusted workflow settings for an explicit bounded child-environment allowlist, with immutable blocking of loader, broker, workflow, and execution-context controls; document migration and precedence.
- **Required verification:** prove an env-only fake provider fails when unconfigured, succeeds when its credential name is globally allowlisted, cannot be enabled by untrusted project settings, and never receives unrelated secret or blocked loader/control variables.

## Verified Non-Blocking Findings

### CR-010 — MEDIUM — Security / Subagent event log follows symlinks

- **Affected:** `extensions/subagents/runtime/event-log.ts:5-27`, `appendAgentEvent`.
- **Evidence and failure scenario:** `statSync`, `renameSync`, and `appendFileSync` use unanchored paths without `lstat`/`O_NOFOLLOW`. Replacing `events.jsonl` or an intermediate directory with a symlink can redirect lifecycle writes.
- **Impact:** a same-user process can cause the extension to append to or rotate an unintended writable file. The impact is bounded by the documented same-UID threat model, so this is non-blocking.
- **Why guards/tests do not prevent it:** safe atomic helpers protect manifests, not this logger; no event-log symlink/replacement-race test exists.
- **Required fix:** use descriptor-anchored no-follow traversal and append/rotation with regular-file identity checks.
- **Required verification:** symlink and replacement-race fixtures must leave an outside victim unchanged while normal rotation still works.

### CR-011 — MEDIUM — Security / `/agents inspect` follows an intermediate agent-directory symlink

- **Affected:** `extensions/subagents/runtime/execution-context.ts:130-165`, `inspectAgentManifest`.
- **Evidence and failure scenario:** session directories and final `agent.json` entries are checked, but the per-agent directory is not opened component-by-component. `lstatSync(<agent-link>/agent.json)` follows the intermediate link, and lexical containment still passes.
- **Impact:** inspection can read/display a valid-looking versioned manifest outside the configured artifact root. The attacker must control a same-user artifact entry and the target must match the manifest schema, bounding impact.
- **Why guards/tests do not prevent it:** existing tests cover Skill-scope intermediate symlinks, not manifest inspection paths.
- **Required fix:** perform bounded directory-FD traversal with no-follow checks for every component and read the final file from the anchored descriptor.
- **Required verification:** an agent directory symlink to an outside valid manifest must be rejected; normal ID/name/contained absolute references must still work.

### CR-012 — MEDIUM — Lifecycle / completed workflow runs have no retention policy

- **Affected:** `extensions/workflow/settings.ts` (no retention settings), `extensions/workflow/persistence.ts:234-244` (`listCheckpoints` only), and `extensions/workflow/AUDIT.md:68`.
- **Evidence and failure scenario:** run directories, attempts, artifacts, events, and stale-lock archives are never pruned. Listing merely caps visible entries at 500; it does not cap disk use. The audit explicitly states that no configurable retention policy exists, despite the plan's safe default of retained terminal summaries.
- **Impact:** repeated workflow use grows private state indefinitely and can eventually exhaust user storage; older runs can also become invisible while still consuming disk.
- **Why guards/tests do not prevent it:** per-file/event bounds do not bound the number of runs or attempts. There are no retention/exclusion tests.
- **Required fix:** implement bounded terminal-run retention that excludes active, locked, corrupt, and referenced child-session evidence and uses trusted settings with hard clamps.
- **Required verification:** exceed the configured limit and assert only validated unlocked terminal runs are selected; active, corrupt, locked, and child session/artifact authorities must remain untouched.

## Security and Lifecycle Review

Positive evidence includes non-shell RPC spawning, pre-prompt model/thinking and loaded-Skill verification, descriptor-anchored workflow artifact I/O, SHA-256 artifact references, bounded RPC records/stderr, process-group TERM→KILL cleanup, environment control stripping, and the corrected non-inheritance of `workflow_phase_result` into nested agents.

Blocking security/lifecycle risk remains in dual stale-lock acquisition (CR-001), non-transactional Skill reconfiguration (CR-005), and provider migration without a usable allowlist (CR-009). No-follow guarantees remain incomplete for Subagent events and inspection (CR-010/CR-011), and lifecycle storage is unbounded across runs (CR-012).

## Packaging and API Compatibility Review

- `extensions/workflow` still resolves only pinned runtime dependency `yaml@2.9.0`; package and lockfile were unchanged in the implementation range.
- No runtime import crosses between `extensions/workflow` and `extensions/subagents`, preserving standalone directory deployment.
- The testing report records successful focused typechecks/tests, documented builds, Pi 0.83.0 source-entry loading, and a live structured-phase nested delegate. Source review confirms the scoped-tool filter preserves the direct phase tool while excluding it from nested inheritance.
- The environment change is not backward-compatible for env-authenticated custom providers until CR-009 is fixed.
- External configurator parity remains an accurately documented conditional release gate because its source is outside this repository.

## Test Adequacy Review

The reported suites are broad for existing contracts (273 Subagent tests, 55 workflow tests, typechecks, nested environment regression, builds, dependency resolution, and one live probe), but they do not cover the adversarial state combinations that expose the findings above.

Required additions include:

- concurrent stale-lock recovery and malformed owner metadata;
- looped phase with a newer failed attempt and older durable success;
- nested `path`/`source` definition-hash collisions;
- semantic checkpoint corruption and preservation;
- manager-level Skill reconfiguration rollback/cancellation;
- full workflow → phase → subagent → sub-subagent Skill-scope and inspection integration;
- version-3 session-history round trips;
- configured provider environment allowlisting;
- event/inspection intermediate symlink races; and
- terminal-run retention exclusions.

Passing current tests does not invalidate these findings because the missing cases exercise different state transitions and trust boundaries.

## Rejected or Unconfirmed Candidate Findings

- The root `.gitignore` modification and `LICENSE` deletion were not re-raised. The current testing report records an explicit user waiver for prior VF-015, and the development report identifies those changes as pre-existing user work rather than this remediation's implementation scope.
- A deliberately `setsid`-detached process can escape process-group cleanup, but the documented tool/OS boundary is not a sandbox and the plan selected process-group TERM→KILL rather than cgroup containment for workflow phases. This was not accepted as a separate defect.
- External configurator schema parity is unconfirmed, not an in-repository defect; documentation already makes deployment conditional on a separate parity gate.
- Physical checkout modes observed on package files are not Git mode changes and were not accepted as packaging findings.

## Required Fix and Re-review Checklist

1. [ ] CR-001: make stale-lock recovery exclusive and validate lock-owner schema.
2. [ ] CR-002: resume only the latest non-superseded phase attempt.
3. [ ] CR-003: hash all nested workflow semantics.
4. [ ] CR-004: validate checkpoint state-machine structure and preserve corrupt state.
5. [ ] CR-005: make changed-Skill follow-up reconfiguration transactional.
6. [ ] CR-006: consume and enforce the inherited maximum Skill catalog for nested selection.
7. [ ] CR-007: persist/restore version-3 requested/effective history metadata with version-2 compatibility.
8. [ ] CR-008: expose bounded restart-safe nested trace navigation through inspection commands.
9. [ ] CR-009: implement and document trusted workflow child-environment allowlisting.
10. [ ] CR-010/CR-011: anchor Subagent event and inspection paths with no-follow traversal.
11. [ ] CR-012: add safe bounded terminal-run retention.
12. [ ] Add the exact regressions listed in each finding, rerun all five authoritative scripts, both builds, dependency resolution, live extension loading, and a deterministic cross-extension nested trace/Skill test.
13. [ ] Reinspect `b122819..HEAD`, staged/unstaged diffs, generated residue, run locks, and process cleanup before re-review.
