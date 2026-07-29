# Side chat extension

Provides a temporary TUI conversation for questions that should not be added to the main session history.

## Usage

```text
/btw [optional first question]
/side [optional first question]
```

The command opens a centered, focused overlay. Enter submits a question, Up/Down scroll, and Escape closes the overlay or aborts active side work. Follow-up questions remain inside the overlay until it closes.

## Context and tools

At open time, the extension snapshots the main branch messages, system prompt, selected model, and thinking level. It then creates an in-memory side `AgentSession` using the same model registry and authentication.

The side agent receives only `read`, `grep`, `find`, and `ls`, plus an instruction not to modify files or steer the main session. It loads no other extensions, skills, or prompt templates. Tool selection and prompts reduce accidental mutation but are not an OS security sandbox.

The side transcript is not persisted, exported, resumed, or injected into the main conversation. It still uses the selected provider and can consume model quota. If opened while the main agent is running, the snapshot may omit the current partial answer.

## Limitations

- Interactive TUI mode only; RPC/JSON/print modes report an error.
- One answer is processed at a time.
- Closing the overlay discards the temporary conversation.
- No independent provider, model, network, or environment configuration.

## Loading and verification

Entry point: `extensions/side-chat/index.ts`.

```bash
PI_OFFLINE=1 pi --mode rpc --no-session --no-extensions \
  -e extensions/side-chat/index.ts </dev/null
```

The RPC command checks module loading only. There is no focused automated suite; overlay behavior requires an interactive TUI smoke test. Use `/reload` after source changes.
