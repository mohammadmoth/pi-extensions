# Implementation Plan

## Task Summary

Upgrade only `extensions/subagents` and `extensions/workflow` by extending their existing managers, broker, RPC clients, schemas, session records, renderers, and persistence paths. The implementation will add explicit model/thinking overrides; automatic, trusted, metadata-only Pi Skill selection with optional explicit compatibility overrides; durable workflow checkpoints and explicit resume/retry; and a versioned trace/event contract linking parent sessions, workflow phases, subagents, and nested subagents. It will preserve existing calls/YAML and avoid Pi Core, a replacement broker, a replacement workflow engine, paid-model test dependencies, or unrelated extension changes.

## Scope

- **In scope — subagents:** optional `model`, `thinking`, and non-required `skills` creation fields for `spawn_agent` and `delegate`; inherited defaults; canonical validation; effective configuration capture; automatic Skill selection; selected-Skill verification; persistent/lazy-reload retention; idle follow-up re-evaluation; nested scope restriction; trace metadata; bounded durable events; `/agents` inspection; tests and `extensions/subagents/README.md`.
- **In scope — workflows:** strict `defaults` plus phase overrides for model/thinking/optional Skills; automatic per-phase Skill selection by default; native child launch verification; versioned atomic run checkpoints, output references, locks, resume/retry/from-phase controls, event logs, trace manifests, inspection commands/tooling, tests, example YAML, README/deployment/audit updates.
- **In scope — minimal integration contract:** a small, versioned, bounded JSON environment envelope used independently by both extensions for trace lineage and a hash-pinned trusted Skill-scope file. Each extension remains independently deployable and implements its own parser; there will be no runtime import from one extension into the other.
- **Allowed test maintenance:** replace the workflow tests’ missing `EXAMPLE.yml`, `EXAMPLE.md`, and `/home/h4ni0/...` inputs with repository-controlled `pipeline.example.yaml` and documented README YAML blocks so the required focused suite is portable.
- **Out of scope:** Pi Core/external package changes, unrelated extensions, a second Skill framework, arbitrary Skill-directory scanning, installing/fetching Skills, a new collaboration broker/session manager/workflow runner, parallel workflow DAG execution, generalized distributed tracing infrastructure, or broad refactors.
- Before implementation, re-run `git status --short --branch`; the checkout was clean at commit `b122819`, but the branch name changed concurrently during planning while the commit stayed unchanged. Preserve any later user/concurrent changes and do not use destructive Git commands.

## Confirmed Repository Facts

