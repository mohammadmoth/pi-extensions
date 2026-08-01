# Implementation Plan

## Task Summary

Fold every capability currently implemented by the standalone `extensions/workflow` directory extension into the repository’s agent extension, whose sole conventional entry point is `extensions/subagents/index.ts`, and then delete `extensions/workflow/**`. Preserve the public workflow contract (`/workflow`, `workflow_run`, `workflow_resume`, direct-child `workflow_phase_result`, YAML locations/schema, durable run locations and formats, settings, UI, and nested-agent trace behavior) while changing source ownership, dependency installation, tests, and deployment to the agent-extension boundary.

This is an extension-only migration. It must not modify Pi Core. The worktree was clean on branch `agents` when this plan was prepared. No `AGENTS.md`, contribution guide, root manifest/workspace, CI configuration, or publication configuration exists; the applicable repository guidance is `APPEND_SYSTEM.md`, especially smallest-coherent-change discipline, preservation of existing work, and focused verification.

## Scope

- **In scope:** workflow discovery/compiler, schema/types, templates/routing, reports, command/tool surfaces, structured phase-result tool, sequential runner, child RPC lifecycle, TUI panel/input, model/thinking/Skill handling, settings/environment policy, session snapshots, durable checkpoints/artifacts/events/locks/retention/inspection/resume, execution-context integration, examples, tests, runtime dependency ownership, deployment documentation, and final removal of `extensions/workflow`.
- **In scope:** consolidation of the byte-for-byte-equivalent workflow and agent model/Skill helpers into the existing agent-extension helpers, and consolidation of the shared execution-context contract without changing its wire or artifact format.
- **In scope:** retaining workflow-specific modules where their semantics differ from persistent collaboration agents—notably the workflow compiler, runner, durable run authority, panel, and bounded phase RPC transport—under an internal `extensions/subagents/workflow/` namespace.
- **In scope:** migration guidance for explicit source-entry users and for the external workflow configurator mentioned by the current audit.
- **Out of scope:** changing workflow YAML semantics, adding DAG/parallel execution, changing collaboration broker capacity/identity rules, representing phases as persistent `spawn_agent` agents, migrating durable run data to the subagent session directory, adding new workflow commands/tools/settings, adding a sandbox, rewriting historical reports, or modifying unrelated extensions.

## Confirmed Repository Facts

- Pi conventionally loads directory extensions through `index.ts`; `extensions/README.md` documents aggregate Git-package discovery. `extensions/subagents/index.ts` is a thin entry that exports `extensions/subagents/extension.ts`. `extensions/workflow/index.ts` is a second independently discovered entry.
- `extensions/subagents/extension.ts` owns collaboration initialization, lifecycle hooks, the `/agents` and `/subagent-enter` commands, message renderers, tools, broker startup, and shutdown. Its global `COLLABORATION_GUARD` rejects duplicate agent-manager initialization.
- The workflow public surface is registered in `extensions/workflow/index.ts`: `/workflow` (including `runs`, `inspect`, and `resume` modes), `workflow_run`, `workflow_resume`, renderers, status/input handling, branch restoration, and shutdown. Direct workflow children are authenticated by `PI_WORKFLOW_CHILD=1`, `PI_WORKFLOW_PARENT_PID`, and `process.ppid`, then register only `workflow_phase_result` from `PI_WORKFLOW_PHASE_OUTPUT_CONFIG`.
- `extensions/workflow/schema.ts` discovers lowercase `.yaml`/`.yml` regular files from `~/.pi/workflows/` and trusted `<cwd>/.pi/workflows/`; trusted project IDs shadow global IDs. It enforces a 1 MiB limit, no symlinks/special files, open-identity checks, strict single-document YAML 1.1, unique keys, bounded aliases, exact schema fields, canonical models, native thinking levels, templates, typed text/structured outputs, ordered routing, sequential fallback, explicit end, and bounded transitions.
- `WorkflowRunner` in `extensions/workflow/runner.ts` permits one active workflow, runs one isolated RPC child per phase visit, inherits or overrides model/thinking/tools, deterministically selects and verifies Skills, prevents workflow recursion, keeps literal phase `system` text separate from templated prompts, supports steering/abort, treats failed tools as sticky failure, validates exactly one terminal structured result, and waits for teardown.
- `extensions/workflow/rpc-client.ts` is a workflow-specific bounded JSONL phase transport. `extensions/subagents/rpc-process.ts` is a materially broader persistent-agent transport with lifecycle correlation, cgroup/bubblewrap ownership, request tombstones, and broker-oriented semantics. Replacing the phase transport with `RpcProcess` is not required to establish a single extension boundary and would enlarge behavioral risk.
- Workflow durability is authoritative under `~/.pi/agent/workflows/runs/<runId>/` via `extensions/workflow/persistence.ts`, not under the subagent session root. It uses private descriptor-anchored no-follow traversal, fsynced atomic JSON, size/SHA-256 artifact references, strict checkpoint state validation, immutable attempts, bounded events, token locks with serialized stale-owner recovery, retention that preserves active/locked/corrupt/unsafe evidence, and bounded nested-agent inspection.
- Resume refuses completed, corrupt, artifact-mismatched, or definition-changed runs. It can reuse durable raw/validated crash boundaries without another prompt; retrying failed/interrupted work requires explicit side-effect acknowledgment; `--from` preserves superseded attempt history. Side effects are at-least-once, not exactly-once.
- Workflow settings are deliberately separate from subagent settings. `workflow.childEnvAllowlist` is a global-only capability; trusted project settings cannot broaden child environment inheritance. `workflow.terminalRunRetention` defaults to 100, is clamped to 1–1000, and trusted project settings may only lower it. Loader, broker, workflow, and execution-context controls are blocked from inheritance.
- `extensions/workflow/model-config.ts` and `extensions/subagents/model-config.ts` are equivalent. The corresponding `skill-selector.ts` files are also equivalent. Subagents already consume workflow phase trace/Skill scope through `extensions/subagents/runtime/execution-context.ts`, and `runtime/tool-list.ts` deliberately prevents `workflow_phase_result` from being inherited by nested agents.
- The workflow extension is the repository’s only private runtime package and owns pinned `yaml@2.9.0` through `extensions/workflow/package.json` and `package-lock.json`. The repository has no root dependency boundary. The agent extension currently has no package manifest, and its test scripts currently reject any pre-existing `extensions/subagents/node_modules` tree.
- Existing workflow verification consists of six Bun suites (`schema`, `runner`, `rpc-client`, `persistence-selection`, `report-render`, and `runner-environment`), a strict typecheck, a Node-target external-package build, dependency-tree inspection, and Pi source-entry loading. Agent verification has its own full suite/typecheck/build plus `run-nested-env-regression.sh`.
- `extensions/workflow/AUDIT.md` says an external `/home/h4ni0/.pi/workflow-ui` configurator embeds/generated the compiler. That source is absent from this checkout, so parity cannot be demonstrated here.
- `docs/reports/*.md` and `docs/plans/archive/*` are historical evidence containing old paths. They are not active loader/deployment guidance and should remain unchanged.

