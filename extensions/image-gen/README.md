# Image generation extension

Registers `image_gen`, a sequential tool that generates or edits PNG images through the authenticated ChatGPT/Codex backend.

## Tool

```text
image_gen {
  prompt: string,
  action: "generate" | "edit"
}
```

- `generate` creates a new image from the prompt.
- `edit` uses up to the five most recent uploaded or generated images on the active session branch. It fails when no source image exists.

The result contains a text path and inline PNG image content. Cancellation uses Pi's tool abort signal.

## Authentication and network

Authentication precedence:

1. `OPENAI_CODEX_ACCESS_TOKEN`
2. `PI_OPENAI_CODEX_ACCESS_TOKEN`
3. Pi's `openai-codex` provider credentials

For normal use, run `/login` and select **OpenAI ChatGPT**. The OAuth token must be a JWT containing the ChatGPT account ID claim.

The request uses the selected OpenAI-Codex model's backend base URL when available, otherwise `https://chatgpt.com/backend-api`, and streams the response through server-sent events. Live generation consumes account quota and sends prompts and edit images to OpenAI.

`PI_IMAGE_GEN_MODEL` (default display value `gpt-image-2`) is currently reported as result metadata only; it does not change the backend orchestration model.

## Output paths

Images are saved under:

```text
${PI_IMAGE_GEN_OUTPUT_DIR:-${PI_CODING_AGENT_DIR:-~/.pi/agent}/generated_images}/YYYY-MM-DD/<tool-call-id>.png
```

Set `PI_IMAGE_GEN_OUTPUT_DIR` to choose another output root. Generated files are not automatically deleted.

## Loading and verification

Entry point: `extensions/image-gen/index.ts`.

```bash
PI_OFFLINE=1 pi --mode rpc --no-session --no-extensions \
  -e extensions/image-gen/index.ts </dev/null
```

There is no focused automated test suite. A live smoke test requires valid subscription authentication, consumes quota, and writes a PNG. Use `/reload` after source changes.
