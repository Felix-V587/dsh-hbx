# 把 hbx-desktop 做成 DSH 插件：可行性调研

> 调研对象：`hbx-desktop` 仓库（当前仅 [PLAN.md](PLAN.md)，无代码）与 DSH `0.3.0-rc.1`（profile `web`）。
> 调研范围：① 下载/更新 hbx-linux CLI ② 自定义 CLI 安装目录 ③ hbx-linux 插件安装与更新 ④ 保持现有功能不变。
> 结论状态：**技术可行，推荐"Host + Client 双半区" bundle**。
> 2026-12-14 用户澄清范围后，已收敛为完整开发计划：[DSH-PLUGIN-DEV-PLAN.md](DSH-PLUGIN-DEV-PLAN.md)。
> 澄清结论：主要工作 = 把 hbx CLI 集成进 DSH 插件；"现有功能" = 基于 hbx CLI 的下载/更新/运行/真机调试/H5 打包/云打包；仓库内 PLAN.md 仅作参考。
> 调研方式：在本机实测 CLI 行为、读取 HBuilderX 安装包内实现、检查 DSH 运行时 Service/Slot 契约、抓取官方文档与下载端点。

---

## 1. 结论摘要

| 需求 | 可行性 | 置信度 | 关键依据 |
|---|---|---|---|
| 下载 + 更新 hbx-linux CLI | ✅ 可行，且能做得比现有脚本稳 | 高（已实测下载端点/校验头） | 官方文档页给出 release/alpha 直链；tarball 1.43 GB，响应头带 `x-cos-meta-md5`，可做真校验；`cli update` 在 Linux 上实际无效 |
| 自定义 CLI 安装目录 | ✅ 可行 | 高（已实测隔离数据目录启动成功） | `HBUILDERX_CLI_APPDATA_DIR` + `HBUILDERX_CLI_APP_DIR` 可让任意目录的 `cli` 独立起服务、独立数据；实测在隔离目录启动并返回 `5.39.2026120809` |
| hbx-linux 插件安装/更新 | ✅ 可行（免费插件），⚠️ 付费插件受限 | 中高（已实测 ZIP 直链与包结构） | 插件市场页 `ext.dcloud.net.cn/plugin?name=<id>` 内嵌 `https://download1.dcloud.net.cn/hbuilderx/patch/<id>.<ver>.zip`；ZIP 根即插件文件，解压到 `plugins/<id>` 即可；`cli installPlugin` 在 Linux 上不可靠 |
| 保持现有功能不变 | ⚠️ 取决于"现有功能"定义 | — | 仓库无任何实现代码；若指 PLAN.md 的 6 个面板，逻辑可原样复用、UI 需重写；若指 Electron 的托盘/通知/独立窗口，DSH 插件**做不到** |

**一句话建议**：先做 **P0「CLI 生命周期管理」**（安装目录 + 更新 + 插件管理 + 状态页），约 5–7 人日即可交付并替代现有两个 shell 脚本；再决定是否把 PLAN.md 的运行/打包等面板迁进 DSH。

---

## 2. 现状盘点

### 2.1 仓库

| 项 | 事实 |
|---|---|
| 代码 | **零**。只有 [PLAN.md](PLAN.md)（189 行，Electron 壳计划）+ 我本次调研新增的本文件 |
| Git | 未初始化 |
| 已有"功能"载体 | 不在仓库里，而在用户 `~/.local/bin/` 的 4 个脚本 |

### 2.2 现有的 4 个脚本（真正在跑的"功能"）

| 脚本 | 行数 | 职责 | 关键实现 |
|---|---|---|---|
| [hbx-linux](/home/loong/.local/bin/hbx-linux) | 10 | CLI 包装器：拉服务 + 转发 | 硬编码 `cd /home/loong/dev/hbx-linux/HBuilderX`；`pgrep` 判活；`setsid ./cli open`；最多等 30s |
| [hbx-linux-update](/home/loong/.local/bin/hbx-linux-update) | 144 | 检查/下载/替换 CLI | 从文档页正则抓包名；`curl -C -` 续传；`gzip -t` 校验；`mv` 备份 + 解压失败回滚；补回 `compile-typescript`；重启验证 |
| [hbx](/home/loong/.local/bin/hbx) | 70 | "有回执"包装：`▶/✔/✘` + 关键词判定 | 不看 exit code，匹配 `不存在\|失败\|未登录\|...`；空输出按命令给语义；补 `\n`；附 5 分钟内服务日志告警 |
| [hbx-pack-watch](/home/loong/.local/bin/hbx-pack-watch) | 67 | 打包状态轮询 | 3s 轮询 `pack status` + `logcat pack` 增量；状态变化才打印 |