## Assumptions

- “Agent extension” means the existing `extensions/subagents` extension, because it is the repository’s only agent/collaboration extension and its README names it the collaboration-manager entry point.
- Existing workflow YAML, settings, persisted run directories, checkpoint version 1, session custom-entry types, trace envelopes, and public command/tool names must remain compatible. Source paths and dependency installation paths are the intended breaking operational change.
- A new private package manifest under `extensions/subagents` is acceptable because the pinned YAML parser must have one deployable runtime owner after `extensions/workflow` is removed and no root package boundary exists.
- The aggregate Git package and isolated `-e extensions/subagents/index.ts` loading paths are the supported post-migration loaders. Users who explicitly load `extensions/workflow/index.ts` must update that path; retaining a loadable compatibility shim would contradict deletion and risks duplicate registration.
- External configurator regeneration is a conditional release gate only when that sidecar is deployed. Its absence does not prevent an implementation-ready in-repository migration, but parity must not be claimed.

## Current Behavior and Root Cause

Workflow is already integrated with agents at runtime through shared Pi loading, nested collaboration tools, `PI_EXECUTION_CONTEXT`, a hash-pinned inherited Skill catalog, and trace artifacts, but its source, lifecycle registration, tests, dependency, and deployment remain a separate directory extension. This produces two entry points and duplicate model/Skill implementations, while workflow-specific state and security logic correctly remains independent.

The root cause is package ownership rather than a missing workflow feature: Pi discovers both conventional entries, and `yaml@2.9.0` is installed only beneath the workflow directory. Simply moving `index.ts` would break YAML resolution, child-mode result-tool registration, nested-agent initialization, shutdown ordering, tests, and deployment. Conversely, routing workflow phases through `spawn_agent` would alter broker capacity, identity, lifecycle, persistence, output, and resume semantics. The smallest correct migration is therefore a single agent-extension entry and lifecycle owner with an internal workflow controller, shared pure configuration helpers, and preserved workflow-specific runner/persistence/transport modules.

## Architecture and Package Boundaries

