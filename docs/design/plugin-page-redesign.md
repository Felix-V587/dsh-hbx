# HBuilderX 插件页 · 布局重设计方案

状态：**v2 · 已确认并实施（2026-12-15）**。实施记录见 §10。
配套静态设计稿：[docs/design/plugin-page-redesign.html](./plugin-page-redesign.html)（浏览器直接打开，右上角可切换深色；纯静态演示，不连接 HBuilderX）。

---

## 1. 现状问题（audit 结论）

当前页面（`dsh-hbx/client.js`）是 11 张平铺卡片，主要问题：

| 问题 | 现状 | 影响 |
| --- | --- | --- |
| 无信息分层 | 安装/服务/账号/自检/项目/运行/设备/发行/打包/市场 11 张卡片同权重平铺，视觉密度均匀 | 找不到重点，高频动作（运行、交付）和低频动作（环境维护）混在一起 |
| 状态不可见 | 服务、账号、登录、设备状态分散在各卡片内部 | 打包失败时用户不知道是不是没登录——线索散落 |
| 日志无处安放 | 运行日志、打包日志、市场安装日志三套互不关联，云打包状态只在一张卡片上（`client.js:1036-1040`） | 发行/打包/市场安装共用 `packTaskId/packLog`，互相污染 |
| 安装表单歧义 | 单个输入框同时承担「添加已有目录」和「下载安装」两个动作（`client.js:640-660`） | 用户不知道点哪个按钮、会发生在哪 |
| 操作缺少防护 | 市场卸载无确认（`client.js:1161`） | 危险操作一击即中 |
| 遗留内容 | 「能力进度」11 个硬编码里程碑 chip（`client.js:1242-1274`） | 占一整张卡片，属于开发过程产物 |

## 2. 设计方向

一句话：**把「工具台」变成「工作台」** —— 以任务（运行/交付/安装）为一等公民，环境配置退到底层；页面顶部用一条五段状态栏回答「现在能不能开工」。

设计原则：

1. **先看状态，再做事** —— 顶部 Preflight 状态栏（安装/服务/账号/项目）是页面唯一的花哨装置，每段可点击直达对应操作；全页只用它一处承载「仪表感」。
2. **一次一个任务焦点** —— 日志按任务归组：任务头（状态 pill + 类型）在上，日志在下，操作按钮贴着任务头。杜绝多任务共用一个日志池。
3. **危险操作就地确认** —— 卸载插件改为行内两步确认（点「卸载」→ 展开确认条 →「卸载插件 / 保留」），不用弹窗。
4. **克制** —— 品牌色只做三件事：选中 tab 下划线、focus 环、行内链接；主按钮用系统中性黑/白反色（与 DSH 按钮规范一致），不用彩色大按钮。

## 3. 信息架构：11 张卡片 → 4 个视图

```
┌ HBuilderX ────────── [安装|服务|账号|项目|设备] 状态栏 ── 重新检测 ┐
├ Tab: 开发 │ 交付 │ 插件(n) │ 环境 ────────────────────────────┤
│                                                                │
│ 开发   项目选择器 + 运行 Web/Android + 运行日志 + 设备列表/调试日志 │
│ 交付   左：H5发行/云打包 切换 + 表单   右：唯一交付任务面板(固定)    │
│ 插件   左：已安装列表(行内卸载确认)     右：按 ID 安装/更新 + 任务日志│
│ 环境   安装管理 │ 服务+账号 │ 自检 │ 数据与关于                    │
└────────────────────────────────────────────────────────────────┘
```

各视图与现有数据一一对应；本轮另补了两项最小 host 能力（多平台设备查询、移除安装时可选删除目录），见 §8：