这 4 个脚本蕴含了 PLAN.md §3 列出的全部"血泪约束"（rc 不可靠、空输出语义、流式输出、服务日志才是真原因、单实例服务）。**它们可以直接翻译成 Host 插件里的 TypeScript 模块，逻辑不用改。**

### 2.3 本机 HBuilderX 现状

| 项 | 值 |
|---|---|
| 安装目录 | `~/dev/hbx-linux/HBuilderX`，3.4 GB |
| 版本 | `5.39.2026120809`（`~/.local/share/HBuilder X/.inst`） |
| 插件数 | 71 个（其中 `compile-typescript` 是从 wine 版搬来的，Linux 包默认不带） |
| 用户数据 | `~/.local/share/HBuilder X/`（`.lock`、`.processinfo`、`.user.json`、`user/settings.json`） |
| 账号态 | 已登录 `app@iclip365.com`，token 明文存在 `.user.json`（**敏感**） |
| 内存参数 | `node.run.memoryParam = 6144` 已配置 |
| 磁盘 | `/home` 剩 79 GB（够，但更新峰值见 §8 R2） |

---

## 3. 实测证据（决定架构的事实）

以下均为本次在本机实际执行的结果，不是推测。

### 3.1 CLI 是 JSON-RPC 客户端，不是普通命令

`plugins/plugin-manager/cli/cli.js`（压缩后）显示：`cli` 通过 `--ctl` 控制管道建会话，再走命名管道 JSON-RPC 调 Qt 服务；内部有两道版本/实例校验：

- Qt 侧（`cli open` 时）：`检测到已有其他版本的 HBuilder 正在运行，且和当前 CLI 存在兼容问题，请关闭该实例后重试`
- CLI 侧（连上后发现目录不符）：`当前运行的cli与正在运行的HBuilder不匹配，请尝试 <dir> 下的cli`

相关环境变量（`cli` / Qt 内实际读取）：

| 变量 | 作用 |
|---|---|
| `HBUILDERX_CLI_APP_DIR` | 声明本 CLI 期望的安装目录，用于不匹配检测 |
| `HBUILDERX_CLI_CTL` | 显式指定控制管道 |
| `HBUILDERX_CLI_BIN` | 不匹配时重启用的 cli 壳路径 |
| `HBUILDERX_CLI_ALLOW_MISMATCH=1` | 跳过不匹配判定 |
| `HBUILDERX_CLI_HEADLESS=1` / `startup.ini` | 无头模式 |
| `HBUILDERX_CLI_APPDATA_DIR` | **自定义用户数据目录**（本次实测有效） |
| `HBUILDERX_PLUGIN_MANAGER_CUSTOM_PATH` | 插件管理器的自定义插件路径（`PluginHost` 读取） |

### 3.2 自定义数据目录实测成功

```bash
HBUILDERX_CLI_APPDATA_DIR=<临时目录> ./cli open
HBUILDERX_CLI_APPDATA_DIR=<临时目录> ./cli version
# → 5.39.2026120809
```

（临时目录位于本次会话 workspace 内，调研结束后已清理。）

隔离目录里生成了完整的 `.lock/.processinfo/user/settings.json/extensions/`。这证明：

- **同一台机器可以按安装目录隔离运行多份 HBuilderX**，不会互相抢 `.lock`；
- 但隔离也意味着 **登录态、settings.json、内存参数不共享**（隔离目录的 `settings.json` 是空的）。

### 3.3 `cli update` 在 Linux 上不可用

- 实测 `./cli update`：**无任何输出**，rc=0。
- 二进制里只有 `release.{windows,mac}update.url`、`alpha.{windows,mac}update.url`，**没有任何 linux 更新地址**。
- `plugins/hbuilderx-update/package.json` 声明 `"engines": { "platform": "darwin" }`。

→ 结论：**Linux CLI 没有自更新通道，必须由外部下载整包替换**（现有 `hbx-linux-update` 正是因此存在）。这条需求必须由 DSH 插件自己实现。

### 3.4 `cli installPlugin` 在 Linux 上不可靠

