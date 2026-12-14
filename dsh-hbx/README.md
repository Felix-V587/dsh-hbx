# dsh-hbx

DeepSeek Harness plugin that brings the HBuilderX Linux CLI into the harness.

## Current status (M2)

- install registry: add an existing directory, activate, remove (files are kept)
- service guard: detect a running/stale service, start (`cli open`) and stop
  (`cli app quit`), version probe
- update check against the official Linux CLI page (release and alpha)
- download with Range resume and MD5 verification (`x-cos-meta-md5`)
- install into a new custom directory, or replace an existing installation with
  a staged extraction, a timestamped backup, plugin restoration and rollback
- project list (names resolved to paths from the HBuilderX workspace file) and
  import by absolute path
- run Web or Android with a live log stream (SSE), stop, and receipts with
  empty-output semantics
- every command is classified from text, not the exit code, and failures
  attach recent service-log warnings

Device debugging (logcat/screenshot/restart), H5 publishing, cloud packaging and plugin management
arrive in the next milestones described in `../DSH-PLUGIN-DEV-PLAN.md`.

## Install (local bundle)

Plugins → Add plugin → choose this directory → enable. The panel appears as
**HBuilderX** in the sidebar.

## Requirements

- Linux (the plugin targets `hbx-linux` only)
- HBuilderX CLI in `~/.local/opt/hbx/HBuilderX`, `~/dev/hbx-linux/HBuilderX`,
  or the directory named by `HBX_INSTALL_ROOT`
- `DISPLAY` available to the harness process for later milestones

## Development

Host: `index.js`. Client: `client.js` (loaded by the harness module loader).
The state route is `GET /api/hbx-desktop/state`.