- `extensions/subagents/schemas.ts` defines strict `spawn_agent` inputs (`task_name`, `message`, `fork_turns`) and `delegate` inputs (`title`, `task`, `context`) but no model, thinking, or Skill fields.
- `CollaborationManager.spawnAgent`, `delegate`, and `startRecord` in `extensions/subagents/runtime/collaboration-manager.ts` share the existing reservation/startup path. `startRecord` currently always passes the parent `ctx.model` and `pi.getThinkingLevel()` to Pi CLI; `reloadOwnedRecord` repeats that parent-current behavior rather than replaying record-specific configuration.
- `prepareForkSeedSession` in `extensions/subagents/runtime/fork-context.ts` already seeds model/thinking session entries. `RpcProcess.getState()` and `CollaborationManager.applyChildState()` already observe effective child model/thinking after startup.
- `SubagentRecord` and delegate/completion projections in `extensions/subagents/types.ts`/`runtime/records.ts` contain effective `model` and `thinkingLevel`, but not requested values, Skill selection, trace lineage, or durable event-log locations. `runtime/persistence.ts` writes version-2 `agent.json`/turn metadata without those fields.
- The current version-2 session snapshot is appended by `CollaborationManager.persistState`; `restoreHistorical` restores bounded non-live UI history. Reusable agents can be lazily recreated only inside the current broker tree from `reloadRecords`; a new Pi runtime cannot reattach old RPC pipes.
- The existing root-tree broker, canonical path/depth checks, transactional child reservations, active/resident limits, authorization capabilities, unload/reload operations, completion dedupe, and process cleanup are implemented under `extensions/subagents/runtime/`. These are the lifecycle authority and must be extended, not replaced.
- `extensions/subagents/rpc-process.ts` already bounds JSONL/stderr/requests and builds a child environment from `DEFAULT_CHILD_ENV_ALLOWLIST`; it strips inherited `PI_SUBAGENT_*` and loader-injection variables while admitting explicit `PI_SUBAGENT_*` bootstrap overrides. `utils.ts` already provides no-symlink directory checks, contained-path resolution, private atomic writes, and bounded JSON reads.
- `extensions/subagents/extension.ts` receives `before_agent_start.systemPromptOptions.skills`; the current handler only augments child prompts. `ExtensionContext` does not expose `getSystemPromptOptions`, so model-facing tool execution needs a session-local catalog captured before the agent loop.
- `extensions/subagents/ui/agents-overlay.ts` already has list/detail views and shows effective model/thinking. `/agents` in `extension.ts` opens that panel; the panel and `render/records.ts` are the appropriate inspection surfaces.
- `extensions/workflow/schema.ts` strictly parses one bounded YAML document, rejects unknown fields, and currently supports only phase-level `model`, `thinking`, and `tools`; it has no workflow defaults or Skills. Existing YAML without the new fields can remain valid.
- `WorkflowRunner` in `extensions/workflow/runner.ts` executes one isolated RPC child per sequential phase visit, enforces `maxTransitions`, validates terminal output, and appends a bounded version-1 session snapshot. It has no atomic disk checkpoint, definition hash, run ownership lock, retry attempt history, durable output reference, or resumable execution cursor.
- Workflow phase startup already passes native `--model`/`--thinking`, waits for `agent_settled`, requests messages/state, and uses `RpcPhaseClient`’s bounded process-group TERM→KILL cleanup. It currently passes all of `process.env` to a phase child.
- `/workflow` and `workflow_run` are registered in `extensions/workflow/index.ts`; the retained two-column panel and message renderer already display in-memory run state. There are no `runs`, `inspect`, or `resume` subcommands/tools.
- `extensions/workflow/package.json` has one private pinned runtime dependency, `yaml@2.9.0`. Its focused test/typecheck scripts temporarily link the installed Pi packages, and `DEPLOYMENT.md` treats the workflow directory as a standalone deployment unit.
- Repository workflow tests currently read absent `extensions/workflow/EXAMPLE.yml`, absent `EXAMPLE.md`, and host-specific `/home/h4ni0/.pi/...` files (`tests/schema.test.ts`). The repository-controlled example is `extensions/workflow/pipeline.example.yaml`.
- `extensions/workflow/AUDIT.md` says schema changes should also regenerate an external configurator under `/home/h4ni0/.pi/workflow-ui`; that source is not in this repository/current home and is outside the requested change boundary.
- Installed Pi 0.82.1 evidence confirms: canonical models are discoverable through `ctx.modelRegistry`; native thinking values are `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, and `max`; Skills expose `name`, `description`, `filePath`, `baseDir`, `disableModelInvocation`, and `sourceInfo`; command contexts expose `getSystemPromptOptions()`; `--no-skills` still permits repeatable explicit `--skill <path>` entries; and RPC `get_commands` reports loaded Skill names/paths. The repository itself does not pin a minimum Pi version.

## Assumptions

- The implementation target is a Pi release compatible with the inspected 0.82.1 APIs/CLI. Because no version is pinned, explicit startup/verification failures and documentation of the tested minimum are required instead of silently emulating missing Pi behavior.
- Pi’s loaded Skill inventory is the trust authority. A project-scoped Skill appearing in that inventory is accepted only while `ctx.isProjectTrusted()` is true; user and explicit temporary CLI Skills are considered trusted because Pi already admitted them. No filesystem discovery is performed by either extension.
- A `before_agent_start` hook runs before `spawn_agent`, `delegate`, or `workflow_run` can be called by a model, allowing a cached Skill inventory. `/workflow` command execution instead reads `ctx.getSystemPromptOptions().skills` directly. If neither trusted source is available, automatic selection must fail closed with an actionable diagnostic rather than scan disk.
- Pi’s public Skill object does not expose arbitrary frontmatter/intended-use fields beyond name, description, invocation flag, path, and source metadata. Selection therefore uses only those public fields; it will not read `SKILL.md` bodies or persist hidden reasoning.
- Optional `skills: string[]` is permitted because the request forbids making it required, while also requiring explicit-Skill tests, workflow defaults/overrides, compatibility, and examples. Omitted means automatic selection; an explicit empty array means “load none”; a non-empty list is an exact trusted-name override. Duplicate names are deduplicated; ambiguous or missing names are errors.
- For an automatic persistent agent, an idle follow-up is “materially different” exactly when the deterministic selector returns a different effective Skill-ID set. A follow-up delivered as steering to an already-running turn cannot safely change resources mid-turn, so it retains the active set and records that reconfiguration was deferred. Explicitly pinned creation Skills remain pinned.
- Reconfiguring an idle persistent child can be implemented by extending the broker’s existing authorized unload/reload transaction. This must be proven by broker/race tests; if it cannot preserve registration and monotonic lifecycle semantics, implementation must stop and report the Pi/runtime limitation rather than add an unsafe second reload mechanism.
- Workflow retries are at-least-once. A checkpoint can prevent accidental reruns of completed attempts, but no extension-level mechanism can guarantee exactly-once external side effects.
- Same-host stale-lock detection may use an atomic lock directory plus PID liveness and age. PID reuse may conservatively reject a safe resume; it must never be used to steal a demonstrably live lock.

## Current Behavior and Root Cause

- **Subagent configuration:** child launch arguments and fork seeds are derived from the parent at every start/reload. There is no schema input or record-level requested/effective contract, so an explicit override cannot survive lazy reload and an explicit CLI request could currently be fuzzy-resolved/clamped by Pi without extension-level mismatch detection.
- **Skills:** subagent and workflow children currently inherit Pi’s normal Skill discovery wholesale. Neither extension receives a bounded selection result, constrains nested scope, verifies what the child loaded, or records selection metadata. Workflow YAML rejects `skills`; subagent tools reject it.
- **Workflow recovery:** session entries are UI/report snapshots, not a durable execution journal. On restore, running state is converted to interrupted reporting, outputs/cursor/transition count are not sufficient to continue, and there is no cross-process lock or definition identity check.
- **Tracing/logs:** subagents retain bounded in-memory RPC summaries and per-agent output artifacts; workflows retain bounded in-memory/session logs. Stable IDs exist, but no common trace envelope, explicit parent-node relationship, durable per-node event stream, or restart-safe tree inspection connects workflow phases to agents spawned inside them.
- **Environment/security:** subagent children have a deliberate allowlist, while workflow children inherit the full parent environment. Neither extension has a validated narrow correlation envelope. This prevents meeting the requested no-leakage and capability-inheritance guarantees without targeted environment changes.

## Architecture and Package Boundaries

- Keep `CollaborationManager`, `RootTreeBroker`, `RpcProcess`, `WorkflowRunner`, and `RpcPhaseClient` authoritative. Add validation, metadata, observers, persistence, and one broker prepare/reload extension around existing lifecycle transitions.
- Add package-local pure `model-config` and `skill-selector` modules. The default selector will be deterministic and injectable: normalize task/role/context plus Skill name/description, score exact names and meaningful token coverage, greedily choose complementary positive-score Skills up to a configured cap, prefer the more specific candidate on overlap, reject invocation-disabled Skills from automatic selection, and produce bounded operational reasons/rejections with deterministic tie-breaking. It will never invent an ID or call a model.
- Use Pi’s native launch surface: `--model provider/model`, `--thinking`, `--no-skills`, and repeated `--skill <validated-realpath>`. After process startup and before the first prompt, query `get_state` and `get_commands`; compare requested/effective model/thinking and selected/loaded Skill paths, and tear down on any mismatch.
- Treat the parent’s admitted Skill metadata as a maximum capability scope. Write that metadata—not Skill content—to a private, atomic, version-1 scope file and include only its contained path plus SHA-256 in a bounded execution-context envelope. Nested selectors can choose a different subset from this inherited maximum without expanding to arbitrary paths. Revalidate regular-file/no-symlink identity before every launch.
- Define `PI_EXECUTION_CONTEXT` as a small version-1 JSON protocol containing `traceId`, current `nodeId`/type/depth, parent/root session IDs, workflow run/phase/attempt when present, private trace root, and hash-pinned Skill-scope reference. Workflow and subagent modules parse the same documented shape independently to preserve standalone deployment and avoid import cycles. Inherited values are stripped; only parent-validated overrides are propagated.
- Use existing subagent artifact roots and a new workflow run root. Proposed private layout:
  - subagent: `<subagents.sessionDir>/<rootSessionId>/<agentId>/{agent.json,events.jsonl,turns/...}` plus a root trace directory for direct subagent trees;
  - workflow: `<getAgentDir()>/workflows/runs/<runId>/{checkpoint.json,node.json,events.jsonl,lock/,phases/<phaseId>/attempt-<n>/{node.json,events.jsonl,result.json,output.json,skill-scope.json},agents/<agentId>/{node.json,events.jsonl}}` (normally `~/.pi/agent/workflows/runs/...`, while respecting Pi’s configured agent directory). `result.json` is a bounded terminal-validation envelope written before validation; `output.json` is the validated parent-facing result.
  - A subagent spawned in a workflow writes its trace node under the inherited workflow run root while retaining its existing `artifactDirectory` as the full-output/session authority.
- JSONL logs are append-only per node and rotate at configured byte/file-count bounds; compact `node.json`, `agent.json`, and `checkpoint.json` manifests are atomically replaced. Baseline workflow events are `run-created`, `phase-started`, `phase-session-created`, `phase-completed|failed|interrupted`, `phase-output-validated`, `transition-selected`, `run-resumed`, and `run-completed|failed|interrupted`; baseline agent events are `agent-created|started|settled|interrupted|reloaded|completed|failed`, `agent-message` (metadata/count only), and `skill-selection|skill-selection-changed|skill-selection-deferred`. Every event carries timestamp, trace/node/parent/session IDs when known, status, and attempt/epoch. Events never contain raw prompts, outputs, credentials, environment dumps, or chain-of-thought.
- Add bounded settings without a dependency: subagents extend their existing trusted settings for selector/event limits; global `workflow` settings control state root, retention, log sizes, lock age, and child environment allowlist, while trusted project workflow settings may narrow numeric behavior but may not redirect the private state root. Proposed conservative defaults are at most 4 selected Skills, 16 persisted rejection summaries, 1 MiB per JSONL segment with 3 segments, 100 retained terminal run summaries, and a 5-second minimum stale-lock age that is never sufficient without same-host PID-dead proof, all with hard clamps and test-injectable lower limits. Preserve `yaml@2.9.0` as the only workflow package dependency.
- Keep session snapshots as UI/backward-compatible projections. New disk checkpoints are resume authority; old version-1 session-only workflow runs remain inspectable but explicitly non-resumable. Old subagent snapshots/artifacts are read with absent new fields and are never rewritten in place merely for migration.

## Affected Files and Symbols

| Area | Existing targets | Intended change |
|---|---|---|
| Subagent public contracts | `extensions/subagents/schemas.ts` (`DelegateParams`, `SpawnAgentParams`), `runtime/launcher.ts`, tool registrations | Add strict optional model/thinking/Skills fields and descriptions; preserve sparse model-facing compatibility output while enriching typed details. |
| Subagent state/config | `types.ts`, `settings.ts`, `runtime/state.ts`, `runtime/records.ts`, `runtime/turn-controller.ts` | Add requested/effective config, trusted catalog, selection version/reasons, trace/node/event fields, bounded settings, and a non-authoritative lifecycle event observer. |
| Subagent validation/selection (new) | `extensions/subagents/model-config.ts`, `skill-selector.ts`, `runtime/execution-context.ts`, `runtime/event-log.ts` | Exact native model/thinking validation; injectable selector; scope/context parsing; safe bounded manifests/JSONL. These are proposed new package-local modules. |
| Subagent execution | `runtime/collaboration-manager.ts`, `runtime/fork-context.ts`, `rpc-process.ts`, `runtime/root-tree-broker.ts`, `runtime/broker-protocol.ts`, `extension.ts` | Resolve before reservation, seed/launch/reload from record config, verify RPC state/commands, propagate scope/trace, reconfigure idle follow-ups through broker reload, capture trusted Skills. |
| Subagent persistence/UI | `runtime/persistence.ts`, `render/records.ts`, `ui/agents-overlay.ts`, `ui/agents-panel.ts`, `summaries/completion.ts`, `extension.ts` | Version-3 optional metadata, trace/event links, model/thinking/Skills details, direct `/agents inspect <ref>` behavior using the existing panel/headless renderer. |
| Workflow schema/state | `extensions/workflow/schema.ts`, `runner.ts`, `index.ts` | Add strict defaults/Skills, attempt/checkpoint types, requested/effective metadata, transition cursor, resume APIs, and command/tool registration. |
| Workflow persistence/config (new) | `extensions/workflow/settings.ts`, `model-config.ts`, `skill-selector.ts`, `execution-context.ts`, `persistence.ts` | Private atomic files, hash/lock/retention/event helpers, allowlisted child env, selector/model adapters, checkpoint validation. These are proposed new standalone modules. |
| Workflow RPC/launch | `extensions/workflow/rpc-client.ts`, `runner.ts` | Keep process lifecycle; add startup state/command verification, session identity capture, selected Skill flags, trace/scope env, and checkpoint callbacks at each boundary. |
| Workflow docs/examples | `extensions/workflow/README.md`, `pipeline.example.yaml`, `DEPLOYMENT.md`, `AUDIT.md`; `extensions/subagents/README.md` | Document syntax, precedence, automatic selection, nested restrictions, paths, retention, tracing, resume/retry warnings, recovery, tested Pi assumptions, and deployment caveats. |
| Focused tests | existing tests under both `tests/` trees plus proposed `model-config.test.ts`, `skill-selector.test.ts`, `trace-persistence.test.ts`, `checkpoint-resume.test.ts`, and a cross-extension contract test | Add deterministic fake registries/transports/processes; update portable fixtures; cover all requested positive, negative, race, corruption, compatibility, and integration cases without paid calls. |

## Dependencies and Reuse Decisions

- Reuse `ctx.modelRegistry.find/getAvailable`, native `ThinkingLevel`, and `getSupportedThinkingLevels` from installed Pi packages. Require an exact `provider/model` split; reject unknown, unavailable, ambiguous, unsupported-thinking, or startup-mismatched explicit requests. Do not add a custom model registry or fallback.
- Reuse loaded `Skill` objects from Pi as the sole catalog and Pi CLI/resource loading as the sole loader. Public explicit Skills are names, never paths; duplicate-name ambiguity is actionable. `disableModelInvocation` candidates are excluded from automatic selection.
- Reuse subagent safe-write/path helpers and broker unload/reload semantics. Workflow receives equivalent package-local filesystem helpers because its documented standalone directory deployment cannot safely depend on `extensions/subagents`.
- Reuse RPC `get_state` and add/use `get_commands` for post-start verification. No prompt is sent until launch configuration is proven.
- Reuse workflow strict YAML parsing. Final precedence is: phase field (including explicit `skills: []`) → workflow `defaults` → parent model/thinking/tool configuration captured for the run; Skills with no explicit phase/default list use automatic selection from the currently trusted parent catalog.
- A retry gets a new attempt. It reuses the prior Skill selection when the catalog fingerprint is unchanged and reselects only when changed, recording old/new sets. A resumed already-started attempt never silently changes its set. Completed attempt metadata is immutable.
- Use only Node built-ins (`crypto`, `fs`, `os`, `path`) for hashes, atomic writes, locks, and events. Do not alter `package.json`/`package-lock.json` unless implementation unexpectedly proves a runtime dependency is unavoidable; that would require a separate reviewed decision.
- Harden workflow child environment with an explicit allowlist modeled on the existing subagent list plus trusted user configuration. Always strip loader controls, broker capabilities, inherited workflow controls, and execution context before adding validated child-specific values.

## Implementation Steps

1. **Define strict optional contracts and settings.**
   - **Targets:** `extensions/subagents/schemas.ts`, `types.ts`, `settings.ts`, `runtime/state.ts`, `runtime/launcher.ts`; `extensions/workflow/schema.ts`, proposed `settings.ts`.
   - **Change:** add native optional `model`, `thinking`, and `skills` creation types; add `WorkflowDefaults` and phase `skills`; enforce unknown-field rejection, native thinking enum, canonical non-empty model syntax, bounded/deduplicated Skill names, and explicit-empty semantics. Add bounded selector/event/retention/environment settings with safe defaults. All persisted additions are optional on read.
   - **Depends on:** none.
   - **Verify:** extend `subagents/tests/contracts.test.ts`, `legacy-compat.test.ts`, `workflow/tests/schema.test.ts`, and settings tests for old calls/YAML, strict unknown fields, all valid thinking levels, duplicates, empty lists, defaults, phase precedence, invalid Skills, and unchanged YAML normalization.

2. **Implement exact model/thinking resolution and effective-state checks.**
   - **Targets:** proposed package-local `model-config.ts` files; `CollaborationManager.spawnAgent`, `delegate`, `reserveRecord`, `startRecord`, `reloadOwnedRecord`, `applyChildState`; `prepareForkSeedSession`; `WorkflowRunner.runPhase`.
   - **Change:** resolve effective model/thinking before subagent name/broker/process reservation and before each workflow child; use parent values only when omitted; validate exact registry availability and supported level; store requested and intended effective values; pass native flags and seed values; query child state before prompt and fail/clean up if Pi selected/clamped anything else. Reload uses record values, never the parent’s later current values.
   - **Depends on:** step 1.
   - **Verify:** fake registries and RPC state in existing `broker-bootstrap.test.ts`, `fork-context.test.ts`, `residency.test.ts`, `legacy-compat.test.ts`, and `workflow/tests/runner.test.ts` cover explicit/inherited model/thinking, invalid provider/model, unavailable auth, unsupported combinations, no silent fallback, nested permitted override, startup mismatch, rollback, and lazy reload retention.

3. **Build deterministic, injectable Skill catalogs/selectors.**
   - **Targets:** proposed `skill-selector.ts` files; `extensions/subagents/extension.ts`/`runtime/state.ts`; `extensions/workflow/index.ts`/runner dependencies.
   - **Change:** capture only Pi-admitted Skill metadata; filter untrusted project scope and automatic invocation-disabled entries; normalize/query task, role, cwd/trust, parent execution metadata (including requested/effective model and thinking), and for workflows the description/input/phase/rendered prior-output context (bounded); select complementary positive-score Skills up to a cap; return bounded selected/rejected operational reasons and a catalog fingerprint. Inject selector functions through `CollaborationManagerDependencies` and `WorkflowRunnerDependencies`.
   - **Depends on:** step 1.
   - **Verify:** new deterministic tests cover one relevant Skill, multiple complementary Skills, none, not-all, dedupe, specificity/redundancy, unrelated/disabled rejection, previous-phase context, different phase sets, bounded reasons, stable ordering/fingerprint, and zero model/network calls.

4. **Add the versioned execution-context and inherited Skill-scope contract.**
   - **Targets:** proposed `runtime/execution-context.ts` and workflow `execution-context.ts`; subagent `utils.ts`/`rpc-process.ts`; workflow persistence/environment helpers and `runner.ts`; both extensions’ `tests/run-tests.sh`/`run-typecheck.sh` and the nested environment regression.
   - **Change:** serialize/parse a size-bounded version-1 envelope; atomically write a version-1 metadata-only Skill-scope file with SHA-256; validate envelope fields, node IDs, contained private trace/scope paths, owner/regular-file/no-symlink status, hash, count/byte limits, and source trust. Strip inherited control values and explicitly propagate only a child-derived envelope. A child freezes its permitted catalog before the first model prompt. Sanitize live `PI_SUBAGENT_*`, `PI_WORKFLOW_*`, and `PI_EXECUTION_CONTEXT` controls at focused test-runner boundaries, then add only explicit fixture values inside individual tests.
   - **Depends on:** step 3.
   - **Verify:** malformed/oversized/version-mismatch/hash-mismatch/symlink/traversal/external-path tests; project-untrusted and external-Skill rejection; nested/sub-subagent attempts cannot add paths or broaden IDs; environment tests prove broker/loader/secret sentinels do not leak while explicit correlation survives.

5. **Launch and verify the smallest native Skill set.**
   - **Targets:** `CollaborationManager.startRecord`/`reloadOwnedRecord`, `RpcProcess` (public `getCommands`), `WorkflowRunner.runPhase`, `RpcPhaseClient` request seam.
   - **Change:** automatic-select when `skills` is undefined; resolve explicit names exactly inside the permitted catalog; pass `--no-skills` and repeated `--skill` realpaths; after startup compare `get_commands` Skill paths to the intended set before prompting. Persist only verified effective Skills. Missing/ambiguous/unloadable selected Skills fail with cleanup; no relevant Skill launches with none.
   - **Depends on:** steps 2–4.
   - **Verify:** fake CLI/RPC tests assert exact args/order, no all-Skill load, unavailable selected Skill teardown, duplicate handling, explicit empty/override behavior, trusted temporary/project/user scope, and no claim of load before verification.

6. **Persist subagent configuration and re-evaluate idle follow-ups safely.**
   - **Targets:** `types.ts`, `runtime/records.ts`, `runtime/persistence.ts`, `CollaborationManager.snapshot`/`historicalRecord`/`reloadOwnedRecord`/`followupTask`, `RootTreeBroker.route` and broker dispatch types.
   - **Change:** write version-3 `agent.json`, turn artifacts, and version-3 session snapshots with requested/effective model/thinking/Skills, selection version/reasons/fingerprint, trace IDs, and artifact/event paths; read version-2/field-absent snapshots unchanged. Add an authorized pre-follow-up configuration dispatch: related/explicit-pinned sets remain; a different automatic set on an idle child updates metadata and uses the broker’s existing unload/reload transaction before delivery; running steering retains the active set and logs deferral. Never remove Skills during an active turn.
   - **Depends on:** step 5.
   - **Verify:** persistence round trips, old snapshot restore, lazy reload, related/different/running follow-ups, old/new Skill change events, broker generation/capacity/rollback/race tests, and process cleanup. Confirm `send_message` never changes configuration.

7. **Add subagent trace nodes, bounded durable events, and inspection.**
   - **Targets:** proposed `runtime/event-log.ts`; `runtime/turn-controller.ts`, `runtime/records.ts`, `runtime/persistence.ts`, `collaboration-manager.ts`; `render/records.ts`, `ui/agents-overlay.ts`, `ui/agents-panel.ts`, `/agents` handler.
   - **Change:** derive stable node lineage from existing session/run/agent IDs; project lifecycle actions to bounded events without making logging lifecycle-authoritative; rotate per-agent JSONL; atomically refresh node/agent manifests. Show requested/effective model/thinking, selected Skills/reasons, parent/root/workflow/phase IDs, session/artifact/event paths, and child links in existing detail UI/headless output. Support `/agents inspect <id-or-path>` while preserving bare `/agents`; when a record is not in memory, perform a bounded, contained, no-symlink lookup of versioned manifests under the current root session’s configured artifact/trace directory so explicit inspection still works after restart without reviving a live handle.
   - **Depends on:** steps 4–6.
   - **Verify:** event schema/redaction/rotation/corrupt-tail tests, lifecycle ordering remains unchanged when logging fails, UI width/invalidation tests, alias inspection, and parent→child→sub-child lineage assertions.

8. **Apply workflow defaults and per-phase automatic configuration.**
   - **Targets:** `extensions/workflow/schema.ts`, `runner.ts`, `index.ts`, `pipeline.example.yaml`.
   - **Change:** resolve phase → defaults → captured parent model/thinking; resolve explicit phase/default Skills or automatic selection; include previous outputs in bounded selector context; preflight explicit configuration; store requested/effective configuration per attempt; pass/verify native flags and Skill commands before prompt. Capture phase session ID/file immediately after child creation, not only at completion.
   - **Depends on:** steps 1–5.
   - **Verify:** schema/runtime tests for each precedence branch, explicit empty Skills, auto per phase, previous-output influence, invalid/missing/untrusted Skills, model/thinking propagation, state mismatch, and legacy YAML.

9. **Implement private atomic workflow persistence primitives.**
   - **Targets:** proposed `extensions/workflow/persistence.ts`/`settings.ts`; workflow state types in `schema.ts`/`runner.ts`.
   - **Change:** create owner-private no-symlink run directories/files; stable-sort and SHA-256 the normalized semantic definition; validate version-1 checkpoints with bounded reads; atomically write/fsync checkpoints and output artifacts; append/rotate events; acquire/release tokenized atomic lock directories; preserve malformed checkpoints/locks and archive only provably stale locks. Add safe completed-run retention without deleting active/corrupt runs or child session artifacts.
   - **Depends on:** step 1.
   - **Verify:** fault-boundary tests around create/write/rename/fsync seams, truncated/malformed/oversized/symlink state, output hash mismatch, concurrent acquisition, live lock refusal, dead stale-lock recovery, token-safe release, permissions, rotation, and retention exclusions.

10. **Refactor the existing runner into a checkpointed attempt state machine.**
    - **Targets:** `WorkflowRunner.executeWorkflow`, `runPhase`, `persist`, `restore`, `shutdown`; checkpoint types/helpers.
    - **Change:** retain sequential routing but record run identity/path/hash/parent IDs/trace, status/current phase/attempt, timestamps, transition count, input, captured parent defaults/capabilities, attempts, session identity, output reference/hash, selected Skills, and errors. Checkpoint and emit events at run creation; before phase; after child session creation; after prompt acceptance; after raw completion; after output validation; after route selection; and on abort/interruption/error/final completion. At raw completion, atomically store a bounded `result.json` containing only the terminal assistant/tool correlation, stop reason, and failed-tool facts needed to repeat validation without rerunning the phase; after validation write/hash `output.json`. Preserve successful attempt outputs and routing cursor; represent a crashed `running` attempt as interrupted/uncertain; keep abort monotonic and `maxTransitions` cumulative across resume.
    - **Depends on:** steps 8–9.
    - **Verify:** injected transport/crash tests at every boundary, completed output reuse, loops/attempt numbering, structured validation after restore, parent/child crash and extension shutdown, transition-limit continuation, no duplicate completed attempt, and cleanup of processes/temp files/locks.

11. **Add explicit resume, retry, from-phase, list, and inspect surfaces.**
    - **Targets:** `extensions/workflow/index.ts`, runner public methods, workflow render helpers; strict TypeBox tool schemas.
    - **Change:** preserve existing `/workflow <id> <task>` and `workflow_run`; add `/workflow runs`, `/workflow inspect <runId>`, and `/workflow resume <runId> [--retry] [--from <phase>] [--ack-side-effects]`, plus strict `workflow_resume`. Safe-boundary resume continues without rerunning completed attempts. Failed/interrupted/running-at-crash attempts require explicit retry acknowledgment and get a new attempt; from-phase marks later attempt history superseded but never deletes it. Refuse definition path/hash changes, currently untrusted project workflows, unavailable persisted capabilities, corrupt output/checkpoint, or concurrent ownership; do not add an unsafe force migration.
    - **Depends on:** step 10.
    - **Verify:** command parser/tool contract tests, parent restart/reload recovery, failed/interrupted/child-crash retry, from-phase supersession, side-effect acknowledgment, hash mismatch, missing workflow, concurrent resume, stale lock, completed-run refusal, headless/TUI diagnostics, and unchanged old command/tool behavior.

12. **Complete unified workflow/phase/subagent trace inspection and environment hardening.**
    - **Targets:** workflow `runner.ts`, `persistence.ts`, `rpc-client.ts`, `index.ts`; subagent trace modules; both environment test suites.
    - **Change:** create workflow and phase node manifests/events; pass phase lineage and run trace root; let subagent nodes append under that root with explicit parent node/session links; merge bounded node summaries by timestamp for inspection and expose phase session→agent→nested-agent artifact links. Replace workflow’s `...process.env` with the configured allowlist and validated explicit controls.
    - **Depends on:** steps 7 and 9–11.
    - **Verify:** a deterministic cross-extension contract harness traces parent session → workflow → phase → subagent → sub-subagent, checks requested/effective config at every node, verifies session/artifact navigation, rejects forged parent/scope context, and proves blocked environment values are absent. No real provider call is permitted.

13. **Update repository-controlled tests, docs, and examples.**
    - **Targets:** both READMEs; workflow `pipeline.example.yaml`, `DEPLOYMENT.md`, `AUDIT.md`; affected existing/new tests.
    - **Change:** document model/thinking syntax, automatic default and optional explicit Skills, exact precedence, nested capability scope, checkpoint/event locations, retention settings, commands/tool fields, hash refusal, side-effect warning, trace tree, recovery examples, old-artifact behavior, environment/custom-provider caveats, and Skill-is-not-sandbox limitations. Add `spawn_agent`/`delegate` tool-call examples with explicit model/thinking/Skills while showing that Skills remain optional. Show workflow defaults, per-phase overrides, automatic phases, an optional Skills restriction, and a resumable loop. Replace host-only test fixtures with the shipped example/README blocks; append current audit caveats rather than rewriting historical claims.
    - **Depends on:** all behavior steps.
    - **Verify:** parse every shipped YAML/documented complete block with `validateWorkflow`; schema examples match runtime/tool contracts; grep for stale inheritance/resume claims and absent `EXAMPLE.*`/`/home/h4ni0` test dependencies.

14. **Run focused release verification and inspect the final change boundary.**
    - **Targets:** no new behavior; all touched files.
    - **Change:** install/use required local tooling without committing generated dependencies, run all focused checks below, inspect cleanup and Git diff, and record unavailable checks exactly.
    - **Depends on:** steps 1–13.
    - **Verify:** every command in the Verification Matrix and Packaging section; repeat lifecycle/resume tests to catch residue and race regressions.

## Verification Matrix

| Requirement | Automated evidence |
|---|---|
| Existing calls/YAML remain valid | `subagents/tests/contracts.test.ts`, `legacy-compat.test.ts`; `workflow/tests/schema.test.ts`, `runner.test.ts`, and parsing `pipeline.example.yaml`. |
| Explicit/inherited model and thinking | Fake `ModelRegistry` + launch/state tests for spawn, delegate, nested spawn, fork seed, lazy reload, defaults, phase overrides, invalid/unavailable/unsupported/mismatch paths. |
| Automatic Skill relevance/minimality | Injected deterministic catalogs test one/multiple/none/not-all/dedupe/unrelated/specific/disabled outcomes and bounded reasons without provider calls. |
| Trust and nested capability limits | User/project/temporary source fixtures, untrusted project rejection, hash/path/symlink substitution, explicit missing/ambiguous names, nested and sub-subagent expansion attempts. |
| Actual native Skill loading | Captured CLI args plus fake `get_commands` prove selected realpaths only; missing loaded commands abort before prompt and never enter metadata as effective. |
| Persistent agent behavior | Agent metadata/session snapshot round trips; same-set related follow-up; changed-set idle broker unload/reload; running-turn retention/defer event; reload keeps model/thinking/Skills. |
| Workflow precedence/phase context | Defaults/phase/parent table tests; different phases and previous outputs select different Skills; completed attempt metadata remains immutable. |
| Checkpoint boundaries | Fault-injected assertions after creation, pre-phase, session creation, completion, validation, transition, error/interruption, and completion. |
| Resume correctness | Completed-output reuse, failed/interrupted/child/parent crash, extension reload, explicit retry/from-phase, definition mismatch, corruption, lock contention/staleness, transition count, structured result validation. |
| Unified trace/event tree | Cross-extension fake transport/process harness checks IDs/parents/session links and workflow→phase→agent→sub-agent navigation; JSONL redaction/rotation and manifest status tests. |
| Security/environment | Existing `runner-environment.test.ts`, `broker-bootstrap.test.ts`, RPC tests, and new workflow environment tests assert loader/broker/secret sentinels are stripped and no traversal/symlink/control-envelope forgery succeeds. |
| Lifecycle/cleanup | Existing subagent race/residency/RPC/broker/outbox suites and workflow RPC cleanup tests; repeat runs assert no live child, lock, temp, or test `node_modules` residue. |
| UI/docs | Existing UI/report render tests plus width-bounded model/thinking/Skills/trace details; compile all documented YAML; verify headless command diagnostics. |

Required focused commands (run only after implementation; do not claim success from this planning phase):

```bash
extensions/subagents/tests/run-typecheck.sh
extensions/subagents/tests/run-tests.sh
extensions/subagents/tests/run-nested-env-regression.sh