- **Single loadable entry:** `extensions/subagents/index.ts` remains the only agent/workflow entry. `extensions/subagents/extension.ts` initializes collaboration and calls an internal workflow registrar. No file below `extensions/subagents/workflow/` is a conventional extension entry.
- **Parent mode:** initialize the collaboration manager first, then workflow renderers/command/session tools/controller. Use the agent runtime’s trusted maximum Skill catalog as the workflow runner input instead of maintaining a second `before_agent_start` cache.
- **Direct workflow-child mode:** authenticate the existing workflow child environment, register `workflow_phase_result` only when configured, and still initialize normal collaboration child behavior so a phase can spawn nested agents. Do not register `/workflow`, `workflow_run`, or `workflow_resume` in that child, preserving recursion prevention.
- **Lifecycle ownership:** expose an internal workflow controller handle with `restore/startup` and `shutdown` behavior. The agent extension’s existing `session_start`/`session_shutdown` hooks invoke it in deterministic order; shutdown first stops the active workflow phase, then drains collaboration children/broker, and releases the global guard only when both are closed. A workflow phase’s nested agents remain owned by the child collaboration runtime, while the phase runner owns the phase RPC process.
- **Internal workflow namespace:** move compiler/schema, runner, persistence, settings, phase execution-context writer, example, and phase RPC transport to `extensions/subagents/workflow/`. Split the current monolithic `workflow/index.ts` into the non-entry `register.ts` registrar/phase-result helper and `ui.ts` panel/render/input module; do not redesign behavior during relocation.
- **Shared utilities:** use `extensions/subagents/model-config.ts` and `skill-selector.ts` for both collaboration agents and workflow phases. Extend `extensions/subagents/runtime/execution-context.ts` to cover both creation and consumption of the existing version-1 workflow-phase/subagent envelope while preserving serialized fields, size/hash checks, inherited maximum catalog, and artifact layout. Keep workflow persistence helpers as the descriptor-anchored writer for workflow trace artifacts.
- **Dedicated workflow authority:** retain `~/.pi/agent/workflows/runs`, checkpoint/event/artifact formats, lock protocol, retention, and phase RPC semantics. Do not move these under `settings.sessionDir`, register phase visits with the collaboration broker, or consume persistent-agent capacity.
- **Settings boundary:** continue reading top-level `workflow.*` and `subagents.*` independently. Shared child-environment filtering may be factored into a policy helper, but the workflow global-only credential capability and project-only narrowing must not be weakened by the subagent settings merge behavior.
- **Runtime package:** create the private package boundary at `extensions/subagents/package.json` with exactly pinned `yaml@2.9.0`, its lockfile, and a local `.gitignore` for `node_modules/`. Remove the former workflow manifest/lock only after clean target installation and loading succeed. There is no npm publication step because the package is private and the repository has no publication configuration.

## Affected Files and Symbols

| Target | Symbols/content | Planned change |
|---|---|---|
| `extensions/subagents/index.ts` | default export | Remain the sole loadable entry; export the integrated extension factory. |
| `extensions/subagents/extension.ts` | default factory, `session_start`, `before_agent_start`, `session_shutdown` | Compose workflow registration/controller with collaboration initialization; provide trusted Skill state; implement direct workflow-child ordering and combined shutdown without weakening `COLLABORATION_GUARD`. |
| `extensions/subagents/workflow/register.ts` (new internal module) | migrated `/workflow`, `workflow_run`, `workflow_resume`, phase-result registration | Convert former workflow entry-point code into a callable registrar/controller, not another extension entry. |
| `extensions/subagents/workflow/ui.ts` (new internal module) | `handleWorkflowInput`, `renderWorkflowPanel`, sanitization/render helpers | Move retained panel/input behavior out of the registrar without semantic changes; it is never a loadable entry. |
| `extensions/subagents/workflow/schema.ts` | all definitions, discovery/compiler/template/routing/report symbols | Move from `extensions/workflow/schema.ts`; update local imports only. Continue importing `yaml` from the target package. |
| `extensions/subagents/workflow/runner.ts` | `WorkflowRunner`, structured-result extraction, phase launch/resume/report helpers | Move and adapt imports/controller dependencies; reuse agent model/Skill helpers and shared execution context while preserving runner semantics and persistence boundaries. |
| `extensions/subagents/workflow/persistence.ts` | checkpoints, artifacts, events, trace inspection, retention, lock protocol | Move intact first; preserve formats/root/security invariants. Refactor only imports needed for the shared execution-context writer. |
| `extensions/subagents/workflow/rpc-client.ts` | `RpcPhaseClient`, `RpcPhaseTransport` | Move as a dedicated internal phase transport; do not replace with broker-oriented `RpcProcess` in this migration. |
| `extensions/subagents/workflow/settings.ts` | `loadWorkflowSettings`, `buildWorkflowChildEnvironment` | Move and preserve the `workflow.*` namespace and global/project security precedence. Reuse a shared environment filter only if tests prove identical policy. |
| `extensions/subagents/runtime/execution-context.ts` | `ExecutionContextEnvelope`, parser/serializer, trace writers | Add the migrated phase-context creation path and descriptor-anchored workflow artifact seam; preserve wire fields and nested-agent behavior. |
| `extensions/subagents/model-config.ts`, `skill-selector.ts` | existing shared resolution/selection APIs | Become the single implementations; point workflow runner/registrar at them and delete workflow duplicates. |
| `extensions/subagents/runtime/tool-list.ts` | `NON_INHERITABLE_TOOL_NAMES` | Retain `workflow_phase_result` exclusion and cover it through merged-entry child tests. |
| `extensions/subagents/package.json`, `package-lock.json`, `.gitignore` (new) | private package, `yaml@2.9.0`, `node_modules/` | Move runtime dependency ownership and make clean deployment reproducible. |
| `extensions/subagents/tests/` | existing agent suites and scripts | Move the six workflow suites and fake RPC fixture under this test boundary; update relative imports and test discovery. Add merged-entry lifecycle/load coverage. |
| `extensions/subagents/tests/run-tests.sh`, `run-typecheck.sh` | temporary module linking/cleanup | Require a real non-symlink target YAML install, preserve it, and create/remove only temporary Pi/typebox/type links; retain control-environment sanitization. |
| `extensions/subagents/tests/run-nested-env-regression.sh` | nested environment check | Retain and make it cover the merged entry; it must still prove `PI_WORKFLOW_*`, `PI_SUBAGENT_*`, and forged `PI_EXECUTION_CONTEXT` do not leak. |
| `extensions/subagents/README.md` | usage/settings/artifacts/verification | Become the combined agent/workflow user and operator guide, including YAML, UI, resume, persistence, security, install, and migration notes. |
| `extensions/subagents/DEPLOYMENT.md` (new) | combined release gate | Carry forward operative workflow deployment/backup/configurator caveats and agent platform requirements at the surviving boundary. |
| `extensions/README.md` | inventory/loading table | Remove the separate Workflow row and state that the agent extension supplies collaboration and workflows through one entry. |
| `extensions/workflow/**` | all tracked source/docs/tests/example/package files | Delete only after all migrated tests, docs, dependency, and load checks pass and repository references are clean. Ignored `node_modules` is local generated content and must not be moved or committed. |