- **开发** = 现状 `project/run/devices/devlog` 卡片合并。项目下拉下方直接显示路径；运行按钮两个（Web / Android）；运行日志收在「任务区」里（状态 pill + 类型 + 清空）；设备列表每行：名称、平台徽标（Android / iOS…）、`deviceId · 版本`、截图/重启/跟随日志，「跟随日志」从此**带 deviceId**（后端 `log/start` 已支持 `deviceId`，`index.js:714-736`，现状只取第一台设备）。
- **交付** = 现状「H5 发行 / 云打包」两张卡片合一。左侧模式切换（分段控件）+ 对应表单；右侧是**唯一**的任务面板：打包任务存在时固定显示（状态、阶段文案 `stage · message`、取消按钮、日志），H5 与云打包共用，不再互相污染。空态文案「还没有交付任务。选择左侧方式开始」。
- **插件** = 市场/安装卡片重组。左列表（名称、版本、插件 ID、卸载），右表单（插件 ID + 查询回显信息卡、下载地址可选、安装或更新）。市场安装产生的任务日志收在本视图底部「安装任务」面板，状态/类型/备注三件套与交付一致。卸载行内确认。空态引导去右侧装第一个。
- **环境** = 安装管理、服务、账号、自检、关于。安装管理左「当前在用」（版本大字 + 通道/目录 + 检查更新）右「其他来源」（检测未登记条、添加目录、下载安装——**两个输入框拆开**，各有标签）；服务/账号并排两栏；账号未登录显示表单、已登录显示账号与「退出登录」；自检用圆点网格（保留 summary 文案）。

## 4. 顶部状态栏（Preflight Rail）

五段：安装 / 服务 / 账号 / 项目 / 设备，每段三行：

```
安装          服务          账号          项目          设备
● 在用        ● 运行中      ● 已登录      ● uniapp-scs  ● 2 台在线
5.39.20261…   PID 4821      loong         当前项目      Android 1 · iOS 1
```

- 任一段非 ok（锁残留、未登录、未选项目）→ 圆点变警示色，该段即「为什么开不了工」的入口。
- 点击行为：安装/服务/账号 → 跳「环境」视图并锚到对应区块；项目 → 跳「开发」视图。
- 「重新检测」按钮固定右上，旋转反馈 + toast 汇报结果。
- 锁残留态示例：服务段显示 `● 锁残留（服务未运行）`，点击直达环境·服务区，那里有「启动服务」。
- **设备段（审查新增）**：聚合显示在线设备数与平台构成（`Android 1 · iOS 1`）；任一平台查询失败不阻塞其余平台，个别失败时该段降级为 `部分平台不可用` 并可点进设备列表看明细。点击直达开发·设备列表。

## 5. 设计令牌

全部映射 DSH 系统 alias（浅色实测值，深色对应 `[data-theme=dark]`），无自造色：

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--dsw-alias-bg-base / layer-1 / layer-2` | `#fff / #fff / #f5f6f7` | 页面底 / 卡面 / 日志与内嵌底 |
| `--dsw-alias-border-l1 / l2` | `rgba(0,0,0,.045) / .10` | 分隔线 / 控件描边 |
| `--dsw-alias-label-primary / secondary / tertiary` | `#0f1115 / rgb(97,102,107) / rgb(129,133,140)` | 正文 / 辅助 / 弱说明 |
| `--dsw-alias-brand-primary` | `rgb(15,17,21)` | 主按钮底（深色下为 `#f9fafb` 反白） |
| `--dsw-alias-state-business-primary` | `rgb(65,118,230)` | 仅：选中 tab 下划线、focus 环（深色 `rgb(122,170,255)`） |
| `--dsw-alias-state-success/warn/error/idle-primary` | `#22c55e / #f59e0b / #ec1313 / rgb(162,164,166)` | 状态点与 pill |

- 字体：DSH 系统无衬线栈；日志/路径/版本号用等宽（JetBrains Mono 类），tabular-nums。
- 圆角：卡片 12px、控件 8px；状态 pill 6px。不投影，靠 1px 边线分层。
- 响应式断点：900px 双栏变单栏；680px 状态栏折两列（最后一项通栏）、按钮拉通、输入框 16px（防 iOS 缩放）。

## 6. 交互与状态规则

