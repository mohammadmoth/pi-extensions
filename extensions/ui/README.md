# Custom UI extension

Replaces Pi's interactive editor area with a custom terminal editor and header, installs custom startup art, and removes the default footer to avoid duplicated model/context information.

## Header contents

The editor header renders these parts in order, when available:

1. current folder and Git branch;
2. model, thinking level, and optional Fast mode marker;
3. context tokens and progress bar;
4. optional subagent status;
5. OpenAI Codex usage windows and reset time; and
6. optional session name.

The final line is ANSI-safe, padded or clipped to the terminal width.

## Codex quota display

For `openai-codex` and numeric-suffixed variants, the extension requests:

```text
https://chatgpt.com/backend-api/wham/usage
```

It uses Pi's resolved model authentication and adds the ChatGPT account header when available. Primary and secondary windows are validated independently and labeled from their server-provided duration. Standard output looks like:

```text
5h 24% ──── resets 3h 12m · weekly 10% ──── resets 6d 4h
```

Other durations use compact minute/hour/day labels. Percentages and bars are clamped to 0–100. Reset time comes from `reset_at`, falling back to `reset_after_seconds`, and is recalculated whenever the header renders. Missing authentication, network/schema failures, and unavailable data clear stale values and show `Codex ?%`.

Requests time out after 15 seconds. Non-forced refreshes are throttled for 30 seconds; startup and model changes force a refresh. Switching away from Codex hides and clears the quota state, and request IDs prevent late responses from restoring stale data.

The Codex segment uses portable text. Other header icons still require a compatible Nerd Font.

## Integrations and lifecycle

- Reads Fast mode state from `extensions/fast-mode/state.ts`.
- Observes the subagent extension's shared status events.
- Refreshes state on startup, model/thinking changes, assistant completion, and agent completion.
- Clears the terminal on startup/resume and releases editor/subagent resources on shutdown.
- Runs only when `ctx.mode === "tui"`; RPC loading is intentionally a no-op after registration.

## Testing

Requires Node 22 and an installed Pi distribution:

```bash
extensions/ui/tests/run-tests.sh
```

The script runs a pinned TypeScript 5.9.3 no-emit check and Node's test runner. It temporarily links Pi, TUI, and Node declarations under `extensions/node_modules` and removes them on exit; it refuses to overwrite an existing path.

Module smoke test:

```bash
tmp=$(mktemp -d)
PI_CODING_AGENT_DIR="$tmp" PI_OFFLINE=1 \
  pi --mode rpc --no-session --no-extensions \
  -e extensions/ui/index.ts </dev/null
rm -rf "$tmp"
```

Use `/reload`, then verify the header in a real TUI at narrow and wide widths. An authenticated Codex smoke can fetch quota data without sending a paid model prompt, but the response contains private account-usage metadata and must not be logged or committed.