Historical `docs/reports/*.md` and `docs/plans/archive/*` are intentionally unaffected. This `docs/plan.md` replaces the prior active plan and is the only file changed during planning.

## Dependencies and Reuse Decisions

- Preserve `yaml@2.9.0` exactly; do not substitute a custom parser, Pi Core parser, JSON-only format, or unpinned dependency. Move/regenerate the private lockfile at the target package boundary and verify `npm ls --prefix extensions/subagents --omit=dev` resolves only that runtime dependency.
- Reuse the existing agent `model-config.ts` and `skill-selector.ts`, since repository evidence shows the workflow copies are equivalent. Preserve canonical `provider/model` validation, native thinking values, deterministic automatic selection, explicit exact restrictions, file/path checks, startup verification, catalog fingerprints, and reasons.
- Preserve `RpcPhaseClient` rather than forcing `RpcProcess` reuse. They share JSONL mechanics but have different lifecycle and OS-process contracts; transport unification is a separate refactor with no need for this migration.
- Reuse the existing agent runtime Skill maximum (`state.trustedSkills`) after its `before_agent_start` trust/intersection logic. Direct command execution must still obtain a current trusted catalog through the same established state rather than scanning files.
- Reuse Pi extension APIs already used in the repository: commands/tools/renderers/session hooks, model registry, active tools, thinking level, session manager, UI editor/input/status, and native child CLI flags. No Pi Core change or unsupported API is required.
- Preserve Node built-ins and descriptor-relative filesystem code for persistence and hashing. Do not replace hardened workflow persistence with the more general subagent safe-write helper unless every no-follow and replacement-race test remains equivalent.

## Implementation Steps

1. **Create the surviving dependency/test boundary.**
   - **Targets:** new `extensions/subagents/package.json`, `package-lock.json`, `.gitignore`; `extensions/subagents/tests/run-tests.sh`, `run-typecheck.sh`.
   - **Change:** move ownership of exactly `yaml@2.9.0` to a private agent-extension package and change runners from rejecting all `node_modules` to requiring the installed YAML package while refusing to overwrite any temporary Pi/typebox/type links. Cleanup must remove only links created by the script. Keep inherited-control sanitization unchanged.
   - **Depends on:** none.
   - **Verification:** run `npm ci --omit=dev --prefix extensions/subagents`, `npm ls --prefix extensions/subagents --omit=dev`, then both existing agent scripts sequentially; confirm YAML remains installed and temporary links are removed.

