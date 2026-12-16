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
  app-android / app-ios, config, service log) with streamed output and receipts
- project list with absolute paths (from HBuilderX's `HBuilder X.ini`, with a
  legacy `prefs` fallback) and one-click run
- device list, `logcat` follow (SSE), on-device screenshot preview and app
  restart
- H5 publishing (`publish web`) and cloud packaging (`pack`, multi-select
  Android/iOS with per-platform parameter panels, artifact lookup, per-platform
  cancel, precheck, certificate aliases) as background tasks with live output
  logs; cloud pack output and polled status are shown in separate log panels
- local absolute-path inputs (certificate/profile files, custom bases, project
  import, install/download directories) open a server-backed directory picker
  from a **浏览…** button; the picker remembers the last opened directory in the
  plugin data directory
- plugin market: list installed plugins, fetch a plugin page, install/update
  from a direct `https` zip URL, dependency install with the bundled npm,
  `reloadExtensions`, staging + backup + rollback, and uninstall (renamed to
  `plugins/.removed-<id>-<ts>`)
- project list (names resolved to paths from `HBuilder X.ini`) and import by
  absolute path; the same paths are returned by the `hbx_project` agent tool
- current workspace quick import: when the active DSH session's working
  directory is a real uni-app or uni-app x project (manifest + pages), the dev
  view offers a one-click import
- the conversation view tabs also include an HBuilderX tab after the built-in
  views; selecting it renders the plugin page in place, and the sidebar entry
  stays available
- run Web, Android or iOS with a live log stream (SSE), stop, and receipts with
  empty-output semantics; Android/iOS can use the standard base or a custom base.
  Standard bases are scanned from `<install>/plugins/{launcher,uniappx-launcher,uniappx-vapor-launcher}/base`;
  custom bases default to scanning the project's `unpackage` (and `dist` for CLI
  projects), with an override field for any absolute `.apk` / `.ipa` / `.app`
  path. Android and iOS run tasks coexist and stop independently.
- every command is classified from text, not the exit code, and failures
  attach recent service-log warnings
- self-check card: install/CLI, service, account, DISPLAY, data-dir writability,
  disk space
- account sign-in on the environment tab: signed-out users get a DCloud account
  form (optional international/global flag) and signed-in users get a sign-out
  button; the password is only sent to the single CLI login call
- twelve agent tools (`hbx_status`, `hbx_install`, `hbx_update`, `hbx_project`,
  `hbx_run`, `hbx_stop`, `hbx_devices`, `hbx_screenshot`, `hbx_pack`,
  `hbx_pack_query`, `hbx_publish_web`, `hbx_plugin`) registered through
  `ctx.tools.register`, sharing the same parsers and task manager as the page

### Plugin market caveat

`ext.dcloud.net.cn` requires a DCloud login (and sometimes a captcha) before it
hands out a plugin zip URL; the page itself no longer embeds one. Installing by
market id therefore reports a clear "需要登录 DCloud 账号" error unless the page
exposes a direct URL. The environment tab can establish the CLI's DCloud session
via `user login`, but the market page may still require a captcha or browser
interaction. If a market-id install fails, use the **从 URL 安装** field with an
`https` zip address (the same path the market install takes after download:
unzip → dependencies → `reloadExtensions`).

Credentials: the account password for `user login` and the certificate password
for `pack certAlias` are only passed in the request body and argv of that single
call; they are never stored in the registry, task metadata or logs. Login errors
redact the password. Inline `pack` config objects are written to a `0600`
temporary file under the plugin data directory and deleted when the task ends.
When `--config` is used, the CLI is invoked with `--config` only (the config
JSON carries project, platform and generation flags), matching HBuilderX's rule
that `--config` must not be mixed with `--project`/`--platform`.

## Install (local bundle)

Plugins → Add plugin → choose this directory → enable. The panel appears as
**HBuilderX** in the sidebar and as an in-place tab after the conversation
view tabs.

## Requirements

- Linux (the plugin targets `hbx-linux` only)
- HBuilderX CLI in `~/.local/opt/hbx/HBuilderX`, `~/dev/hbx-linux/HBuilderX`,
  or the directory named by `HBX_INSTALL_ROOT`
- `DISPLAY` available to the harness process for later milestones

### Linux OpenSSL / login troubleshooting

HBuilderX's Qt 5.12 loads OpenSSL 1.1 with `dlopen`, and `RUNPATH=$ORIGIN`
does not apply to `dlopen`. If the install root is not first on
`LD_LIBRARY_PATH`, the process loads the system OpenSSL 3 and every HTTPS
call fails with `QNetworkReply::SslHandshakeFailedError` / `网络连接失败`
(login, logout and market checks are affected). The plugin now prepends the
install root to `LD_LIBRARY_PATH` for every CLI child. When running the CLI
outside the plugin, export the same path; the `hbx-linux` wrapper already does.

## Development

Host: `index.js`. Client: `client.js` (loaded by the harness module loader).
The state route is `GET /api/hbx-desktop/state`.
Account actions use `POST /api/hbx-desktop/account/login` and
`POST /api/hbx-desktop/account/logout`.