- 命令确实存在（`hbuilderx-cli` 注册了 `installPlugin`，参数 `--name`、`--force`）。
- 实测 `./cli installPlugin --name compile-stylus` → `插件 compile-stylus 安装失败` + `connection closed unexpectedly`（插件宿主进程直接挂了）。
- 日志显示 Qt 网络栈在本机大面积 TLS 失败（`QNetworkReply::SslHandshakeFailedError`），连 `ide.dcloud.io/cfg`、`app.liuyingyong.cn` 都不通。
- 官方文档明确写：Linux **不含**插件市场插件，安装方式是「下载插件 ZIP → 解压到 `plugins/<插件ID>` → `../npm/npm install`」。

→ 结论：插件安装/更新**不要依赖 `installPlugin`**；用市场页 ZIP 直链 + 解压 + `reloadExtensions`。

### 3.5 CLI 整包下载端点与校验

```http
HEAD https://download1.dcloud.net.cn/download/HBuilderX.5.39.2026120809.linux_x64.full.tar.gz
HTTP/2 200
content-length: 1427392557        # 1.33 GiB / 1.43 GB
last-modified: Tue, 08 Dec 2026 14:19:34 GMT
x-cos-meta-md5: fe1154cb6e3c52c7003b6bcd552d7d88
accept-ranges: bytes
```

- 官方文档页 `https://hx.dcloud.net.cn/zh-cn/Tutorial/install/linux-cli.md` 同时给出 release 与 alpha 直链，可正则提取。
- `accept-ranges: bytes` → 支持断点续传。
- 有 MD5 → 比现有 `gzip -t` 强得多的完整性校验。

### 3.6 插件市场 ZIP 直链与包结构

```http
HEAD https://download1.dcloud.net.cn/hbuilderx/patch/compile-less.1.0.4.zip
HTTP/2 200 · content-type: application/zip · content-length: 3261 · x-cos-meta-md5: a930f0e0...
```

ZIP 内容：

```
README.MD
package.json      # 无顶层目录
```

→ 解压到 `plugins/<id>` 即可；`package.json` 里有依赖时需 `plugins/npm/npm install`。市场页 `?name=<id>` 还会列历史版本（如 1.0.5），但页面主下载按钮只给"当前推荐版本"，因此**更新检测应以主按钮 URL 为准，版本号从 URL 解析**。

### 3.7 运行环境的一个坑：bash 每次调用都在独立 PID / mount 命名空间

`bash` 工具每次执行都是 `bwrap --ro-bind / / --unshare-pid --die-with-parent --bind <workspace> ...`。后果：

- 上一条命令里 `setsid` 起来的 CLI 服务，**下一条命令就看不到了**（`--die-with-parent` + PID 隔离）；
- `pgrep` 看不到宿主机上真实运行的 HBuilderX 进程（本次调研里 `cli open` 报"其他版本在运行"，但 `pgrep` 为空，即此原因）。

对插件的含义：**服务守护必须放在常驻的 Host 进程里**，不能靠一次性 shell 调用；且判活要用 `.lock`/`.processinfo` + `cli version`，不能只用 `pgrep`。

---

## 4. DSH 插件能力边界（本机运行时实查）

### 4.1 可用的 Host 能力

| Service / 机制 | 用途 | 对我们的价值 |
|---|---|---|
| `apply(ctx, config)` + `Config` schema | 插件入口与配置 | 存安装目录、通道、镜像、自动检查开关 |
| `ctx.subprocess.spawn/resolveExecutable` | 受管子进程，`done` 给退出事实，支持 collect/spill/pipe、`terminate()` | 跑 `cli`、`npm`、`tar`、`unzip`；流式日志 |
| `ctx.webServer.register(route)` | 注册同源 HTTP 路由 | **Client ↔ Host 的通道**：状态查询、SSE 进度、日志流 |
| `ctx.tools.register(tool)` | 注册 Agent 工具 | 让 Agent 能"帮我更新 CLI / 装插件"（与 UI 同一个方法） |
| `ctx.storageDomain.open(spec)`（挂在 `ctx.storage` 上） | 持久化非会话数据 | 安装注册表、最近检查结果、任务日志索引 |
| `ctx.settings.describe/update`（Config → 表单投影） | 把 `Config` schema 投影成设置表单 | 安装目录、通道、镜像等字段几乎零 UI 成本 |
| `ctx.systemPrompt.section()` / `agent.inject()` | 给模型加运行时上下文 | 可选：告诉模型当前 CLI 版本/登录态 |

