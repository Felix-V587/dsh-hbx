# dsh-hbx 插件开发计划：把 hbx-linux CLI 完整集成进 DSH

> 目标：在 DSH 内以插件形式提供 hbx-linux CLI 的**安装、更新、运行、真机调试、H5 发行、云打包、插件管理**能力。
> 边界：**只做 DSH 能力范围内的事**；不新增桌面壳、托盘、独立窗口、系统级守护。
> 依据：[DSH-PLUGIN-FEASIBILITY.md](DSH-PLUGIN-FEASIBILITY.md) 的实测结论 + 本机 CLI 命令实测。
> 基线：DSH `0.3.0-rc.1`，HBuilderX CLI `5.39.2026120809`，Ubuntu/Linux。
> 版本：v1（待评审）。

---

## 1. 目标与范围

### 1.1 交付目标

一个名为 **`dsh-hbx`** 的本地 bundle（Host + Client 两个半区），装进 DSH profile 后：

1. 在侧栏出现 **HBuilderX** 入口，点开是一个完整工作台；
2. 能**下载/更新 hbx-linux CLI**，能登记和切换**任意安装目录**；
3. 能对已导入项目执行 **运行（Web / Android 真机）**、**真机调试（设备、日志、截图、重启）**；
4. 能执行 **H5 发行** 与 **App 云打包（Android/iOS）**，含状态查询、产物下载、双段取消；
5. 能安装/更新/卸载 **hbx-linux 插件市场插件**；
6. 以上操作**同时**暴露为 Agent 工具，UI 与 Agent 走同一套实现。

### 1.2 范围（P0）

| # | 能力组 | 包含 |
|---|---|---|
| G1 | CLI 生命周期 | 检查更新、下载（续传/MD5）、替换（备份/回滚）、自定义安装目录、多安装登记与切换、服务守护 |
| G2 | 项目 | 列表、导入、关闭、切换当前项目 |
| G3 | 运行 | `launch web`、`launch app-android`、停止、`launch status` 看板 |
| G4 | 真机调试 | `devices list`、`logcat` 跟随、`screencap` 截图预览、`restart app` |
| G5 | 打包 | `publish web`（H5）、`pack`（云打包）、`pack status`、`pack artifact`、`pack cancel`、`pack certAlias`、`pack precheck` |
| G6 | 插件市场 | 列表、按 ID 安装、更新、卸载、`reloadExtensions` |
| G7 | 基础设施 | 命令注册表、流式日志、回执判定、任务队列、配置、Agent 工具 |

### 1.3 非目标（明确不做）

| 不做 | 原因 |
|---|---|
| 代码编辑 / 补全 / 语法高亮 | 编辑器仍在 Trae CN / HBuilderX GUI |
| 内嵌 WebView 预览 | DSH 是 Web UI；运行结果交给系统浏览器 |
| 托盘 / 系统通知 / 开机自启 / 独立窗口 | DSH 能力之外 |
| 自研登录（保存账号密码、自动登录） | 凭据不应落盘；P1 也只做"状态检测 + 引导" |
| uniCloud 全量子命令（60+） | P2 再评估，P0 只保留 `logcat unicloud` 的入口占位 |
| iOS 真机联调 | **已由其他方案绕过，插件不承担**（iOS 云打包仍保留） |
| 小程序全家桶（微信/支付宝/…） | G3 只做 Web + Android；其余 P1 按需 |
| Windows/macOS HBuilderX | 仅 hbx-linux |
| 修改 HBuilderX 本体 | 只读安装目录；唯一写入是 `plugins/` 下装市场插件 |

### 1.4 术语

| 术语 | 含义 |
|---|---|
| 安装（install） | 一份 HBuilderX 目录，含 `cli` 与 `HBuilderX` 可执行文件 |
| 数据目录（dataDir） | `~/.local/share/HBuilder X` 或由 `HBUILDERX_CLI_APPDATA_DIR` 指定的隔离目录 |
| 服务 | `cli open` 拉起的 Qt 常驻进程，CLI 通过命名管道与之通信 |
| 任务（task） | 一次可能长时间运行的 CLI 调用（运行/打包/更新/装插件） |
| 回执 | `▶ 开始 / 原样输出 / ✔ 完成 · 耗时 · rc / ✘ 异常 + 原因` |

---

## 2. 能力矩阵与验收标准

### 2.1 命令矩阵（已按本机 CLI 实测校准）