2. **Move pure workflow compiler/state modules under the agent extension.**
   - **Targets:** `extensions/workflow/{schema,persistence,settings,rpc-client}.ts` to matching `extensions/subagents/workflow/` modules; `pipeline.example.yaml`; workflow fake RPC fixture and the six existing workflow test files.
   - **Change:** relocate before refactoring, update only import/fixture/example paths, and preserve exports and behavior. Keep workflow run root, checkpoint version, definition hash, artifact paths, lock layout, settings keys, limits, and YAML discovery directories unchanged.
   - **Depends on:** step 1.
   - **Verification:** run the migrated schema, persistence-selection, and RPC-client tests by passing their new paths to `extensions/subagents/tests/run-tests.sh`; typecheck the combined tree. Compare serialized normalized definitions/checkpoints in existing fixtures rather than rewriting golden semantics.

3. **Consolidate model, Skill, and execution-context implementations.**
   - **Targets:** `extensions/subagents/model-config.ts`, `skill-selector.ts`, `runtime/execution-context.ts`; migrated workflow runner/persistence; delete moved duplicate helper sources only after import conversion.
   - **Change:** use the agent helpers for workflow phase resolution/verification. Add workflow-phase context creation to the shared execution-context module while retaining the version-1 wire envelope, field names, 16 KiB bound, hash-pinned maximum Skill scope, trace root, node IDs, and nested agent lineage. Route phase artifacts through descriptor-anchored workflow persistence so consolidation does not downgrade filesystem safety.
   - **Depends on:** step 2.
   - **Verification:** migrate and run workflow configuration/Skill/persistence tests plus `extensions/subagents/tests/config-selection.test.ts` and `fork-context.test.ts`. Add a deterministic workflow-phase → subagent → sub-subagent fixture proving changed-domain selection uses the inherited maximum, `workflow_phase_result` stays direct-phase-only, corrupt/oversized/symlinked scopes fail closed, and persisted node lineage remains inspectable.

4. **Convert the workflow entry into an internal registrar/controller.**
   - **Targets:** former `extensions/workflow/index.ts` into new `extensions/subagents/workflow/register.ts` and `ui.ts`; `extensions/subagents/extension.ts`.
   - **Change:** expose explicit registration/startup/restore/shutdown methods instead of a default extension export. Register the same command, tools, renderers, panel entry, status, input handling, discovery, and session snapshots in parent mode. Source trusted Skills from agent runtime state. Preserve headless editor behavior, completions, error projection, truncation, terminal sanitization, and one-active-workflow enforcement.
   - **Depends on:** steps 2–3.
   - **Verification:** migrate `report-render.test.ts` and command/tool runner tests; assert exactly one registration of every public name when loading `extensions/subagents/index.ts`, none of the parent workflow command/tools in direct-child mode, unchanged unknown/missing-task errors, and unchanged panel/status/input behavior at wide and narrow widths.

5. **Compose direct workflow-child and collaboration lifecycles.**
   - **Targets:** `extensions/subagents/extension.ts`, workflow registrar’s `isDirectWorkflowChild`/`registerPhaseResultTool`, shared runtime state, `runtime/tool-list.ts`.
   - **Change:** in an authenticated direct phase child, register the configured terminal result tool and also initialize collaboration child mode so nested agents continue to work. Do not early-return before collaboration setup. Parent-only workflow surfaces remain absent. Establish shutdown order: abort/await active workflow phase, then stop nested collaboration reporting/processes/broker, then clear the guard only after complete closure. Ensure malformed output configuration fails closed without partially exposing workflow parent tools.
   - **Depends on:** step 4.
   - **Verification:** merged-entry tests cover direct-parent PID rejection, structured schema fidelity, exactly-one terminal correlated result, nested agent spawn, failed tools, settlement/steering races, Ctrl+C/tool-signal cancellation, repeated shutdown, startup failure rollback, and zero surviving phase/nested child process. Retain `run-nested-env-regression.sh`.

6. **Move and adapt the runner without changing orchestration semantics.**
   - **Targets:** `extensions/subagents/workflow/runner.ts`, registrar/controller, workflow settings/context dependencies.
   - **Change:** preserve sequential routing, transition bounds, model/thinking/tool precedence, normal and phase system-prompt ordering, ephemeral/persisted child sessions, Skill verification, raw-complete/validated crash boundaries, monotonic abort, sticky tool failures, bounded updates/logs/reports, temp cleanup, and one active workflow. Keep `RpcPhaseClient` dedicated. Filter both `workflow_run` and any merged-entry-only recursion surface exactly as before.
   - **Depends on:** steps 3–5.
   - **Verification:** run the complete migrated runner and RPC suites, including concurrent-run rejection, inter-phase abort, abort during RPC state, racing steering, teardown failure, temporary prompt removal, failed structured validation, loops/max transitions, repeated visits, and shutdown awaiting completion.

