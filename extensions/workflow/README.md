# Workflow extension

Runs strict YAML-defined, sequential multi-phase workflows. Each phase executes in an isolated Pi RPC child and returns text or a validated structured result to the parent workflow.

## Usage

```text
/workflow                         list discovered workflows
/workflow <id> <task>             run a workflow
```

The `workflow_run` tool exposes the same operation to the model:

```text
workflow_run { workflow: "id", input: "task" }
```

In TUI mode, a missing task opens an editor. Headless invocations require an explicit task.

## Discovery

Workflow files are lowercase `.yaml` or `.yml` regular files discovered from:

1. `~/.pi/workflows/`
2. trusted project `<cwd>/.pi/workflows/`

A trusted project workflow ID shadows the global ID. Untrusted project definitions are ignored. Files are limited to 1 MiB and parsed as strict, single-document YAML 1.1 with unique keys and bounded aliases/input. The pinned runtime parser is `yaml@2.9.0`.

Start with [`pipeline.example.yaml`](pipeline.example.yaml). Filenames and phase IDs use lowercase letters, numbers, and hyphens.

## Workflow model

A workflow defines:

- `description` and optional `maxTransitions` (default 50, range 1–500);
- ordered `phases` with `id`, `prompt`, and optional `system`, model, thinking, tools, output, and routing;
- text or structured output with status, report, and typed data fields; and
- conditional `next` routes, sequential fallback, or explicit end.

Templates include `{{input}}` and prior-phase fields such as `{{phase.plan.output}}`, `{{phase.verify.status}}`, `{{phase.verify.report}}`, `{{phase.verify.json}}`, and nested data. Add `?` for optional references.

Phases run sequentially; this is not a parallel DAG executor. Parent model/tools/thinking are inherited unless a phase overrides them. Only one workflow may run at a time. Abort is monotonic, transitions are bounded, and retained state supports interrupted-run reporting/recovery.

## TUI controls

During a run:

- `Ctrl+W` focuses the workflow panel;
- Escape releases focus;
- Enter sends steering input;
- arrows/Tab navigate and scroll; and
- `Ctrl+C` aborts the workflow.

Child sessions may persist when the parent session persists; ephemeral parents keep children ephemeral. Logs, reports, and parent-facing details are bounded.

## Security and limitations

Project trust, configured tool names, and prompts are not a sandbox. A phase with mutation-capable tools can change files, and all phase processes run with the user's OS permissions. Use an isolated worktree/container for an enforceable boundary. Review trusted project workflow files before running them.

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