### 4.2 可用的 Client（Web UI）能力

实查 `Slots.listSubTree` 与现成插件 `@linxin666/dsh-client-ui-skill-explorer` 的实现，**"独立页面 + 侧栏入口"是官方支持的**：

```js
// client.js（示意，来自 skill-explorer 的真实写法）
slots.inject("sidebar.panellist", () => slots.register({
  name: "sidebar.panellist", id: PANEL_ID, order: 100,
  label: () => tt("entry.label"),
}, IconComponent));

slots.inject("main", () => slots.register({
  name: "main", key: PANEL_ID,
  inject: () => ({ controller, api }),
}, PageComponent));
```

Client 与 Host 通信走同源 fetch（相对路径，`api/<plugin>/...`，因为页面 `<base href="./">` 支持子路径部署）。`webServer` 路由可返回标准 `Response`，因此 SSE/流式下载进度可做（**此项未实测，属实现期验证点**）。

### 4.3 明确做不到 / 需要替代的

| Electron 壳能力 | DSH 插件 | 替代 |
|---|---|---|
| 独立窗口、托盘、系统通知 | ❌ | 用 DSH 页面 + 会话内提示；无托盘 |
| 单实例锁 | ❌（不需要） | DSH 本身单例 |
| 开机自启 | ❌ | 交给 systemd user unit |
| 直接 `safeStorage` 加密 | ⚠️ | 用 `ctx.credentials` 记录（插件侧） |
| 打开系统文件管理器 | ⚠️ 未验证 | Host 路由里 `xdg-open`（需白名单） |
| 内嵌 WebView | ❌ | 本来 PLAN.md 也已排除 |

### 4.4 安全性：一条必须先讲清的事实

- DSH 的 bash 沙箱（bwrap）**只约束 bash 工具执行的命令**；Host 插件代码运行在 harness 进程内，用的是**当前用户的完整文件权限**（此为架构推断，见 §11-1，实现前需最小 demo 实测）。
- 也就是说：插件**能**写 `~/dev/hbx-linux`、`~/.local/share/HBuilder X`，**不受** session 的 `workspace-write` 限制。
- 因此插件必须自己做三道闸：① 安装根目录白名单（配置项显式声明）；② 破坏性动作（替换安装、删除备份）二次确认；③ 永不在日志/UI 打印 `.user.json` 的 token。

---

## 5. 推荐架构

```
┌────────────────────────── DSH Web 页面 ──────────────────────────┐
│ sidebar.panellist: "HBuilderX"                                    │
│ main(key=hbx):  [概览] [安装目录] [更新] [插件] [日志]            │
│   └─ fetch("api/hbx-desktop/...") + EventSource(SSE 进度)         │
└───────────────────────────────┬───────────────────────────────────┘
                                │ 同源 HTTP（webServer.register）
┌───────────────────────────────▼───────────────────────────────────┐
│ Host 插件（Node，宿主进程内）                                      │
│  installRegistry   安装登记表（path/version/channel/dataDir/active）│
│  serviceGuard      .lock/.processinfo 判活 + 拉起 + 版本匹配 + 重启 │
│  cliBridge         ctx.subprocess.spawn → 逐行流 → 回执判定         │
│  cliUpdater        检查→下载(续传)→MD5→暂存解压→停服→原子替换→校验  │
│  pluginManager     市场页解析→ZIP 下载→解压→npm install→reload      │
│  taskQueue         串行任务 + 取消 + 进度快照 + 日志落盘            │
│  agentTools        hbx_status / hbx_update / hbx_plugin            │
└───────────────────────────────────────────────────────────────────┘
```

### 5.1 数据模型

```ts
type InstallRecord = {
  id: string;                 // 稳定 id（uuid）
  root: string;               // 安装目录，如 ~/.local/opt/hbx/HBuilderX-5.39
  source: 'existing' | 'managed';
  channel: 'release' | 'alpha';
  version?: string;           // 读 .inst / cli version
  dataDir?: string;           // HBUILDERX_CLI_APPDATA_DIR；空=默认共享目录
  lastUsedAt?: number;
};

type PluginConfig = {
  installs: InstallRecord[];
  activeInstallId?: string;
  download: { mirror?: string; keepBackups: number; concurrency: 1 }; // 1=串行
  plugins: { autoCheckDaily: boolean; npmRegistry?: string };
  ui: { showAdvancedCommands: boolean };
};
```

