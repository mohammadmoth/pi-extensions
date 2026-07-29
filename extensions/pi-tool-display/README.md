# Pi tool display configuration

This directory is **not** a standalone local extension. `config.json` configures the external `npm:pi-tool-display` package enabled by the repository's root `settings.json`.

## Current behavior

The configuration:

- enables display overrides for `read`, `grep`, `find`, `ls`, `bash`, `edit`, and `write`;
- enables the native user-message box;
- hides collapsed read, search, and MCP output;
- shows four preview lines and allows up to 4,000 expanded preview lines;
- uses the OpenCode-style bash view with 10 collapsed lines;
- uses split diffs at 120 columns or wider, bar indicators, 24 collapsed lines, and word wrapping; and
- hides truncation and RTK compaction hints.

See [`config.json`](config.json) for the authoritative values. Supported keys and their exact rendering behavior depend on the installed `pi-tool-display` package version.

## Applying changes

Edit `extensions/pi-tool-display/config.json`, validate that it remains JSON, then run `/reload`. Verify read/search/bash/edit output interactively at both narrow and wide terminal widths.

There are no local source files or tests in this directory. Package updates and runtime behavior belong to the upstream npm package.
