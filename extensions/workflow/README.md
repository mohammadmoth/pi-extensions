# Workflow extension

Runs strict YAML-defined, sequential multi-phase workflows. Each phase executes in an isolated Pi RPC child and returns text or a validated structured result to the parent workflow.

## Usage

```text
/workflow                                  list discovered workflows
/workflow <id> <task>                      run a workflow
/workflow runs                             list durable runs
/workflow inspect <runId>                  inspect a checkpoint
/workflow resume <runId> --retry --ack-side-effects [--from <phase>]
```

The `workflow_run` tool exposes the same operation to the model:

```text
workflow_run { workflow: "id", input: "task" }
workflow_resume { runId: "…", retry: true, ackSideEffects: true, fromPhase: "implement" }
```

In TUI mode, a missing task opens an editor. Headless invocations require an explicit task.

## Discovery

Workflow files are lowercase `.yaml` or `.yml` regular files discovered from:

1. `~/.pi/workflows/`
2. trusted project `<cwd>/.pi/workflows/`

A trusted project workflow ID shadows the global ID. Untrusted project definitions are ignored. Files are limited to 1 MiB and parsed as strict, single-document YAML 1.1 with unique keys and bounded aliases/input. The pinned runtime parser is `yaml@2.9.0`.

Start with [`pipeline.example.yaml`](pipeline.example.yaml). Filenames and phase IDs use lowercase letters, numbers, and hyphens.

```yaml
description: Typed implementation workflow
defaults:
  thinking: medium
phases:
  - id: implement
    prompt: "Implement {{input}}"
    # Omitted skills selects a deterministic relevant subset automatically.
  - id: document
    prompt: "Document {{phase.implement.output}}"
    skills: [docs]
```

`defaults` and phases accept exact `provider/model`, native `thinking`, `tools`, and optional Skill-name arrays. Precedence is phase → defaults → captured parent. Omitted Skills select automatically from Pi-admitted metadata; `skills: []` loads none; explicit names are exact trusted restrictions. Duplicates deduplicate and missing, ambiguous, untrusted, unloadable, or startup-mismatched resources fail before prompting.

## Workflow model

A workflow defines:

- `description` and optional `maxTransitions` (default 50, range 1–500);
- ordered `phases` with `id`, `prompt`, and optional `system`, model, thinking, tools, output, and routing;
- text or structured output with status, report, and typed data fields; and
- conditional `next` routes, sequential fallback, or explicit end.

Templates include `{{input}}` and prior-phase fields such as `{{phase.plan.output}}`, `{{phase.verify.status}}`, `{{phase.verify.report}}`, `{{phase.verify.json}}`, and nested data. Add `?` for optional references.

Phases run sequentially; this is not a parallel DAG executor. Only one workflow may run at a time. Abort is monotonic and transitions are bounded. Versioned checkpoints, hash-pinned output references, bounded events, and ownership locks are stored privately under `~/.pi/agent/workflows/runs/<runId>/`. Each execution writes immutable `phases/<id>/attempt-<n>/` result/output records. A checkpoint after raw completion lets resume finish validation without prompting the phase again; referenced artifacts are size- and SHA-256-verified before use. Resume refuses definition changes, corrupt artifacts, and completed runs. Interrupted/failed retries require explicit side-effect acknowledgment and are at-least-once: external actions may repeat. `--from <phase>` reruns that phase and later phases while preserving and marking prior attempt history as superseded.

## TUI controls

During a run:

- `Ctrl+W` focuses the workflow panel;
- Escape releases focus;
- Enter sends steering input;
- arrows/Tab navigate and scroll; and
- `Ctrl+C` aborts the workflow.

Child sessions may persist when the parent session persists; ephemeral parents keep children ephemeral. Logs, reports, and parent-facing details are bounded.

## Security and limitations

Project trust, configured tool names, prompts, and Skills are not a sandbox. A phase with mutation-capable tools can change files, and all phase processes run with the user's OS permissions. Skill selection grants neither tools nor OS permissions. Child environments use a narrow allowlist. Environment-authenticated custom providers must add only the required variable names to global `~/.pi/agent/settings.json`; project settings cannot broaden this capability:

```json
{ "workflow": { "childEnvAllowlist": ["ACME_PROVIDER_TOKEN"], "terminalRunRetention": 100 } }
```

Names must be uppercase environment identifiers. Loader controls (`NODE_OPTIONS`, `NODE_PATH`, preload variables), broker/workflow controls, and `PI_EXECUTION_CONTEXT` are always blocked. `terminalRunRetention` is clamped to 1–1000; trusted project settings may only lower the global value. Cleanup retains the newest validated, unlocked terminal run directories and preserves active, locked, corrupt, or unsafe evidence. Persistence resolves each path component without following symlinks and performs writes through anchored directory descriptors; platforms without descriptor-relative filesystem access fail closed. Use an isolated worktree/container for an enforceable boundary. Review trusted project workflow files before running them. Native model/thinking and `--no-skills`/`--skill` verification is tested against Pi 0.82.1.

## Install, test, and deploy

This is the only extension in the repository with its own runtime package. Install its pinned production dependency:

```bash
npm ci --omit=dev --prefix extensions/workflow
```

The focused checks require Bun:

```bash
extensions/workflow/tests/run-typecheck.sh
extensions/workflow/tests/run-tests.sh
bun build extensions/workflow/index.ts --target=node --packages=external \
  --outfile=/tmp/workflow-extension.js
npm ls --prefix extensions/workflow --omit=dev
```

Do not commit or deploy `node_modules`; reproduce it from `package-lock.json`. See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the release gate and [`AUDIT.md`](AUDIT.md) for historical audit evidence and deferred risks. Run `/reload` after changing extension modules or dependencies; workflow YAML is rediscovered on the next invocation.