- **安装目录**进 `Config`（用户在插件配置页可改，也能被 profile patch 覆盖）。
- **安装注册表**若不想让用户手改，放 `ctx.storageDomain.open(spec)` 的领域记录；两者取舍见 §10 Q3。

### 5.2 更新状态机（CLI 整包）

```
idle
 └─check→ checking ──→ up-to-date(结束)
                └──→ out-of-date
                       └─start→ downloading(断点续传, 进度)
                                  └─→ verifying(MD5 对比 x-cos-meta-md5)
                                        └─→ staging(解压到 <root>.staging-<ver>)
                                              └─→ stopping(停服务: app quit → SIGTERM → 等锁消失)
                                                    └─→ swapping(旧目录→.bak-<ver>，staging→正式)
                                                          └─→ restoring(补 compile-typescript 等)
                                                                └─→ starting(cli open + version 校验)
                                                                      ├─ok→ done
                                                                      └─fail→ rollback→ rolled-back
```

必须保留现有脚本的三条正确做法：**失败回滚**、**补回 Linux 包缺失的插件**、**替换后验证版本**。新增两条：**MD5 校验**、**取消/中断可恢复**。

### 5.3 插件安装/更新流程

1. `GET https://ext.dcloud.net.cn/plugin?name=<id>`；
2. 正则取主下载链接 `https://download1.dcloud.net.cn/hbuilderx/patch/<id>.<ver>.zip`；
3. 与 `<root>/plugins/<id>/package.json` 的 `version` 比较；
4. 下载 ZIP → 校验 MD5 → 解压到临时目录 → 备份旧目录 → 换入；
5. 若 `package.json` 有 `dependencies`：用 `<root>/plugins/npm/npm install`（可指定 `--registry` 走镜像）；
6. `cli reloadExtensions`；
7. 失败回滚旧目录，并在 UI 说明原因。

边界：只管理"用户从市场装的插件"；内置 71 个插件随整包升级，不单独更新。付费/需登录插件先不做（下载可能要求 token）。

### 5.4 自定义安装目录的两种模式

| 模式 | 行为 | 适用 |
|---|---|---|
| **共享数据目录**（默认） | `dataDir` 留空，沿用 `~/.local/share/HBuilder X` | 只有一个安装，登录态/内存参数/证书配置全部复用 |
| **隔离数据目录** | `HBUILDERX_CLI_APPDATA_DIR=<root>/../userdata-<ver>` | 多版本共存、与 wine 版冲突时；代价是登录态不共享 |

切换安装目录时：`app quit` 旧服务 → 改 `HBUILDERX_CLI_APP_DIR`/`CTL` → `cli open` → 校验版本。所有 `cli` 调用统一注入 `DISPLAY`、`XAUTHORITY`、`HBUILDERX_CLI_*`，不再依赖脚本里的 `cd`。

### 5.5 UI 五个页签（对应四项需求）

| 页签 | 内容 |
|---|---|
| 概览 | 当前安装、版本、服务状态、登录态、内存参数、磁盘余量；一键"检查更新" |
| 安装目录 | 列表（路径/版本/通道/数据目录/在用）、添加已有安装、安装到新目录、切换、移除、打开目录 |
| 更新 | 通道切换、远端版本、更新日志（ReleaseNote）、下载进度条、取消、回滚、备份管理 |
| 插件 | 已装市场插件（名称/版本/最新版）、按 ID 安装、更新、卸载、`reloadExtensions`、依赖安装日志 |
| 日志 | 服务日志 tail（带 5 分钟告警高亮）、任务历史、导出 |

---

## 6. 与现有 Electron 计划的取舍

| PLAN.md 的 P0 | DSH 插件可行性 | 备注 |
|---|---|---|
| P0-1 项目面板 | ✅ | 纯 CLI + 列表 |
| P0-2 运行 | ✅ | 流式输出 + URL 解析，逻辑同 `hbx` |
| P0-3 打包 | ✅ | 阶段解析 + 双段取消 |
| P0-4 实时日志 | ✅ | SSE + 环形缓冲；搜索/导出需自己做 |
| P0-5 打包状态与取消 | ✅ | 轮询逻辑可搬 `hbx-pack-watch` |
| P0-6 设备/截图 | ✅ | `devices list`、`screencap` |
| P0-7 配置中心 | ✅（证书密码改用 `ctx.credentials`） | 不再有 `safeStorage` |
| P0-8 状态回执 | ✅ | `hbx` 的关键词判定/空输出语义原样搬 |
| M5 托盘/通知/单实例/更新提示 | ❌ | 这是 Electron 独有价值，插件替代不了 |