7. **Prove durable compatibility and recovery in place.**
   - **Targets:** `extensions/subagents/workflow/persistence.ts`, runner restore/resume/inspect paths, migrated persistence/runner tests.
   - **Change:** read existing version-1 checkpoints/session snapshots in place; do not rewrite merely because source moved. Preserve semantic definition hashing, latest non-superseded attempt selection, artifact size/hash validation before mutation, lock acquisition/recovery, event bounds, trace discovery, terminal retention, and `--from` supersession. Keep corrupt/unsafe evidence untouched.
   - **Depends on:** step 6.
   - **Verification:** fixtures created through the pre-migration modules must be readable/resumable through the moved modules; assert byte-stable artifacts until an actual resumed transition writes a checkpoint. Cover raw-complete and validated reuse without prompting, corrupt/current-phase/cursor/enum/cross-attempt rejection without mutation, changed definition refusal, live/remote/malformed/stale lock races, two simultaneous resume attempts with one owner, retry acknowledgment, from-phase history, retention exclusions, and repeated run/list/inspect operations.

8. **Migrate documentation and operational guidance.**
   - **Targets:** `extensions/subagents/README.md`, new `extensions/subagents/DEPLOYMENT.md`, `extensions/README.md`, migrated `pipeline.example.yaml`.
   - **Change:** document all existing workflow syntax and public surfaces, discovery/trust, UI controls, settings, environment-authenticated provider migration, durability/resume at-least-once warning, trace/artifact paths, process/platform requirements, target dependency install, unified verification, `/reload`, explicit source-entry migration, and external configurator caveat. Remove standalone workflow inventory/deployment claims. Do not rewrite historical reports.
   - **Depends on:** steps 1–7 so paths and commands are final.
   - **Verification:** compile the shipped example and every complete README YAML block with the moved schema; execute every documented local command that is safe in an isolated home; search active docs for stale install/build/source paths.

9. **Run the unified release gate, then delete the standalone extension.**
   - **Targets:** all `extensions/workflow/**`; repository references.
   - **Change:** only after steps 1–8 pass, remove the old source, tests, scripts, fixture, example, README/AUDIT/DEPLOYMENT, manifest/lock, `.gitignore`, and generated local `node_modules`. Do not leave a forwarding `index.ts`, because aggregate loading could double-register workflow surfaces and deletion is an explicit task requirement. Preserve relevant operative audit caveats in surviving docs.
   - **Depends on:** all prior steps.
   - **Verification:** run the complete matrix below from a clean target install; `git grep` must show no active source/docs/test/deployment references to `extensions/workflow`, old `npm --prefix` commands, or standalone deployment (historical `docs/reports` and `docs/plans/archive` references are permitted). Explicitly load only `extensions/subagents/index.ts` in an isolated Pi home and verify collaboration plus workflow surfaces.

## Verification Matrix

| Requirement | Automated/static proof | Integration/runtime proof |
|---|---|---|
| YAML discovery/schema/templates/routing unchanged | Migrated `schema.test.ts`; shipped example and README block compilation; duplicate/document/alias/size/symlink/replacement-race negatives | `/workflow` list against isolated global and trusted/untrusted project workflow directories; project shadow behavior |
| Public command/tool compatibility | Registrar tests for `/workflow`, `runs`, `inspect`, `resume`, `workflow_run`, `workflow_resume`; exact TypeBox contracts | Isolated Pi load of the sole entry; inspect registered commands/tools and exercise missing/unknown inputs |
| Structured child result | Migrated render/runner tests for schema, type/status validation, one correlated terminal tool, no sibling/later activity | Direct authenticated RPC child; nested agent available while parent workflow surfaces are absent |
| Sequential runner/lifecycle | Complete migrated `runner.test.ts` and `rpc-client.test.ts` | Fake RPC multi-phase run including routing loop, steering, failure, cancellation, repeated run, shutdown, and no residual processes/temp files |
| Model/thinking/tools/Skills | Shared helper tests, startup mismatch and loaded-path negatives, non-inheritable result-tool test | Phase with nested/sub-nested agent proves inherited maximum and different selected subsets without capability expansion |
| Durable compatibility/resume | Pre-migration fixture compatibility; persistence-selection and runner recovery tests | `runs`/`inspect`/`resume` after runner restart; raw/validated boundary reuse; explicit acknowledged retry/from-phase |
| Concurrency/locks | stale/live/remote/malformed owner and synchronized two-contender tests | Concurrent run/resume attempts produce one owner; cancellation/release permits a later run |
| Security/path safety | descriptor-anchored intermediate/final symlink and replacement-race tests; oversized/corrupt/hash/count/cycle negatives; env policy tests | Untrusted project ignored; blocked loader/broker/workflow/context variables absent in phase and nested children |
| Retention/cleanup | newest validated unlocked terminal retention; active/locked/corrupt/unsafe preservation | Repeated terminal runs prune only eligible old runs; generated temp/module links removed |
| TUI/report bounds | migrated render tests for narrow/wide views, control stripping, truncation, navigation/focus/composer | Manual TUI smoke for Ctrl+W, Escape, arrows/Tab, steering, Ctrl+C; IME/accessibility recorded as manual if unavailable |
| Single package/entry | combined typecheck/build, dependency tree, grep for duplicate registrations/old entry | Pi source-load with `--no-extensions -e extensions/subagents/index.ts`; `/reload` smoke in aggregate install |
| No regressions to collaboration | complete agent suite plus nested environment regression | spawn/follow-up/wait/interrupt/delegate and `/agents` smoke before and after a workflow run |

