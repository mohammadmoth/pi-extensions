# Workflow extension deployment

1. Deploy every source-controlled file in this directory except generated `node_modules/` content.
2. Install the pinned runtime dependency before Pi loads the extension:

   ```bash
   npm ci --omit=dev --prefix ~/.pi/agent/extensions/workflow
   ```

3. Carry the operator-owned workflow contract files separately from this repository when they are part of the release:
   - `~/.pi/SPECS.md`
   - `~/.pi/workflows/pipeline.yaml`

4. Run the release gate from `~/.pi/agent`:

   ```bash
   extensions/workflow/tests/run-typecheck.sh
   extensions/workflow/tests/run-tests.sh
   bun build extensions/workflow/index.ts --target=node --packages=external --outfile=/tmp/workflow-build.js
   npm ls --prefix extensions/workflow --omit=dev
   ```

Do not commit or deploy a copied `node_modules/` tree; reproduce it from `package-lock.json` with `npm ci`.

Workflow run authority is stored under `~/.pi/agent/workflows/runs/` using owner-private directories/files, descriptor-anchored no-symlink traversal, and hash-pinned result/output references. Include this directory in backup policy when resumability matters; retention must never remove active, locked, or corrupt evidence. Deployment hosts must provide descriptor-relative filesystem access (`/proc/self/fd` or `/dev/fd`); persistence fails closed when it is unavailable. Deployment requires Pi 0.82.1-compatible RPC `get_state`/`get_commands` and native `--no-skills` with repeatable `--skill`. Preflight custom providers and child credential allowlisting before release. Resume is at-least-once and requires explicit side-effect acknowledgment.