| 能力 | CLI 调用 | 关键参数 | 长任务 | 判定要点 |
|---|---|---|---|---|
| 版本 | `cli version` | — | 否 | 正则 `\d+\.\d+\.\d+(-alpha)?`；带 ANSI 色需剥离 |
| 项目列表 | `cli project list` | — | 否 | 解析 `^(\d+) - (.+)\((.+)\)$`；顺序不保证 |
| 导入项目 | `cli project open --path <abs>` | 绝对路径 | 否 | 成功文案 `项目导入成功` |
| 关闭项目 | `cli project close --path <abs>` | 绝对路径 | 否 | — |
| 运行状态 | `cli launch status --project <abs> --json true` | **布尔必须显式** | 否 | 去时间戳后 `JSON.parse`，取 `running[]` |
| 运行 Web | `cli launch web --project <abs> --browser Chrome` | Linux 不支持 `Built` | 是（dev server 常驻） | 输出里抓 `Local: http://…` / `ready in \d+ms` |
| 运行 Android | `cli launch app-android --project <abs> [--deviceId] [--playground] [--native-log true]` | 设备序列号 | 是 | 编译阶段关键词 + 设备安装成功 |
| 停止运行 | 终止进程（`terminate()`） | — | — | 不误报云端取消 |
| 设备列表 | `cli devices list --platform android` | `android\|ios-iPhone\|ios-simulator\|mp-harmony\|app-harmony` | 否 | **空输出 = 无设备**，不是失败 |
| 运行日志 | `cli logcat app-android --project <abs> --deviceId <id> --mode prevBuild` | `full\|lastBuild\|prevBuild` | 是（跟随） | 空输出 = 暂无日志 |
| 截图 | `cli screencap app-android --project <abs> --deviceId <id> --saveFile <abs.png>` | `--saveFile` **必填** | 否 | 校验文件存在且 PNG 头 |
| 重启应用 | `cli restart app --project <abs> --deviceId <id> [--debug true]` | 设备必填 | 否 | — |
| H5 发行 | `cli publish web --project <abs> [--webTitle] [--webDomain] [--ssr true] [--webHosting true] [--provider aliyun] [--spaceId]` | — | 是 | 产物目录 + 成功/失败关键词 |
| 云打包 | `cli pack --project <abs> --platform android,ios [--config <abs.json>] [--safemode true] [--iscustom true]` | `--config` 或纯参数 | 是 | 阶段流：检查状态→检查资源→编译→压缩→提交→队列→完成 |
| 打包预校验 | `cli pack --project <abs> --precheck true [--json true]` | 仅 uni-app x | 否 | JSON 树形结果 |
| 打包状态 | `cli pack status --project <abs>` | — | 否（轮询） | 失败文案需结合服务日志判因 |
| 异步产物 | `cli pack artifact --project <abs> --ticket <t> --json true` | ticket | 是（下载） | JSON 归一化状态 |
| 取消云打包 | `cli pack cancel --project <abs> --platform app-android\|app-ios` | 分平台 | 否 | 只取消云端，不杀本地进程 |
| 证书别名 | `cli pack certAlias --certfile <abs> --storepassword <pwd> --json true` | 密码 | 否 | JSON 数组 |
| 账号信息 | `cli user info` | — | 否 | **空输出 = 未登录** |
| 配置读写 | `cli config get --key <k>` / `cli config set --key <k> --value <v> [--type]` | — | 否 | **空/`undefined` = 未设置** |
| 装插件 | 见 §4.7（不走 `installPlugin`） | — | 是 | 解压 + npm + reload |
| 重载插件 | `cli reloadExtensions` | — | 否 | 之后读服务日志确认无 `can't resolve plugin` |
| 退出服务 | `cli app quit` | — | 否 | 等 `.lock` 消失 |

> **实测坑（必须写进实现）**：布尔参数裸传会报错。`cli launch status --json` →
> `参数 json 类型为boolean 值必须为true或false`；必须构造 `--json true`。

### 2.2 验收标准（可执行场景）

| # | 场景 | 预期 |
|---|---|---|
| A1 | 全新机器，装插件后打开页面 | 提示"未检测到 HBuilderX"，提供"安装到自定义目录" |
| A2 | 指定目录安装 5.39 | 下载进度可见、MD5 通过、目录可启动、`version` 显示 5.39 |
| A3 | 已装 5.38，检查更新 | 显示远端 5.39 + 更新日志；点更新后自动备份、替换、重启、校验 |
| A4 | 更新中途断网 | 任务标记失败，旧版本仍可启动，可续传重试 |
| A5 | 更新中途取消 | 不留下半装目录，服务回到可用状态 |
| A6 | 添加第二个安装目录并切换 | 服务重启到新版本；两套数据目录策略生效 |
| A7 | 导入项目 / 切换项目 | 列表刷新，当前项目高亮 |
| A8 | 运行 Web | 30s 内出现 `编译成功` 与 `ready in`；URL 可点击；"停止"能真正结束进程 |
| A9 | 无设备时打开设备面板 | 明确显示"无设备（检查 adb / usbmux 桥）"，不是空白 |
| A10 | 运行到 Android 真机 | 设备可选，编译日志实时，安装成功有回执；可截图并内联预览 |
| A11 | 未登录点云打包 | 不发起打包，红字"未登录"+ 可复制的 `hbx user login` 提示 |
| A12 | 云打包 | 阶段条依次点亮；完成后显示下载链接/产物路径；`pack status` 轮询不打断 |
| A13 | 编译阶段点停止 | 本地进程终止，显示"已中止（本地）"，不误报云端取消 |
| A14 | 已提交云端点取消 | 按平台调用 `pack cancel`，状态变化被捕获 |
| A15 | 安装市场插件 `compile-less` | ZIP 下载、校验、解压到 `plugins/compile-less`、reload 成功 |
| A16 | 插件有依赖（如含 node_modules 需求） | 自动 `plugins/npm/npm install`，失败有日志与回滚 |
| A17 | 任意命令失败 | `✘` 行 + 5 分钟内服务日志告警 |
| A18 | Agent 调用 `hbx_run` / `hbx_pack` | 返回结构化回执，与 UI 行为一致 |
| A19 | 插件卸载/停用 | 不残留子进程；可选择是否关闭 HBuilderX 服务 |
| A20 | 长任务运行时 DSH 刷新页面 | 任务继续，重新连上后日志与进度补齐 |

---

## 3. 总体架构

