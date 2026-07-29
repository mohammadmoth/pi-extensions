# Fast mode extension

Requests OpenAI's priority service tier for supported models on a per-session basis.

## Usage

```text
/fast             toggle Fast mode
/fast on          enable it for the current session
/fast off         disable it for the current session
/fast status      show effective status
```

When active, the extension handles `before_provider_request` and adds:

```json
{ "service_tier": "priority" }
```

The rest of the provider payload is preserved.

## Supported models

Fast mode is applied only when all of these match:

- provider: `openai` or `openai-codex`
- API: `openai-responses` or `openai-codex-responses`
- model: `gpt-5.4`, `gpt-5.5`, `gpt-5.6-luna`, `gpt-5.6-sol`, or `gpt-5.6-terra`

An enabled session on another model reports `on (not supported by current model)` and leaves requests unchanged. The provider ultimately decides whether the priority tier is available and how it is billed.

## State

Settings are stored atomically in `~/.pi/fast-mode.json`, keyed by Pi session ID. The state survives restarts and is shared by extension copies within one Pi process. Separate Pi processes can still race while updating the same file; each write re-reads current disk state to reduce unrelated-session clobbering.

The UI extension reads this state to add a `fast` marker to its custom header.

## Loading and verification

Entry point: `extensions/fast-mode/index.ts`.

```bash
PI_OFFLINE=1 pi --mode rpc --no-session --no-extensions \
  -e extensions/fast-mode/index.ts </dev/null
```

There is no focused automated test suite. Verify `/fast status`, `/fast on`, and `/fast off` interactively on both a supported and unsupported model. Use `/reload` after source changes.