Use repository-supported commands (with `PI_CODING_AGENT_MODULE_DIR` set to the active Pi installation when the default `~/.local` path is absent):

```bash
npm ci --omit=dev --prefix extensions/subagents
npm ls --prefix extensions/subagents --omit=dev
extensions/subagents/tests/run-typecheck.sh
extensions/subagents/tests/run-tests.sh
extensions/subagents/tests/run-nested-env-regression.sh
bun build extensions/subagents/index.ts --target=node --packages=external --outfile=/tmp/subagents-build.js
git diff --check
git status --short --branch
```

Run test/typecheck scripts sequentially because they create temporary module links. Remove `/tmp/subagents-build.js` after inspection. If Bun is unavailable, the repository environment supports invoking these through `npx --yes -p bun -c '…'`; do not change checked-in commands solely for that local workaround.

## Packaging and Publication Checks

- Verify the new `extensions/subagents/package.json` is private and its lock resolves exactly `yaml@2.9.0`; run both `npm ci --omit=dev` in a clean copied package and `npm ls --omit=dev` at the target prefix.
- Confirm no `node_modules` content, temporary test links, bundles, sessions, locks, or workflow run artifacts are tracked or left in the worktree.
- Build the sole entry with Bun’s documented Node/external-package build command and verify `yaml` remains an external runtime dependency available from the target prefix.
- Load the repository source entry in an isolated temporary Pi home with discovery disabled. Verify both agent collaboration and workflow registration originate from `extensions/subagents/index.ts` and stderr is clean.
- Test aggregate Git-package discovery after install/reload; do not add the extension to root `settings.json`, which only lists the unrelated external `npm:pi-tool-display` package.
- There is no npm publication configuration. Treat deployment as copying the surviving extension directory, installing its pinned dependency, running the release gate, and issuing `/reload` only after old and new files are atomically updated.
- If the external workflow configurator is deployed, obtain its absent source, point its generator to the moved schema, regenerate, run its documented parity checks, and only then release. Without that evidence, mark configurator parity unverified rather than blocking source integration for users who do not deploy it.

## Security, Lifecycle, and Compatibility Risks

- **Duplicate registration:** loading old and new entries together can register the same commands/tools/renderers twice. Avoid a live shim; stage files offline and reload only after old entry deletion.
- **Direct-child regression:** the former workflow extension returned early in child mode while the separate agent entry still initialized. The unified entry must register the phase-result tool without skipping collaboration initialization, but must not expose recursive workflow parent surfaces.
- **Dependency resolution:** moving TypeScript without moving the pinned YAML package makes real Pi loading fail even if tests happen to resolve another copy. Clean-prefix install/load is mandatory.
- **Durable-state corruption:** source relocation must not rename state roots, versions, custom entry types, semantic hashes, artifact paths, or execution-context fields. Compatibility fixtures must be created before deleting old modules.
- **Filesystem races:** simplifying persistence or execution-context writes can reintroduce symlink/replacement races. Every component must stay descriptor-anchored/no-follow and preserve evidence on uncertainty.
- **Process ownership:** workflow phase process groups and nested collaboration cgroups have different owners. Combined shutdown must wait for both and never report success if a successful phase fails teardown.
- **Credential leakage:** do not merge `workflow.childEnvAllowlist` into project-mergeable `subagents.childEnvAllowlist`. Project settings must never broaden workflow child credentials; blocked controls stay immutable.
- **Capability expansion:** a workflow phase and nested agents may run mutation-capable tools with user OS permissions. Project trust, Skills, and tool names are not a sandbox; documentation must keep this limitation.
- **Retry semantics:** resume remains at-least-once. Acknowledgment language and tool/command literals must remain mandatory for work that could rerun side effects.
- **Operational break:** explicit `-e extensions/workflow/index.ts` and `npm --prefix extensions/workflow` automation will break by design. Document exact replacements and require a coordinated `/reload`.
- **External sidecar:** schema source movement invalidates configurator generation paths. Its absence is an unresolved conditional release risk.