**判断**：如果目标只是"在 DSH 里点点鼠标管 HBuilderX"，插件完胜（少一个 Electron 运行时、和 Agent 共用一套操作）；如果要一个**独立桌面应用**给不装 DSH 的人用，Electron 壳仍需要。

---

## 7. 工作量估算（单人）

| 阶段 | 内容 | 估时 |
|---|---|---|
| M0 | bundle 骨架：`package.json`/patch/locale/icon + Host `apply` + 空页面 + 路由 | 0.5 d |
| M1 | installRegistry + serviceGuard + cliBridge（含回执判定） | 2 d |
| M2 | cliUpdater：检查/续传/MD5/暂存/原子替换/回滚/进度 SSE | 2 d |
| M3 | pluginManager：市场页解析/ZIP 安装/更新/npm/reload | 1.5 d |
| M4 | UI 五页签（主题 token、i18n、错误态、确认弹窗） | 2.5 d |
| M5 | Agent 工具 + 自检 + 打包/安装验证 + 文档 | 1 d |
| **小计（本次四项需求）** | | **9.5 d** |
| 追加：PLAN.md P0 剩余面板 | 运行/打包/设备/配置 | +6–8 d |

对比：PLAN.md 原估的 Electron 全量是 4.5–5.5 人日，但**那不含本次新增的 CLI/插件管理**；本次四项需求本身在 Electron 里也要 3–4 天。插件方案多出来的主要是 UI 重写成本。

---

## 8. 风险与对策

| # | 风险 | 影响 | 对策 |
|---|---|---|---|
| R1 | 官方文档页/市场页改版 | 抓不到直链 | 解析失败时保留"粘贴 URL 安装"入口；版本号从 URL 解析；失败只提示不猜 |
| R2 | 磁盘峰值：更新包 1.43 GB + 解压 3.4 GB + 旧版备份 3.4 GB ≈ 8.2 GB | 更新中途 ENOSPC，装一半 | 更新前检查余量（建议 ≥ 2.5×安装体积）；解压完成即删 tarball；备份数可配（默认 1），旧备份自动清理 |
| R3 | 服务生命周期：单实例、版本不匹配、`.lock` 残留 | "未检测到已打开的HBuilder" | 判活三件套（`.processinfo` pid + `cli version` + 锁文件 mtime）；提供"强制重启服务"按钮；stale lock 自动清理（需确认） |
| R4 | Qt 网络栈在本机大面积 TLS 失败 | `installPlugin`/`update` 必失败 | **所有网络请求走 Node（undici/fetch），不走 HBuilderX** |
| R5 | 市场 ZIP 结构/依赖差异 | 装完跑不起来 | 安装后 `reloadExtensions` + 读 `.log` 检查 `can't resolve plugin`；有 `dependencies` 才 npm install |
| R6 | 长任务被 DSH 重启打断 | 下载半途而废 | 下载写 `.part` + Range 续传；任务日志落盘；重启后显示"未完成任务，继续？" |
| R7 | Host 插件越权写文件 | 误删用户目录 | 安装根白名单 + 所有破坏性操作二次确认 + 备份后再替换 |
| R8 | 抓取/替换逻辑随 CLI 版本漂移 | 新版本目录结构变化 | 替换前校验 `<root>/cli`、`HBuilderX`、`package.json` 存在；不满足则中止 |
| R9 | 付费插件/登录 | 安装失败 | P0 明确只支持免费插件；付费给出"去市场手动下载"引导 |
| R10 | DSH 版本升级导致 bundle 不兼容 | 插件不加载 | 声明 `engines.dsh`，按 `dsh-upgrade-plugin` 流程升级 |

---

## 9. 建议的落地顺序