| 场景 | 规则 |
| --- | --- |
| 任务状态 | 统一 pill：运行中(warn) / 已完成(success) / 失败(error) / 空闲(tertiary)；运行中才出现「取消/停止」按钮 |
| 设备平台 | `devices list` 按 CLI 支持的平台各查一次（`android` / `ios-iPhone` / `ios-simulator` / `mp-harmony` / `app-harmony`，见 `dsh-hbx/host/commands.js:20` `PLATFORMS`），合并去重后展示；每行加平台徽标 |
| 日志 | `<pre>` 可滚动（max-height 220–290px）、可聚焦（键盘可滚动），保留现状「清空」 |
| 卸载确认 | 行内展开确认条（danger 底 + 左侧 2px 红线），文案说明备份行为：`原目录会保留为备份`（对应 `index.js:453` 的 `.removed-*` 备份逻辑） |
| 市场安装失败 | 任务面板给出两条出路：填直链 zip，或登录后重试（复用 `installPluginTask` 的失败文案） |
| 只填 ID 安装 | 提交前不拦截；失败后日志里说明原因——现状语义就是「市场页要登录则失败」，UI 不假装成功 |
| 空态 | 全部给动作指引（如设备空：标题 `未检测到设备`，提示 `连接设备并开启 USB 调试后点「刷新设备」重试。`） |
| 全局错误 | 顶部红色横幅（role=alert），替换现状零散 alert |
| 移除其他安装（审查新增） | 「其他安装」行加「移除」→ 行内两步确认：说明「从注册表移除」，附勾选项「同时删除安装目录」显示完整路径；勾选才删文件（已实现的 host 能力，见 §8） |
| 当前工作空间快捷导入（审查新增） | 开发视图在项目栏上方读取 DSH 当前 main session 的 `cwd`；仅当 host 判定该目录确实是 uni-app / uni-app x 项目且尚未导入时，显示「当前工作空间」与「快捷导入」。识别规则：`manifest.json` 与 `pages.json` 同目录存在且 `pages.json` 含 `pages` 数组；`manifest.json` 含 `uni-app-x` 节点判为 uni-app x，否则含经典平台键或 `__UNI__` appid 判为 uni-app；兼容 JSONC 注释与 CLI 工程的 `src/` 布局。点击复用 `/projects/open`；导入后项目路径从 `HBuilder X.ini` 的反向解析结果中补齐，项目即变为可选 |
| 账号登录 / 退出（新增） | 环境页账号区按 `state.account.loggedIn` 分支。未登录：DCloud 账号（trim）、密码（原样）、可选国际区账号，提交 `POST /account/login`；空值在客户端预校验，失败只在区块内显示（`role=alert`），不污染全局错误。已登录：显示账号与「退出登录」，调用 `POST /account/logout`；退出失败保留登录态。密码只传给当次 `cli user login`，不写入注册表、任务元数据、日志或回执 |

## 7. 无障碍与质量底线

- Tab 键盘导航：四视图为标准 `role=tablist`，左右/Home/End 循环，`aria-selected` 管理。
- 卸载确认展开后焦点移入「卸载插件」，取消后焦点还给「卸载」。
- 日志区 `tabindex=0` + `aria-label`；toast 用 `role=status`（错误用 `alert`）。
- `prefers-reduced-motion` 全量降级；focus 环全局可见（2px business 色）。
- 设计稿深浅两套已截图验证：[dev-dark](./assets/dev-dark.png) / [console-dev-light](./assets/console-dev-light.png)。

## 8. 迁移说明（实施时的改动面）