extensions/workflow/tests/run-typecheck.sh
extensions/workflow/tests/run-tests.sh

bun build extensions/subagents/index.ts \
  --target=node \
  --packages=external \
  --outfile=/tmp/subagents-build.js

bun build extensions/workflow/index.ts \
  --target=node \
  --packages=external \
  --outfile=/tmp/workflow-build.js

npm ls --prefix extensions/workflow --omit=dev
```

Also run focused new test files first during development, then the complete suites; run `git diff --check`, inspect `git status --short`, and compare process/temp/lock state before and after repeated nested/resume fault tests.

## Packaging and Publication Checks

- Keep `extensions/workflow/package.json` and `package-lock.json` at `yaml@2.9.0`; run `npm ci --omit=dev --prefix extensions/workflow` only when recreating ignored `node_modules`, then `npm ls --prefix extensions/workflow --omit=dev`.
- Build each documented entry point with external packages exactly as shown above. Verify no runtime import crosses from workflow to subagents or vice versa, so deploying either existing directory remains valid.
- Update `extensions/workflow/DEPLOYMENT.md` with the private run-state directory, permissions, retention/backup expectations, tested Pi version/capability preflight, and the full outfile form of both build checks where applicable.
- Validate a clean-copy workflow directory with its lockfile and the configured installed Pi module directory; test scripts default to `$HOME/.local/lib/...`, which is absent in the current environment, so use `PI_CODING_AGENT_MODULE_DIR` rather than editing generated links by hand.
- Audit the final diff so only `docs/plan.md`, `extensions/subagents/**`, `extensions/workflow/**`, their tests/docs, and no generated `node_modules` or `/tmp` output are changed. Do not push.
- `AUDIT.md`’s external configurator regeneration cannot be completed from this repository. If that sidecar is part of deployment, obtain its source and regenerate/retest it as a separately authorized release gate; otherwise explicitly mark schema parity unverified and do not repeat the historical parity claim.

## Security, Lifecycle, and Compatibility Risks

- Automatic Skill selection is convenience, not isolation. Selected Skills do not grant tools or OS permissions; existing shared-cwd, tool, broker, depth, count, process, and project-trust controls remain authoritative.
- Public Skill inputs are names only. Paths come exclusively from Pi-admitted metadata/inherited hash-pinned scope; regular-file identity is rechecked, symlink/traversal/external paths are rejected, and child-loaded commands are verified before use. A same-user filesystem attacker remains outside an extension-level sandbox.
- Scope/checkpoint/trace files may contain task input, Skill metadata, and local paths. They require `0700` directories/`0600` files, bounded reads/writes, no raw prompt/output in event summaries, and no credentials/environment values. Full output stays in existing session/output artifacts.
- Workflow child allowlisting closes an existing environment leak but may require users of custom providers to add documented credential variable names. Loader variables and inherited broker/trace controls remain non-configurably forbidden.
- Explicit model selection must not alter broker identity, root capacity, depth, tools, Skill scope, or environment. A model registered by a parent-only extension may pass registry validation but be unavailable in a reconstructed subagent child; the pre-prompt state/startup check must return a clear error and clean up.
- Broker-driven Skill reconfiguration is safe only for idle reusable agents and must preserve generation/capacity/ownership transactions. Running turns never reload underneath active work.
- Resume cannot guarantee exactly-once side effects. Interrupted/running-at-crash phases are uncertain; retry/from-phase requires explicit acknowledgment, creates a new attempt, and warns that external actions may repeat.
- Checkpoint is the authority; JSONL is diagnostic. Corrupt files are preserved and reported, never deleted or silently replaced with stale state. Definition hash mismatch, missing output hash, changed trust, or unavailable capabilities fails closed.
- Disk locks complement, not replace, the runner’s in-process active slot. Atomic acquisition, owner token checks, and conservative stale handling prevent two resumptions from owning a run.
- Old YAML/tool calls remain valid because fields are optional. Old subagent artifacts are field-absent compatible. Old session-only workflow snapshots are not deterministically resumable and must be labeled legacy rather than guessed/migrated.
- Existing workflow loops intentionally create new attempts when routing revisits a phase; resume never reruns a completed attempt accidentally, but it may execute a new loop attempt already committed by a persisted transition.
- Concurrent checkout activity was observed during planning. Re-read files immediately before edits and stop if overlapping user changes cannot be integrated safely.

## Rollback and Cleanup

- Roll back by package/feature layer: schema/types; model/Skill launch; trace/events; workflow disk persistence/resume; commands/UI/docs. Do not replace the broker/runner with old parallel copies.
- Optional schema fields ensure removing new launch behavior restores inherited behavior for old inputs. Do not rewrite or delete version-3 agent artifacts or version-1 run directories during rollback; older code will ignore them, and they remain inspection evidence.
- A downgraded workflow extension must reject unknown checkpoint versions and leave them intact. It may continue rendering legacy session snapshots but must not attempt resume.
- On every failed launch/resume, release only the caller-owned broker reservation/active slot/lock token, stop the exact child/process group, remove only owned temporary system-prompt files, and retain checkpoint/error events. Never recursively delete a path derived from unvalidated input.
- Retention cleanup applies only to validated, unlocked, terminal run summaries selected by policy; it never removes corrupt/active runs or Pi session/output artifacts.
- Before delivery, verify no generated `node_modules`, temporary bundles, lock directories from tests, fake sessions, or background children remain, and preserve all pre-existing user files.

## Acceptance Criteria

- `spawn_agent` and `delegate` accept optional canonical model/native thinking values, inherit when absent, reject invalid/unsupported requests before launch when possible, verify the child’s actual values, and retain requested/effective values through supported lazy reload/follow-up/history paths.
- Normal callers need not provide Skills. Each subagent/workflow phase automatically selects a deterministic smallest useful subset from Pi-admitted metadata, loads only verified native Skills, records bounded reasons/version, and proceeds with none when no candidate is relevant.
- Optional explicit Skills work as exact trusted overrides/restrictions; duplicates deduplicate; empty means none; missing, ambiguous, untrusted, external, or unloadable Skills fail clearly.
- Nested agents select independently from the inherited maximum scope and cannot expand trust, paths, tools, environment, depth, count, ownership, or broker capabilities. A workflow phase may spawn linked nested agents without direct extension coupling.
- Persistent automatic agents keep the set for related follow-ups, safely reload to a changed set only while idle, retain it during active steering, record old/new sets, and restore verified config on lazy reload.
- Workflow YAML supports strict workflow defaults and phase overrides with phase → defaults → captured parent precedence while all previous repository-controlled YAML remains valid.
- A private versioned checkpoint and bounded events are written at every required lifecycle boundary. Completed outputs are durable references, definition identity is hashed, transitions/attempts are monotonic, and corrupt state is preserved/reported.
- `/workflow runs`, `/workflow inspect`, `/workflow resume`, and `workflow_resume` provide restart-safe listing/inspection and explicit safe resume/retry/from-phase semantics with lock and side-effect protections. Existing `/workflow`, `workflow_run`, `/agents`, and existing tool calls retain behavior.
- Trace manifests connect parent/root session, workflow run, phase session, subagent, and sub-subagent with stable parent IDs, requested/effective config, status, sessions, and artifact paths; bounded `/workflow inspect` and explicit `/agents inspect` manifest reads can navigate the complete permitted tree after restart without reviving stale handles.
- Event logs are bounded/rotated/redacted/private; workflow children no longer receive arbitrary parent environment values; malformed paths/envelopes/checkpoints/locks fail closed.
- All focused typechecks/tests/regression scripts/builds/package checks pass in an equipped environment, no paid model call is needed, and the final diff stays within the requested extension/test/documentation boundary.

## Explicit Non-Goals

- Modifying Pi Core, `@earendil-works/*`, `yaml`, or another extension.
- Guaranteeing that heuristic metadata matching understands every domain or that Skills are a security sandbox.
- Reading full Skill bodies during selection, accepting public Skill paths, installing Skills, changing trust, or fetching executable definitions.
- Reattaching subagent RPC pipes after a whole Pi runtime restart where the existing architecture supports history only.
- Exactly-once phase execution, automatic retry of side-effecting phases, or silent force-resume after definition/capability changes.
- Parallel workflow phases/DAGs, distributed scheduling, cloud telemetry, a secrets vault, or raw full-prompt/output trace retention.
- Replacing the existing broker, collaboration manager, workflow runner, RPC clients, session manager, panel, or artifact formats wholesale.
- Repairing or publishing the external `/home/h4ni0/.pi/workflow-ui` configurator without its source and separate authorization.

## Open Risks or Blockers

- **No planning blocker:** repository and installed Pi evidence are sufficient for an actionable extension-level design, so implementation can proceed.
- **Verification environment:** `bun` is currently unavailable, and the test scripts’ default `$HOME/.local/lib/node_modules/@earendil-works/pi-coding-agent` path is absent. The installed Pi is under the active NVM tree, and `extensions/workflow/node_modules/yaml` exists. The implementer must install/use Bun and set `PI_CODING_AGENT_MODULE_DIR`; no test may be claimed before it actually runs.
- **Existing test inputs:** workflow schema tests currently depend on missing/host-only files. Step 13 must make them repository-controlled before the full suite can be considered meaningful.
- **Pi compatibility:** native `--no-skills` plus explicit `--skill`, command metadata shape, and Skill prompt options were confirmed only against installed Pi 0.82.1. Older deployed Pi behavior is unresolved; add capability tests/document a minimum or return a clear incompatibility error.
- **External configurator parity:** `AUDIT.md` references a schema bundle outside this repository. Workflow schema changes will leave that external tool stale until its source is supplied and separately regenerated.
- **Custom providers:** parent registry visibility does not prove a model-provider extension is reconstructable in a `--no-extensions` subagent child. Startup/effective-state verification is the safe fallback; preflight may remain incomplete for custom providers.
- **Selector limits:** Pi exposes no formal conflict taxonomy or arbitrary intended-use metadata. Deterministic name/description coverage can avoid redundancy but cannot prove two semantically conflicting Skills; this limitation must be documented and tested for stable conservative behavior.
- **Idle reconfiguration:** the broker unload/reload path appears reusable, but follow-up reconfiguration crosses sensitive generation/mailbox races. Broker and fault tests are mandatory; failure to prove it is an implementation blocker for automatic changed-domain follow-ups, not permission to bypass broker ownership.