1. **M0+M1**（2.5 d）：能显示"当前安装/版本/服务状态/登录态"，能跑任意 CLI 并给回执 —— 先把 `hbx` 脚本的体验搬进 DSH。
2. **M2**（2 d）：CLI 更新闭环，替代 `hbx-linux-update`，此时可以删掉两个脚本。
3. **M3+M4**（4 d）：插件管理与 UI 完善。
4. **M5**（1 d）：Agent 工具 + 验证 + 文档。
5. 之后再评估是否迁 PLAN.md 的打包/运行面板。

**建议的 MVP（可先做一天看效果）**：只做"概览页 + 检查更新 + 执行更新"，Host 侧复用现有脚本逻辑，验证 DSH 里跑长任务/进度/重启的体感，再决定要不要投入 UI。

---

## 10. 需要你拍板的问题

| # | 问题 | 我的建议 |
|---|---|---|
| Q1 | ~~"保持现有功能不变"具体指什么？~~ **已澄清（2026-12-14）**：指基于现有 hbx CLI 能力，在插件内实现下载/更新/运行/真机调试/H5 打包/云打包；不做 DSH 能力之外的事；仓库功能仅供参考 | 已按此范围产出开发计划 |
| Q2 | 能接受"应用寄生在 DSH 里"吗？（没有独立窗口/托盘/通知/开机自启） | 能接受则插件方案最优 |
| Q3 | 安装目录的**默认位置**？继续用 `~/dev/hbx-linux/HBuilderX`，还是新装到 `~/.local/opt/hbx/`？ | 新装到 `~/.local/opt/hbx/`，旧目录作为"已有安装"登记 |
| Q4 | 多版本共存时，数据目录**隔离还是共享**？（隔离=登录态/配置不共享） | 默认共享；检测到冲突时提示切隔离 |
| Q5 | 插件市场更新范围：只做免费插件？要不要"每日自动检查"？ | P0 只做免费 + 手动检查；自动检查放 P1 |
| Q6 | 旧脚本 `hbx` / `hbx-linux` / `hbx-linux-update` 是保留还是由插件接管后删除？ | 保留一个版本周期，插件内提供"兼容包装器生成" |
| Q7 | 备份策略：保留几个旧版本？自动清理还是只提示？ | 默认保留 1 个，超期提示清理 |

---

## 11. 调研中未验证、实现时必须先验证的点

1. Host 插件在 harness 进程内对 workspace 外路径的写权限（推论：有；需用最小 demo 实测）。
2. `ctx.webServer.register` 返回 `ReadableStream` 做 SSE 的实际行为（断线重连、背压）。
3. `ctx.subprocess.spawn` 的子进程能否继承 `DISPLAY`/`XAUTHORITY` 并成功拉起 Qt（本次是在 bash 沙箱里拉起的）。
4. DSH 页面里是否有可复用的目录选择器（`directory.browser.*` factory 是否对第三方插件开放）。
5. 市场页对需要登录的插件返回什么（401/跳登录/空包）。
6. `cli reloadExtensions` 在 Linux headless 下是否真能热加载新插件（本次命令存在但服务被 installPlugin 搞挂，未单独验证）。

---

## 附：本次调研用到的关键命令与出处

```bash
# 版本与安装
cat ~/.local/share/HBuilder\ X/.inst
HBUILDERX_CLI_APPDATA_DIR=<dir> ~/dev/hbx-linux/HBuilderX/cli version

# 更新包元信息
curl -sI https://download1.dcloud.net.cn/download/HBuilderX.5.39.2026120809.linux_x64.full.tar.gz

# 插件直链
curl -s https://ext.dcloud.net.cn/plugin?name=compile-less | grep -o 'https://download1[^"]*\.zip'
curl -sI https://download1.dcloud.net.cn/hbuilderx/patch/compile-less.1.0.4.zip
```

关键文件：

- CLI 实现：[plugin-manager/cli/cli.js](/home/loong/dev/hbx-linux/HBuilderX/plugins/plugin-manager/cli/cli.js)
- `installPlugin` 实现：[hbuilderx-cli/out/index.js](/home/loong/dev/hbx-linux/HBuilderX/plugins/hbuilderx-cli/out/index.js)
- Bash 更新逻辑参考：[hbx-linux-update](/home/loong/.local/bin/hbx-linux-update)
- 判定逻辑参考：[hbx](/home/loong/.local/bin/hbx)
- DSH 页面+路由范例：`~/.dsh/profiles/web/node_modules/@linxin666/dsh-client-ui-skill-explorer/lib/{client.js,index.js}`