| 项 | 处理 |
| --- | --- |
| 「能力进度」11 chips（`client.js:1242-1274`） | **删除** |
| 单输入框双动作（`installs/add` vs `installs/create`，`client.js:640-660`） | 拆成两个带标签的输入行 |
| 全局「跟随 Android 日志」（只绑 `devices[0]`） | 移到设备行，带 `deviceId` |
| 市场/交付共用 `packLog` | 市场任务日志独立面板；交付任务面板只承载 publish/pack |
| 设备多平台（审查新增） | 已实现：`/hbx/devices` 接受 `platforms` 或 `platform` 参数，缺省查询 `DEVICE_PLATFORMS` 全部平台；逐个平台查询后按 `platform:id` 去重合并，返回 `{ok, devices, platformErrors, receipt}`；`parseDevices` 透传 `platform`；`hbx_devices` 工具同步支持 `platform` 参数 |
| 删除安装环境（审查新增） | 已实现：`installs/remove` 增加 `deleteFiles`（仅 UI 勾选时传）。删除时先移入 `<dataRoot>/trash/`，成功后立即清理（跨文件系统回退到同目录临时名）；写注册表失败会移回原目录；清理失败返回 `cleanupWarning`。护栏：拒绝删除在用安装、拒绝过浅路径（家目录/根目录/数据根目录校验）、拒绝在任务运行或该安装服务运行时删除 |
| 视图切换 | 用 `sessionStorage` 记住当前视图与项目（键 `hbx.view` / `hbx.project`），刷新可回位；不使用 hash，避免与 DSH 自身路由争用 |
| 任务日志 | 运行、设备日志、交付、市场安装各自独立 SSE 流与任务 ID；任务结束后刷新状态；云打包在交付任务运行期间轮询 `/pack/status` |
| 当前工作空间快捷导入（审查新增） | 新增只读 host 路由 `GET /projects/detect?path=`（不要求活跃安装），返回 `{ok, appType, manifestPath, projectPath, reason}`；`host/projects.js` 实现 JSONC 解析与 uni-app / uni-app x 判定；客户端通过 slot 标准 prop `useSessions` 取 `retainedBy.mainView > 0` 的会话 `cwd`。无活跃安装、无当前会话路径、未识别或已导入/已选中时入口隐藏 |
| 项目列表路径（修复） | `/projects` 与 `hbx_project` 的 `list` 共用 `attachProjectPaths(projects, paths)`，按目录名将 CLI 项目名关联到 `HBuilder X.ini` 的 `[workspace]` `projects\N\path`；旧 `prefs` 文件作为兼容回退。修复后快捷导入的项目在列表中具有绝对 `path`，可自动选中并运行 |
| 会话视图 tab 入口（调整） | DSH 没有在视图 tabs 后插入独立按钮的官方 slot；注册 `conversation.view` 的 `id: 'hbx'`、`order: 50`（内置顺序为 chat 0 / trajectory 10 / bili-context 30 / stats 40），label 为「HBuilderX」。该视图直接渲染插件页面（`HbxConversationView` 把 slot 标准 props 透传给 `Overview`，其中 `useSessions` 可供工作空间快捷导入使用），点击 tab 后内容原位展示，不再切回 chat 或打开主面板；窄宽度折叠进 More 菜单时同样原位展示。侧栏入口保留 |
| 账号登录 / 退出（新增） | 新增 `host/account.js`：检测 `.user.json` 的 `account` 键，构造 `user login/logout` 参数，登录/退出后等待并确认账号状态；错误与回执对密码脱敏。`index.js` 新增 `POST /account/login` 与 `POST /account/logout`（成功返回最新 state，失败返回错误）。客户端环境页据登录态在表单与退出按钮间切换 |
| 其余 | 重排 + 换皮；除上述 host 补充外，接口路径与载荷保持兼容 |

## 9. 决策点（已审查确认）

1. **状态栏五段**：加「设备」第五段，列出设备并按类型区分（iOS / 安卓等）→ 已并入 §3、§4 与 §8（需扩展 `/hbx/devices` 多平台查询）。
2. **市场安装任务面板**：按建议放插件视图底部。
3. **卸载行内确认**：确认采用；并新增「移除已安装 HBuilderX CLI 环境」能力（行内确认 + 可选删除目录以释放磁盘，需 host 增加 `deleteFiles`，护栏见 §8）。
4. Tab 命名：`开发 / 交付 / 插件 / 环境` 维持。
5. 「能力进度」删除：确认。

## 10. 实施记录（2026-12-15）