```
┌──────────────────────── DSH Web 页面（Client 半区） ────────────────────────┐
│ sidebar.panellist: HBuilderX 图标                                           │
│ main(key=hbx): 概览 · 运行 · 打包 · 插件 · 安装 · 日志                      │
│   状态: 自研 store + fetch 轮询/SSE；样式只用 --dsw-alias-* token           │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │ 同源 HTTP（相对路径 api/hbx-desktop/…）
┌──────────────────────────────────▼──────────────────────────────────────────┐
│ Host 半区（宿主进程内，Node）                                                │
│                                                                              │
│  routes.ts        路由表 + 鉴权（默认 required）+ 请求体校验                  │
│  installs.ts      安装登记表（storageDomain）+ 路径校验 + env 组装            │
│  service.ts       服务守护：判活/启动/停止/版本匹配/stale lock                │
│  cli.ts           参数构造 + ctx.subprocess.spawn + 行流 + 超时/取消          │
│  verdict.ts       回执判定：JSON 优先 → 关键词 → 空输出语义 → 服务日志        │
│  taskqueue.ts     单长任务队列 + 进度快照 + 取消句柄                          │
│  updater.ts       CLI 检查/下载/MD5/暂存/替换/回滚                            │
│  market.ts        插件市场解析/下载/解压/npm/reload                           │
│  logs.ts          环形缓冲 + SSE 广播 + 落盘                                  │
│  tools.ts         Agent 工具（复用上面所有方法）                              │
│  config.ts        Config schema（schemastery）                               │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 3.1 关键 DSH 契约（均已实查）

| 契约 | 用法 |
|---|---|
| Host 入口 | `export function apply(ctx, config)` + `export const Config` + `export const inject = ['webServer','subprocess','storageDomain','tools','credentials']`（后两者按需可选） |
| 路由 | `ctx.webServer.register({ kind:'exact', path:'/api/hbx-desktop/state', handler(req,res,peer) })`；**handler 自己持有响应生命周期，SSE 被官方支持** |
| 子进程 | `ctx.subprocess.resolveExecutable` + `spawn({argv,cwd,stdio,graceMs,signal})`；`handle.stdout` 为 `Readable`，`done` 给 exitCode/signal，`terminate()` 终止 |
| Client 槽位 | `ctx.slots.inject('sidebar.panellist', …)` + `ctx.slots.inject('main', …)`（key = 面板 id）；`dsh.client.inject` 里声明 `dsh-client-locale` 等顺序依赖 |
| Client 产物 | `window.__ModuleLoader__.load({ id, factory })`；`dsh.client.platform='web'` |
| 持久化 | `ctx.storageDomain.open(spec)` 存安装表/任务摘要；`configEditor.edit(entry, …)` 存用户配置 |
| 主题 | `--dsw-alias-*` token；不引 Host 私有组件，自写控件 |
| 版本声明 | `dsh.engines.dsh: ">=0.3.0-rc.1"` |

### 3.2 目录结构（建议）

```
dsh-hbx/
├── package.json                 # dsh.bundle.patch + dsh.client + engines.dsh
├── cordis.patch.yml             # 插入 dsh-hbx-host 行
├── icon.svg
├── locale/{en.json,zh.json}     # meta.title / meta.description / UI 文案
├── docs/DETAIL.md               # 插件详情页
├── README.md
├── src/
│   ├── shared/protocol.ts       # Client/Host 共用 DTO
│   ├── host/
│   │   ├── index.ts             # apply + 装配
│   │   ├── config.ts
│   │   ├── installs.ts
│   │   ├── service.ts
│   │   ├── cli.ts
│   │   ├── commands.ts          # 命令注册表（数据驱动）
│   │   ├── verdict.ts
│   │   ├── parsers.ts
│   │   ├── taskqueue.ts
│   │   ├── updater.ts
│   │   ├── market.ts
│   │   ├── logs.ts
│   │   ├── routes.ts
│   │   ├── tools.ts
│   │   └── paths.ts
│   └── client/
│       ├── index.tsx            # 槽位注册
│       ├── api.ts               # fetch 封装 + SSE
│       ├── store.ts
│       ├── pages/{Overview,Run,Pack,Plugins,Installs,Logs}.tsx
│       ├── components/{Card,Table,Progress,LogView,Dialog,Empty}.tsx
│       └── styles.css
├── build/build-client.mjs       # esbuild → ModuleLoader 包装
├── test/
│   ├── unit/{verdict,parsers,args,md5,versions}.test.ts
│   ├── fixtures/fake-cli.sh     # 假 CLI，覆盖各种输出/rc
│   └── integration/*.test.ts
└── tsconfig.json
```

---

## 4. 关键设计

### 4.1 执行管线（所有命令共用）

```
buildArgs(cmd, input)
  → 校验项目已导入 / 登录态 / 设备
  → ctx.subprocess.spawn({ argv:[cli, ...args], cwd: install.root,
                           env: { DISPLAY, XAUTHORITY, HBUILDERX_CLI_APP_DIR,
                                  HBUILDERX_CLI_APPDATA_DIR? },
                           stdio: { stdin:'ignore', stdout:'pipe', stderr:'pipe' },
                           graceMs: 5000 })
  → readline 逐行（补末尾换行）→ 归一化时间戳/ANSI
  → 每行：写环形缓冲 + SSE 广播 + 落盘
  → 结束时：verdict(status, lines, rc, serviceLogTail) → 回执
```

要点：

- **禁止 `exec` 缓冲**：`pack`/`launch`/`download` 全是流式。
- 子进程环境**必须显式传** `DISPLAY`、`XAUTHORITY`（`ctx.subprocess` 会清洗环境变量）。
- `cwd` 必须是安装根目录（CLI 依赖同级 `HBuilderX` 与 `plugins/`）。
- 取消：短命令 `terminate()`；打包分两段（见 §4.6）。
- 超时：查询类 30s、运行/打包 30min、下载按大小设；超时先 `terminate()` 再 SIGKILL。

### 4.2 回执判定（verdict）

判定优先级（对应 PLAN.md §3 的血泪约束）：

1. **结构化优先**：能用 `--json true` 的命令先解析 JSON（`launch status`、`pack artifact`、`certAlias`、`--precheck`）；
2. **关键词**：`不存在|失败|未登录|未检测到|无法|错误|Error|error|denied` → ✘；
3. **空输出语义表**：
   - `user info` → 未登录
   - `devices list` → 无设备
   - `config get` → 未设置
   - `logcat *` → 暂无日志
4. **rc 仅参考**（CLI 失败也常 rc=0）；
5. **服务日志兜底**：失败时 tail `~/.local/share/HBuilder X/.log`，取 5 分钟内 `[WARNING:]|[ERROR:]`。

### 4.3 服务守护

| 状态 | 判定 | 动作 |
|---|---|---|
| running | `.processinfo` 中 pid 存活 且 `cli version` 成功 | 直接执行 |
| stale | `.processinfo`/`.lock` 存在但 pid 不存在 | 提示后清理锁，再启动 |
| mismatch | `cli version` 报"不匹配/其他版本" | 用当前安装 `app quit` → 重启；必要时切隔离数据目录 |
| down | 无 `.processinfo` | `cli open`，最多等 45s |

启动方式：`ctx.subprocess.spawn({ argv:[cli,'open'], stdio:'ignore', graceMs:0 })`。
**注意**：子进程服务实例的被管范围可能连带 Qt 守护进程；卸载插件时若 `config.stopServiceOnUnload` 为真则 `cli app quit`，否则保留（默认保留，避免打断用户任务）。实现时需实测 `signals`/进程组归属，见 §7 S3。

### 4.4 安装目录管理

```ts
type InstallRecord = {
  id: string;
  root: string;                  // 含 cli 的目录
  source: 'existing' | 'managed';
  channel: 'release' | 'alpha';
  version: string;               // 读 <root>/../.inst 或 cli version
  dataDir: string | null;        // null = 共享默认目录
  addedAt: number;
  lastUsedAt: number;
};
```

规则：

- 添加已有安装：校验 `<root>/cli` 可执行、`<root>/HBuilderX` 存在，读版本；
- 安装新目录：`root` 必须可写且不在受保护路径（`/usr`、`/opt`、`~/.dsh`）内；默认 `~/.local/opt/hbx/HBuilderX-<ver>`；
- 数据目录：默认共享 `~/.local/share/HBuilder X`；切到隔离模式时用 `<root>/../userdata`，并提示"登录态/配置不共享"；
- 切换 = 停旧服务 → 更新 `activeInstallId` → 起新服务 → 校验版本；
- 所有路径写入前做 `realpath` + 白名单前缀校验，防路径穿越。

### 4.5 CLI 更新状态机

```
idle → checking → (up-to-date | out-of-date)
out-of-date → downloading(续传) → verifying(MD5) → staging(解压到 <root>.staging-<ver>)
→ stopping(app quit / SIGTERM) → swapping(旧→.bak-<ver>，staging→正式)
→ restoring(补 compile-typescript 等 EXTRA_PLUGINS) → starting → verifying
   ├─ ok → done（自动清理最旧备份，保留 N 个）
   └─ fail → rollback → rolled-back
```

- 下载：`Range: bytes=<offset>-` 续传；校验 `x-cos-meta-md5`（不可用时退回 `gzip -t`）；
- 磁盘预检：`需求 ≈ tarball*1 + 解压体积*1 + 备份体积*1`，不足直接拒绝并给出所需空间；
- 平台包差异：Linux 包不含 `compile-typescript`，替换后按旧版→wine 版顺序补回；
- 备份命名 `HBuilderX.bak-<version>`，UI 显示体积与删除按钮；
- 下载源可配 `download.mirror`，默认官方 `download1.dcloud.net.cn`。

### 4.6 打包与取消（双段）

| 阶段 | 判定 | 取消动作 |
|---|---|---|
| 本地编译/压缩 | 进程仍在，输出无"提交" | `handle.terminate()` → 回执"已中止（本地）" |
| 已提交云端 | 输出出现"提交成功/队列/Cloud Packing" | `pack cancel --platform app-android\|app-ios`（按实际平台） |

- 阶段条解析：`检查状态 → 检查资源 → 编译 → 压缩 → 提交 → 队列 → 完成`；
- 状态轮询：任务运行中每 3s `pack status`；UI 只展示状态变化，避免刷屏；
- 异步模式（uni-app x）：`pack --async true --json true` 拿 ticket，再 `pack artifact --ticket` 轮询并下载；
- 产物：下载链接可点；本地路径可"打开目录"（Host 侧 `xdg-open`，需白名单）。

### 4.7 插件市场安装/更新

```
install(name):
  1. GET https://ext.dcloud.net.cn/plugin?name=<name>
  2. 提取主下载链接 https://download1.dcloud.net.cn/hbuilderx/patch/<id>.<ver>.zip
  3. HEAD 取 content-length / x-cos-meta-md5
  4. 下载 → 校验 → 解压到 <install>/plugins/.tmp-<id>-<ver>
  5. 旧目录 → .bak-<id>-<ts>；新目录 → plugins/<id>
  6. 若 package.json 有 dependencies：<install>/plugins/npm/npm install（可配 registry）
  7. cli reloadExtensions
  8. 失败：回滚旧目录
```

- 版本比较：读 `plugins/<id>/package.json` 的 `version`；
- 市场页解析失败 → 保留"粘贴 ZIP URL"入口；
- 付费/需登录插件：提示"请到插件市场手动下载"，不尝试绕过；
- `cli installPlugin` 仅作为可选后备（本机实测失败，不作为主路径）；
- 内置 71 个插件不在此管理（随整包升级）。

### 4.8 任务队列与并发

- **单长任务**：运行、打包、更新、装插件互斥（避免端口/日志/文件互相污染）；
- 短查询（`version`、`project list`、`devices list`、`config get`）可并发；
- 任务对象：

```ts
type Task = {
  id: string; kind: 'run'|'pack'|'publish'|'update'|'plugin'|'logcat';
  project?: string; platform?: string;
  phase: string; progress?: { current: number; total?: number; unit: 'bytes'|'step' };
  status: 'running'|'succeeded'|'failed'|'cancelled';
  startedAt: number; endedAt?: number; exitCode?: number|null;
  logPath: string; receipt?: Receipt;
};
```

- 取消句柄按 kind 分派（§4.6）；
- 任务结束写 `tasks/<id>.json` 摘要，日志写 `tasks/<id>.log`（保留最近 20 个）。

### 4.9 日志与 SSE

- 每个任务一个环形缓冲（默认 5000 行）+ 追加文件；
- 路由：`GET api/hbx-desktop/stream?taskId=<id>&since=<seq>`，`text/event-stream`，事件 `{type:'line'|'phase'|'task'|'end', seq, data}`；
- 断线重连带 `since` 续传；页面刷新不丢任务。

### 4.10 HTTP API

统一前缀 `api/hbx-desktop`（**相对路径**，兼容 `<base href="./">` 子路径部署）。全部默认 `auth: required` + 同源校验。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `state` | 安装、服务、账号、项目、当前任务 |
| GET | `stream` | SSE：日志/阶段/任务 |
| POST | `installs/add` | 登记已有安装 |
| POST | `installs/create` | 下载安装到新目录 |
| POST | `installs/activate` | 切换安装 |
| POST | `installs/remove` | 移除登记（可选删文件） |
| GET | `installs/backups` | 备份列表 |
| POST | `update/check` | 检查 CLI 更新 |
| POST | `update/start` | 执行更新 |
| POST | `update/cancel` | 取消 |
| POST | `update/rollback` | 回滚到备份 |
| GET | `projects` | 项目列表 |
| POST | `projects/open` | 导入项目 |
| POST | `projects/close` | 关闭项目 |
| POST | `run/start` | 运行（web/app-android） |
| POST | `run/stop` | 停止 |
| GET | `run/status` | 当前运行平台 |
| GET | `devices` | 设备列表 |
| POST | `devices/restart` | 重启 App |
| POST | `screenshots` | 截图（返回 id） |
| GET | `screenshots/:id` | 输出 PNG |
| GET | `logcat` | 运行日志（SSE 或分页） |
| POST | `publish/web` | H5 发行 |
| POST | `pack/precheck` | 打包预校验 |
| POST | `pack/start` | 云打包 |
| POST | `pack/cancel` | 取消云打包 |
| GET | `pack/status` | 打包状态 |
| POST | `pack/artifact` | 异步产物查询/下载 |
| POST | `pack/cert-alias` | 证书别名 |
| GET | `plugins` | 已装市场插件 |
| POST | `plugins/install` | 安装 |
| POST | `plugins/update` | 更新 |
| POST | `plugins/remove` | 卸载 |
| POST | `plugins/reload` | 重载 |
| GET | `plugins/market` | 查询市场版本 |
| GET/POST | `config` | 读写配置（configEditor） |
| GET | `tasks` | 任务历史 |
| GET | `tasks/:id/log` | 任务日志 |

### 4.11 配置 schema（schemastery）

```ts
export const Config = z.object({
  activeInstallId: z.string().default(''),
  display: z.string().default(':0'),
  xauthority: z.string().default(''),
  dataDirMode: z.union(['shared', 'isolated'] as const).default('shared'),
  download: z.object({
    mirror: z.string().default('https://download1.dcloud.net.cn/download'),
    keepBackups: z.natural().default(1),
    verifyMd5: z.boolean().default(true),
  }),
  plugins: z.object({
    npmRegistry: z.string().default(''),
    autoCheck: z.boolean().default(false),
  }),
  limits: z.object({
    maxLogLines: z.natural().default(5000),
    runTimeoutMs: z.natural().default(1800_000),
    packTimeoutMs: z.natural().default(3600_000),
  }),
  stopServiceOnUnload: z.boolean().default(false),
});
```

- **安装登记表不入 Config**（避免每次增删触发插件重启），放 `storageDomain`；
- 证书密码用 `ctx.credentials`（`modifyRecord`），只在生成临时 `pack` 配置时取出；
- 生成的 `pack-*.json` 写 0600 临时文件，任务结束立即删除。

### 4.12 安全设计

| 面 | 措施 |
|---|---|
| 路由 | 默认 `auth:'required'`；写操作校验 `Origin`/`Sec-Fetch-Site` 同源 |
| 路径 | 安装根白名单 + `realpath` 校验；拒绝 `/usr`、`/opt`、`~/.dsh` |
| 命令 | 只允许注册表内的命令构造器；**不提供任意 shell 执行接口** |
| 凭据 | 账号密码不落盘不记日志；证书密码进 `ctx.credentials`；日志中 `password` 值打码 |
| 破坏性操作 | 替换安装/删除备份/卸载插件/删除目录 → 二次确认 |
| 隐私 | 永不读取或打印 `.user.json`；截图仅存本地并限权 0600 |
| 依赖 | 不引第三方运行时依赖（除 `undici` 可选）；解压优先用系统 `unzip`/`tar`，带参数校验 |

---

## 5. UI 设计

### 5.1 信息架构

| 页签 | 内容 | 主要操作 |
|---|---|---|
| **概览** | 安装卡（版本/路径/通道）、服务卡（状态/账号/内存参数/磁盘）、最近任务 | 启动/停止服务、检查更新、打开终端命令 |
| **运行** | 项目选择器、平台卡（Web/Android）、设备下拉、运行状态、日志窗 | 运行、停止、重载、截图、重启 |
| **打包** | 平台选择、证书档案、参数表单（高级折叠）、阶段条、状态、产物 | 预校验、开始、取消（本地/云端）、下载产物 |
| **插件** | 已装市场插件表（名称/版本/最新/操作）、按 ID 安装 | 安装、更新、卸载、重载 |
| **安装** | 安装列表（路径/版本/数据目录/在用）、后备列表 | 添加、新建安装、切换、删除、回滚 |
| **日志** | 服务日志 tail（告警高亮）、任务历史、导出 | 搜索、复制、导出、清理 |

### 5.2 交互规范

- 长任务必须显示进度条（有度量用确定值，无度量用不确定态）与"可取消"；
- 每个操作结束都有回执行（`✔/✘` + 耗时 + 原因）；
- 空态必须解释原因（无设备/未登录/无项目/无日志）；
- 破坏性操作使用 Modal，默认焦点在"取消"，Esc 关闭；
- 所有可见文案走 Client locale；
- 只使用 `--dsw-alias-*` 主题 token；类名加 `hbx-` 前缀；不写 DOM 到 body 外。

---

## 6. Agent 工具

与 UI 共用同一套 Host 方法（`user-actions` 原则）：

| 工具 | 参数 | 返回 |
|---|---|---|
| `hbx_status` | — | 安装/服务/账号/项目/当前任务 |
| `hbx_install` | `{path?, channel?, version?}` | 安装/登记结果 + 版本 |
| `hbx_update` | `{installId?, channel?}` | 检查结果；`apply:true` 时执行 |
| `hbx_project` | `{action:'list'\|'open'\|'close', path?}` | 项目列表/结果 |
| `hbx_run` | `{project, platform:'web'\|'app-android', deviceId?, options?}` | 任务 id + 早期日志 |
| `hbx_stop` | `{taskId?}` | 停止结果 |
| `hbx_devices` | `{platform?}` | 设备列表 |
| `hbx_screenshot` | `{project, platform, deviceId?, fullPage?}` | 文件路径 |
| `hbx_pack` | `{project, platform, config?, safemode?, iscustom?}` | 任务 id + 阶段 |
| `hbx_pack_query` | `{project, action:'status'\|'cancel'\|'artifact', platform?, ticket?}` | 状态/产物 |
| `hbx_publish_web` | `{project, webTitle?, ssr?, webHosting?}` | 产物路径 |
| `hbx_plugin` | `{action:'list'\|'install'\|'update'\|'remove', name?, installId?}` | 结果 |

工具输出统一为 `{ ok, receipt, data?, error? }`，失败带真实原因与服务日志摘要。

---

## 7. 先做的技术验证（Spike，M0 期间完成）

| # | 验证 | 通过标准 | 失败时的退路 |
|---|---|---|---|
| S1 | Host 插件写 workspace 外路径 | 能创建/替换 `~/.local/opt/hbx` 下目录 | 退到 `$DSH_HOME/hbx/installs`，安装到 DSH 数据区 |
| S2 | `ctx.webServer` SSE 长连接 | 页面收到逐行事件，断线重连补发 | 退到 500ms 轮询 + 分页拉日志 |
| S3 | `ctx.subprocess` 起的 Qt 服务是否被插件卸载连带杀死 | 明确进程组归属 | 服务启动改用 `node:child_process` + `detached`，仅 CLI 调用走 subprocess |
| S4 | 子进程继承 `DISPLAY`/`XAUTHORITY` 能起 Qt | `cli version` 成功 | 要求配置 `DISPLAY`，或文档要求 `xvfb-run` |
| S5 | Client bundle 构建产物被 DSH 加载 | 侧栏出现入口、页面渲染 | 先用纯 JS + `React.createElement`，暂不引入构建链 |
| S6 | `storageDomain` 可用 | 能读写安装表 | 退回 JSON 文件（0600） |

---

## 8. 里程碑与任务分解（WBS）

> 估时单位：人日（单人、6 小时/日）。依赖列中的任务必须先完成。

### M0 骨架（0.5 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T0.1 | bundle 清单/patch/locale/icon/详情页 | 0.2 | — | 可被 Plugin Manager 识别 |
| T0.2 | Host `apply` + Config + 空路由 + 健康检查 | 0.2 | T0.1 | `state` 可返回 |
| T0.3 | Client 构建链 + 侧栏/主面板空页 | 0.1 | T0.1 | 页面可见 |

### M1 CLI 生命周期（3 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T1.1 | 安装登记表（storageDomain）+ 添加/校验/版本读取 | 0.5 | T0.2 | `installs/add` |
| T1.2 | 服务守护（判活/启动/停止/stale/mismatch） | 0.5 | T1.1 | `state` 服务状态正确 |
| T1.3 | 更新检查（文档页解析 release/alpha） | 0.3 | T0.2 | `update/check` |
| T1.4 | 下载器（续传 + MD5 + 进度 SSE） | 0.7 | T1.3,S2 | 进度可见 |
| T1.5 | 暂存/替换/回滚/补插件/重启校验 | 0.7 | T1.4,T1.2 | 更新闭环 |
| T1.6 | 备份管理与磁盘预检 | 0.3 | T1.5 | 备份列表/清理 |

### M2 命令台与回执（2 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T2.1 | 命令注册表 + 参数构造（布尔显式、路径绝对） | 0.5 | T1.2 | 任意命令可跑 |
| T2.2 | spawn 流式 + 归一化 + 补换行 | 0.5 | T2.1 | 实时日志 |
| T2.3 | verdict + 空输出语义 + 服务日志兜底 | 0.5 | T2.2 | 每条命令有回执 |
| T2.4 | 任务队列 + 取消 + 任务落盘 | 0.5 | T2.2 | 并发正确 |

### M3 项目与运行（1.5 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T3.1 | 项目列表/导入/关闭/切换 | 0.3 | T2.3 | 项目面板 |
| T3.2 | `launch web` + URL 解析 + 停止 | 0.5 | T2.4 | A8 |
| T3.3 | `launch app-android` + 设备选择 + 编译日志 | 0.5 | T3.2 | A10 前半 |
| T3.4 | `launch status --json true` 运行看板 | 0.2 | T3.1 | 当前运行平台 |

### M4 真机调试（1.5 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T4.1 | `devices list` 三平台 + 空态语义 | 0.3 | T2.3 | A9 |
| T4.2 | `logcat` 跟随（增量/模式切换） | 0.5 | T2.4 | 日志窗 |
| T4.3 | `screencap` 保存 + 路由输出 PNG + 内联预览 | 0.4 | T2.3 | 截图卡 |
| T4.4 | `restart app`（含 debug 选项） | 0.3 | T3.3 | 重载按钮 |

### M5 H5 发行与云打包（3 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T5.1 | `publish web` 参数表单 + 产物定位 | 0.6 | T2.4 | H5 发行 |
| T5.2 | 打包配置构造（`--config` 生成 + 纯参数两路） | 0.6 | T2.1 | 表单可用 |
| T5.3 | 证书档案（`certAlias` + credentials 存储） | 0.5 | T5.2 | 证书选择 |
| T5.4 | `pack` 提交 + 阶段条 + 异步 ticket | 0.7 | T5.2 | A12 |
| T5.5 | `pack status` 轮询 + `pack artifact` 下载 | 0.4 | T5.4 | 产物 |
| T5.6 | 双段取消 + 预校验 | 0.2 | T5.4 | A13/A14 |

### M6 插件市场（3 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T6.1 | 市场页解析 + 版本比较 + ZIP URL | 0.7 | T2.1 | `plugins/market` |
| T6.2 | 下载/校验/解压/备份/回滚 | 0.7 | T6.1,T1.4 | 安装可用 |
| T6.3 | 依赖安装（`plugins/npm/npm install`）+ reload | 0.5 | T6.2 | A16 |
| T6.4 | 已装列表/更新/卸载 UI | 0.8 | T6.2 | 插件面板 |
| T6.5 | 支付/登录类插件引导 + 错误文案 | 0.3 | T6.4 | 边界清晰 |

> 实现进度（M5/M6）：T5.1–T5.6 的命令、后台任务、阶段轮询与产物解析已接入（T5.3 证书密码只作单次请求传递，未做 credentials 存储；表单未覆盖 webTitle/webDomain/ssr 等全部参数）。T6.2–T6.4 已实现（直接 ZIP URL 下载、MD5 校验、解压、备份/回滚、bundled npm 依赖安装、reloadExtensions、已装列表与卸载）；T6.1 的市场页解析可用（能取到数字 id 与直链），但 `ext.dcloud.net.cn` 的下载接口要求 DCloud 登录，页面已不再内嵌 ZIP 直链，因此按 id 安装会给出明确的登录提示，登录态自动化留给后续；T6.5 的边界文案已完成。

### M7 UI 打磨（3.5 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T7.1 | 布局/主题 token/i18n/响应式 | 1.0 | T0.3 | 六个页签成型 |
| T7.2 | 日志视图（搜索/复制/导出/虚拟滚动） | 1.0 | T2.2 | 可用日志窗 |
| T7.3 | 状态卡/空态/错误态/确认弹窗 | 0.8 | T7.1 | A1/A9/A11 |
| T7.4 | 快捷键与可访问性（焦点、Esc、aria） | 0.7 | T7.3 | 体验达标 |

### M8 Agent 工具、验证与交付（2 d）

| ID | 任务 | 估时 | 依赖 | 交付 |
|---|---|---|---|---|
| T8.1 | 12 个 Agent 工具 + 与 UI 对齐 | 0.6 | M3–M6 | A18 |
| T8.2 | 自检/诊断页（插件缺失、端口、内存参数、磁盘） | 0.4 | T2.3 | 自检卡 |
| T8.3 | 手工验收矩阵 A1–A20 | 0.6 | 全部 | 验收报告 |
| T8.4 | 详情页/README/图标/帮助文案 | 0.4 | T7.1 | 可分发 |

### 汇总

| 里程碑 | 人日 |
|---|---|
| M0 骨架 | 0.5 |
| M1 CLI 生命周期 | 3.0 |
| M2 命令台 | 2.0 |
| M3 项目与运行 | 1.5 |
| M4 真机调试 | 1.5 |
| M5 H5 与云打包 | 3.0 |
| M6 插件市场 | 3.0 |
| M7 UI 打磨 | 3.5 |
| M8 工具与交付 | 2.0 |
| **合计** | **20.0** |

> 单人约 **4 周**；若 UI 与 Host 并行（2 人），约 **2.5–3 周**。
> **MVP（M0–M2）5.5 人日**：装/更/跑任意命令，已能替代现有 4 个脚本的核心价值。

### 8.1 排期建议（单人，4 周）

| 周 | 里程碑 | 周末可演示的能力 |
|---|---|---|
| W1 | M0 + M1 + M2 | 插件出现在侧栏；能安装/更新 CLI；能对任意命令给回执（MVP） |
| W2 | M3 + M4 | 项目导入、运行 Web、Android 真机运行、设备/日志/截图/重启 |
| W3 | M5 + M6 | H5 发行、云打包全流程（含取消/产物）、市场插件安装更新 |
| W4 | M7 + M8 | 六个页签打磨、Agent 工具、A1–A20 验收、文档与详情页 |

2 人并行时的切分：Host 负责 M1/M2/M5/M6，Client 负责 M7 与各页交互；M3/M4 由 Host 出接口、Client 接页面，接口先行。

### 8.2 完成定义（DoD）

一个里程碑算完成，必须同时满足：

1. 对应代码合入并通过 `typecheck` + 单元测试；
2. 该里程碑的验收场景在真实 HBuilderX 上跑通（iOS 真机联调不在范围内）；
3. 所有新命令都有回执（`▶/✔/✘`）与失败原因；
4. 错误路径有可读文案，且不会留下半完成状态（目录/进程/任务）；
5. 新增可见文案已进入 `locale/*.json`；
6. 详情页/DETAIL.md 中的描述与实际行为一致（只写已验证的行为）。

---

## 9. 测试计划

### 9.1 单元测试

| 模块 | 用例 |
|---|---|
| `parsers` | 项目列表（含空格/中文名）、设备列表（空/多设备）、`launch status` JSON（带时间戳）、打包阶段、dev server URL、logcat 行 |
| `verdict` | 关键词命中、空输出语义、rc=0 但失败、服务日志兜底、JSON 优先 |
| `args` | 布尔显式值、路径绝对化、互斥参数（`--file`/`--uni_module`）、非法值拒绝 |
| `updater` | 版本比较（含 alpha）、MD5 不匹配、磁盘不足、回滚 |
| `market` | 页面解析（主链接/历史版本）、版本比较、ZIP 结构校验 |
| `service` | stale lock、mismatch、启动超时 |

### 9.2 集成测试

- **假 CLI fixture**：`test/fixtures/fake-cli.sh` 按 `argv` 返回预置输出与 rc（含空输出、错误文案、流式多行），Host 全链路跑通；
- **假市场页**：本地 HTTP server 返回样例 HTML，验证解析与下载路径；
- **SSE**：用 `node:http` 客户端订阅，验证断线重连 `since`。

### 9.3 手工验收

按 §2.2 的 A1–A20 逐条执行，记录：命令、原始输出、回执、截图。iOS 真机联调不在验收范围；iOS 云打包只验收提交/查询链路。

### 9.4 回归清单

每次改动后至少跑：A2（安装）、A3（更新）、A8（运行 Web）、A12（云打包）、A15（装插件）、A17（失败回执）。

---

## 10. 风险与对策

| # | 风险 | 影响 | 对策 |
|---|---|---|---|
| R1 | 官方文档页/市场页改版 | 更新/装插件失败 | 解析失败即降级为"粘贴 URL"；不猜；提示上报 |
| R2 | 磁盘峰值 ≈ 8.2 GB | 更新中途 ENOSPC | 预检 + 解压后删包 + 备份数可配 |
| R3 | 服务单实例/版本不匹配/stale 锁 | "未检测到已打开的HBuilder" | 三件套判活 + 强制重启 + 隔离数据目录 |
| R4 | Qt 网络栈不稳（本机 TLS 失败） | 依赖 CLI 联网的能力失败 | 所有网络走 Node；CLI 只做本地操作 |
| R5 | `ctx.subprocess` 对 Qt 守护进程的归属不明 | 插件卸载误杀服务 | Spike S3；退用 `detached` 启动 |
| R6 | DSH 重启打断长任务 | 下载/打包中断 | 续传 + 任务落盘 + 页面重连恢复 |
| R7 | Host 插件可写任意路径 | 误删 | 白名单 + 二次确认 + 先备份 |
| R8 | 输出文案随版本漂移 | 解析器失效 | 未知输出原样展示 + 版本告警 + 可上报 |
| R9 | 证书密码落盘 | 安全事故 | `ctx.credentials` + 0600 临时文件 + 用完即删 |
| R10 | 小程序能力不完整 | 用户预期落差 | 页面明确标注"当前不支持"；iOS 真机联调已由外部方案承担，不在此列 |
| R11 | Client bundle 构建与 DSH HMR 不同步 | 改动不生效 | 开发期用自带 watch；验收用重装/重启 |

---

## 11. 交付与上线

1. **本地 bundle 安装**：Plugin Manager → 添加插件 → 选目录 → 启用；
2. **冒烟**：A1、A2、A8、A12、A15；
3. **替换旧脚本**（可选）：确认插件稳定 1 周后，再删除 `hbx-linux` / `hbx-linux-update`；
   保留 `hbx`（回执包装）与 `hbx-pack-watch` 作为终端备用；
4. **文档**：README（安装/配置/常见问题）、DETAIL.md（详情页）、release notes；
5. **回滚**：插件禁用即回到 CLI 原生用法，不影响 HBuilderX 本体。

---

## 12. 开放问题（评审时定）

| # | 问题 | 建议 |
|---|---|---|
| Q1 | 安装根默认位置 | `~/.local/opt/hbx/`，旧目录登记为 existing |
| Q2 | 数据目录默认 | 共享；冲突时提示切隔离 |
| Q3 | 插件数据根 | `$DSH_HOME/hbx/`（可配），需 S6 验证 |
| Q4 | 是否做 `user login` 表单 | P0 不做；只做登录态检测 + 命令复制 |
| Q5 | 是否做自动检查更新 | P0 手动；P1 每日 |
| Q6 | iOS 真机联调 / 小程序 | iOS 真机联调已绕过，不纳入；小程序 P1 按需 |
| Q7 | 保留备份个数 | 默认 1 |
| Q8 | 是否需要"兼容包装器生成" | 可选，P2 |

---

## 附录 A：本机实测样例（解析器依据）

```
$ cli project list
1 - uniapp-scs(UniApp_VUE)
2 - uni-smoke(UniApp_VUE)

$ cli project open --path /home/loong/projects/skyman/uniapp-scs
项目导入成功

$ cli launch status --project <abs> --json true
15:49:07.346 {"success":true,"project":"uniapp-scs","path":"<abs>","running":[]}

$ cli launch status --project <abs>
15:49:07.544 项目 uniapp-scs 当前没有正在运行的平台

$ cli devices list --platform android
（空输出）

$ cli user info
app@iclip365.com

$ cli config get --key node.run.memoryParam
6144

$ cli pack status --project <abs>
15:48:47.324 查询打包状态失败

$ cli logcat pack
15:48:47.499 打包控制台暂无日志
```

## 附录 B：打包配置样例结构

```json
{
  "project": "/abs/project",
  "platform": "android",
  "iscustom": false,
  "safemode": false,
  "android": {
    "packagename": "com.example.app",
    "androidpacktype": 0,
    "certalias": "alias",
    "certfile": "/abs/cert.keystore",
    "certpassword": "<secret>",
    "storepassword": "<secret>",
    "channels": "",
    "antiResignAppid": false,
    "antiResignPackageName": false,
    "antiResignCertificate": false
  },
  "ios": {
    "bundle": "com.example.app",
    "supporteddevice": "iPhone",
    "profile": "/abs/profile.mobileprovision",
    "certfile": "/abs/cert.p12",
    "certpassword": "<secret>"
  }
}
```

> 现有 `~/dev/hbx-linux/pack-configure.json` 中证书密码为明文，插件改为 `ctx.credentials` 管理，生成临时 0600 文件后即用即删。

## 附录 C：关键 CLI 环境变量

| 变量 | 用途 |
|---|---|
| `HBUILDERX_CLI_APP_DIR` | 声明期望安装目录，参与版本匹配 |
| `HBUILDERX_CLI_APPDATA_DIR` | 自定义数据目录（隔离多版本） |
| `HBUILDERX_CLI_CTL` | 显式控制管道 |
| `HBUILDERX_CLI_ALLOW_MISMATCH=1` | 跳过不匹配判定（谨慎） |
| `DISPLAY` / `XAUTHORITY` | Qt 运行必需（子进程环境需显式传入） |
