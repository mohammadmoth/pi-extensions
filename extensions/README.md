# Pi extensions

This directory contains the extensions and extension configuration shipped by this repository. Directory extensions use `index.ts` as their entry point; `firecrawl-web.ts` is a single-file extension. `pi-tool-display/` is configuration for an external package, not a local executable extension.

## Inventory

| Resource | User-facing surface | Documentation |
|---|---|---|
| Code state | `/undo`, `/redo`, and code restoration after `/tree` navigation | [`code-state/README.md`](code-state/README.md) |
| Fast mode | `/fast [on|off|status]` | [`fast-mode/README.md`](fast-mode/README.md) |
| Firecrawl web | `web_fetch`, `web_search`, `web_map`, `web_crawl` | [Firecrawl web](#firecrawl-web) |
| Image generation | `image_gen` | [`image-gen/README.md`](image-gen/README.md) |
| Memory | `memory` tool, `/memory`, and `--no-memory` | [`memory/README.md`](memory/README.md) |
| Pi tool display | Rendering configuration for `npm:pi-tool-display` | [`pi-tool-display/README.md`](pi-tool-display/README.md) |
| Side chat | `/btw`, `/side` | [`side-chat/README.md`](side-chat/README.md) |
| Subagents | Persistent collaboration tools, `delegate`, `/agents`, and `Alt+S` | [`subagents/README.md`](subagents/README.md) |
| UI | Custom TUI header, editor, startup art, and Codex quota display | [`ui/README.md`](ui/README.md) |
| Workflow | `/workflow` and `workflow_run` | [`workflow/README.md`](workflow/README.md) |

Nested `runtime/`, `tools/`, `render/`, `ui/`, `tests/`, and similar directories are implementation modules, not additional extension entry points.

## Loading and reloading

This repository is installed as an aggregate Git Pi package, so Pi discovers its declared/conventional extension entries. For an isolated smoke test, disable discovery and load one entry explicitly:

```bash
PI_OFFLINE=1 pi --mode rpc --no-session --no-extensions \
  -e extensions/fast-mode/index.ts </dev/null
```

Use `/reload` after changing extension source or configuration. TUI-only behavior still needs an interactive Pi run for visual verification.

Extensions execute with the same OS permissions as Pi. Project trust, tool allowlists, and read-only prompts are not security sandboxes. Review extension source and configuration before loading them.

## Firecrawl web

**Entry point:** `extensions/firecrawl-web.ts`

The extension connects to a Firecrawl v2 server and registers:

- `web_fetch` — scrape one URL through `POST /v2/scrape`.
- `web_search` — search through `POST /v2/search`, optionally scraping results.
- `web_map` — discover links through `POST /v2/map`.
- `web_crawl` — start a crawl through `POST /v2/crawl` and optionally poll it every two seconds.

Configuration uses this precedence:

| Purpose | Environment variables | Default |
|---|---|---|
| Base URL | `PI_FIRECRAWL_BASE_URL`, then `FIRECRAWL_BASE_URL` | `http://192.168.1.50:3002` |
| Bearer token | `PI_FIRECRAWL_API_KEY`, then `FIRECRAWL_API_KEY` | none |

Self-hosted servers may not require a token. Tool schemas enforce bounded result counts, timeouts, page counts, and per-item character limits. Final tool output also follows Pi's 50 KB/2,000-line truncation policy; oversized full output is written to a temporary `output.txt`, whose reported path remains available until the OS or user removes it.

`web_crawl` can return a job ID without waiting. When waiting, its maximum wait is configurable from 5 to 300 seconds. A crawl that later reports failed or cancelled is rendered as that terminal status after the start request succeeds.

A live check requires a reachable Firecrawl server. Use a harmless public URL and small limits. The generic RPC load command above can be adapted to `-e extensions/firecrawl-web.ts` to check module loading without making a request.