- 客户端：`dsh-hbx/client.js` 重写为四视图（开发 / 交付 / 插件 / 环境）+ 五段状态栏，样式以 `.hbx` 作用域注入，沿用 DSH 别名令牌与等宽字体回退。
- 任务流：运行、设备日志、交付、市场安装各自持有任务 ID 与日志，互不覆盖；SSE 监听 `line` / `end`，结束后拉取最新状态。云打包运行期间轮询打包状态并提供取消入口。
- 设备：`/devices` 默认查询全部支持平台，设备行带平台徽标与对应截图/日志平台参数；部分平台失败时保留成功平台结果并在页面内展示失败原因。
- 安装与插件：移除安装和环境卸载均改为行内两步确认；移除安装可选择同时删除目录，市场卸载沿用原有备份语义。
- 工作空间快捷导入：开发视图读取当前 main session 的 `cwd`，host 识别为 uni-app / uni-app x 且未导入时显示快捷导入入口；识别失败静默隐藏，不影响手动导入。
- 会话入口：DSH 的视图 tabs 后没有独立的 action slot，因此把入口注册为 `conversation.view`（id `hbx`、order 50）排在「对话/轨迹/上下文/统计」之后；该视图直接渲染插件页面，点击后内容原位展示，不会切回 chat 或打开主面板；保留侧栏入口。
- 项目路径：`/projects` 和 `hbx_project` 从 `HBuilder X.ini` 的 `[workspace]` 反推项目绝对路径，兼容旧 `prefs`；修复快捷导入后项目仍不可选的问题。
- 账号登录 / 退出：环境页在未登录时显示 DCloud 账号表单（可选国际区账号），已登录时显示账号与「退出登录」；主机通过 `host/account.js` 调用 `cli user login/logout` 并回读 `.user.json`，密码不进入任务元数据、日志或回执。
- Linux 运行环境：HBuilderX 的 Qt 5.12 通过 `dlopen` 加载自带的 OpenSSL 1.1，`RUNPATH=$ORIGIN` 对 `dlopen` 不生效；`host/paths.js` 为每个 CLI 子进程把安装根目录放到 `LD_LIBRARY_PATH` 最前，避免加载系统 OpenSSL 3 后所有 HTTPS 请求（登录、退出、市场）握手失败。
- Host：`index.js`（多平台设备、删除目录护栏、`/projects/detect`、项目路径映射、`account/login|logout` 路由）、`host/account.js`（账号状态检测、登录/退出命令与密码脱敏）、`host/installs.js`（trash/删除选项）、`host/parser.js`（platform 透传、`attachProjectPaths`）、`host/prefs.js`（`HBuilder X.ini` 合并旧 `prefs`）、`host/paths.js`（CLI 子进程环境）、`host/commands.js`（平台清单）、`host/tools.js`（设备工具平台参数、项目路径）、`host/projects.js`（uni-app / uni-app x 识别）。
- 测试：`node --test dsh-hbx/test/unit/*.test.mjs`，140 项全部通过（2026-12-15）。

## 11. 实现验收截图（2026-12-15）

以下为实际 `dsh-hbx/client.js` 在本地 harness（样例数据）中 1280×800 的渲染结果；本机 DSH Web GUI 需要登录令牌，因此视觉验收通过 harness 完成。390px 宽度下已检查开发与插件视图的堆叠及状态栏两列布局。

- [开发视图](./assets/impl-dev-light.png)
- [交付视图（云打包进行中）](./assets/impl-deliver-light.png)
- [插件视图](./assets/impl-plugins-light.png)
- [环境视图 - 浅色](./assets/impl-env-light.png)
- [环境视图 - 深色](./assets/impl-env-dark.png)

Host/API 契约由 140 项单元测试覆盖；客户端布局与交互由 harness 人工验收。工作空间快捷导入组件已通过临时 jsdom 测试验证入口显示/隐藏与点击导入；会话视图 tab 入口通过临时 jsdom 测试验证了注册顺序（50）、原位渲染插件页面并向 `Overview` 透传 `useSessions`；账号区通过临时 jsdom 测试验证了未登录表单、失败提示、成功登录后的已登录态与退出按钮、退出后表单恢复；完整 DSH 页面视觉验收仍需在已登录 GUI 中确认。