## Rollback and Cleanup

- Before deletion, keep the migration as separable commits/changes: target dependency boundary, pure module/test move, lifecycle integration, docs, then deletion. Do not run old and new loadable entries simultaneously in a live Pi process.
- If pre-deletion verification fails, restore the loader to the old standalone entry and remove only newly created target modules/package artifacts; existing workflow run data must remain untouched.
- If post-deployment loading fails, restore the previous complete `extensions/workflow` directory and previous `extensions/subagents` directory as one deployment unit, reinstall dependencies at the old prefix, and `/reload`. Never roll back by deleting `~/.pi/agent/workflows/runs` or subagent sessions.
- Target package installation may remove/recreate only `extensions/subagents/node_modules`; it must not copy the old ignored workflow `node_modules`. Test traps remove only links they created.
- Temporary system prompts, build bundles, isolated homes, fixtures, locks, and child processes must be removed/terminated after every validation path, including abort and failed startup.
- After successful rollout, remove the obsolete installed `extensions/workflow` directory and dependency tree only after confirming the running source is the merged entry. Retain operator-authored `~/.pi/workflows/*.yaml`, trusted project `.pi/workflows`, and durable run directories.

## Acceptance Criteria

1. `extensions/subagents/index.ts` is the only loadable local entry that provides both collaboration agents and workflows; `extensions/workflow` no longer exists.
2. `/workflow`, its list/run/runs/inspect/resume modes, `workflow_run`, `workflow_resume`, and direct-child `workflow_phase_result` preserve names, inputs, errors, output/details bounds, and TUI behavior.
3. Existing global/project YAML definitions compile and route identically, including strict parser/security limits, defaults/phase precedence, templates, structured data, loops, and transition bounds.
4. A direct workflow phase can use nested collaboration agents, while nested agents cannot inherit `workflow_phase_result` and no phase can recursively invoke parent workflow surfaces.
5. Existing version-1 session snapshots/checkpoints/artifacts/locks/traces remain readable and resumable in place; no migration deletes or eagerly rewrites user state.
6. Raw/validated crash recovery, retry acknowledgment, from-phase supersession, definition/artifact integrity checks, single-owner locking, bounded inspection, and retention all pass positive and adversarial tests.
7. Workflow child environment policy remains global-capability-only and project-narrowable; blocked loader/broker/workflow/execution-context controls cannot leak or be re-enabled.
8. The agent package reproducibly installs only pinned `yaml@2.9.0`; combined typecheck, complete tests, nested environment regression, build, dependency inspection, real Pi source load, diff check, and cleanup checks pass.
9. Existing collaboration tools, lifecycle, broker capacity, persistence, Skills, and `/agents` behavior pass their full regression suite before and after workflow use.
10. Surviving README/deployment guidance contains all relevant workflow usage/security/recovery/packaging information and explicit old-path migration instructions; active docs contain no standalone workflow deployment claims.
11. No generated dependencies, bundles, sessions, run artifacts, or temporary links are committed, and no Pi Core or unrelated extension file is changed.
12. External configurator parity is either separately proven for releases that include it or explicitly reported as unverified; it is never silently claimed.

## Explicit Non-Goals

- No Pi Core changes or proposal to make workflow behavior native to Pi.
- No rename of public workflow commands/tools, YAML directories, settings, persisted roots, or trace fields.
- No conversion of phases into broker-managed persistent agents and no sharing of collaboration capacity limits with workflow phases.
- No replacement of the sequential engine with a DAG, scheduler, distributed runner, parallel writers, or exactly-once execution model.
- No general RPC transport rewrite, persistence redesign, settings unification, workflow-specific secrets store, or prompt-based sandbox claim.
- No new external dependencies beyond relocating the existing pinned YAML parser.
- No rewrite of historical plans/reports or absent external configurator source.
- No unrelated cleanup, formatting, or fixes discovered during migration.

## Open Risks or Blockers

- **Conditional release blocker:** the external `/home/h4ni0/.pi/workflow-ui` configurator source is unavailable, so its embedded compiler path/parity cannot be updated or verified in this repository. Releases that bundle that sidecar must obtain and regenerate it; the in-repository migration remains implementable without it.
- **Manual validation risk:** TUI focus, IME, accessibility, and visual behavior require an interactive check; automated render/input tests are the fallback when an interactive terminal is unavailable.
- **Environment risk:** combined nested process smoke tests require the platform facilities already documented by the agent extension (`systemd` delegated cgroup v2 and `/usr/bin/bwrap`) and descriptor-relative filesystem access (`/proc/self/fd` or `/dev/fd`). The implementation must fail closed and report platform unavailability rather than weaken ownership or persistence safety.
- No essential repository information is missing; these risks do not prevent execution of the plan.
