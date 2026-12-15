# dsh-hbx

DeepSeek Harness plugin that brings the HBuilderX Linux CLI into the harness.

## Current status (M8)

- install registry: add an existing directory, activate, remove (files are kept)
- service guard: detect a running/stale service, start (`cli open`) and stop
  (`cli app quit`), version probe
- update check against the official Linux CLI page (release and alpha)
- download with Range resume and MD5 verification (`x-cos-meta-md5`)
- install into a new custom directory, or replace an existing installation with
  a staged extraction, a timestamped backup, plugin restoration and rollback
- run the HBuilderX command surface (version, project list/open, launch web /
  app-android, config, service log) with streamed output and receipts
- project list with absolute paths (from HBuilderX's `HBuilder X.ini`, with a
  legacy `prefs` fallback) and one-click run
- device list, `logcat` follow (SSE), on-device screenshot preview and app
  restart
- H5 publishing (`publish web`) and cloud packaging (`pack`, status polling,
  artifact lookup, per-platform cancel, precheck, certificate aliases) as
  background tasks with live logs
- plugin market: list installed plugins, fetch a plugin page, install/update
  from a direct `https` zip URL, dependency install with the bundled npm,
  `reloadExtensions`, staging + backup + rollback, and uninstall (renamed to
  `plugins/.removed-<id>-<ts>`)
- project list (names resolved to paths from `HBuilder X.ini`) and import by
  absolute path; the same paths are returned by the `hbx_project` agent tool
- current workspace quick import: when the active DSH session's working
  directory is a real uni-app or uni-app x project (manifest + pages), the dev
  view offers a one-click import
- the session title bar also has an HBuilderX entry that opens the main panel
  and keeps the sidebar entry available
- run Web or Android with a live log stream (SSE), stop, and receipts with
  empty-output semantics
- every command is classified from text, not the exit code, and failures
  attach recent service-log warnings
- self-check card: install/CLI, service, account, DISPLAY, data-dir writability,
  disk space
- twelve agent tools (`hbx_status`, `hbx_install`, `hbx_update`, `hbx_project`,
  `hbx_run`, `hbx_stop`, `hbx_devices`, `hbx_screenshot`, `hbx_pack`,
  `hbx_pack_query`, `hbx_publish_web`, `hbx_plugin`) registered through
  `ctx.tools.register`, sharing the same parsers and task manager as the page

### Plugin market caveat

`ext.dcloud.net.cn` requires a DCloud login (and sometimes a captcha) before it
hands out a plugin zip URL; the page itself no longer embeds one. Installing by
market id therefore reports a clear "需要登录 DCloud 账号" error unless the page
exposes a direct URL. Until an authenticated session is wired up, use the
**从 URL 安装** field with an `https` zip address (the same path the market
install takes after download: unzip → dependencies → `reloadExtensions`).

Credentials: the certificate password for `pack certAlias` is only passed in the
request body and argv of that single call; it is never stored in the registry,
task metadata or logs. Inline `pack` config objects are written to a `0600`
temporary file under the plugin data directory and deleted when the task ends.

## Install (local bundle)

Plugins → Add plugin → choose this directory → enable. The panel appears as
**HBuilderX** in the sidebar, and an HBuilderX button is added next to the
session title.

## Requirements

- Linux (the plugin targets `hbx-linux` only)
- HBuilderX CLI in `~/.local/opt/hbx/HBuilderX`, `~/dev/hbx-linux/HBuilderX`,
  or the directory named by `HBX_INSTALL_ROOT`
- `DISPLAY` available to the harness process for later milestones

## Development

Host: `index.js`. Client: `client.js` (loaded by the harness module loader).
The state route is `GET /api/hbx-desktop/state`.
