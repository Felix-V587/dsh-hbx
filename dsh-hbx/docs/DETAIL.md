# HBuilderX 工作台

把 HBuilderX Linux CLI（`hbx-linux`）的管理能力放进 DeepSeek Harness。

## 当前版本（M8）

只做**只读检测**，不改动任何文件：

| 检测项 | 内容 |
|---|---|
| 安装 | 目录、CLI 与主程序是否存在、版本（读 `.inst`） |
| 服务 | 守护进程 PID 是否存活、控制管道、锁文件是否残留 |
| 账号 | 是否已登录、账号名（不读取、不显示 token） |
| 环境 | 数据目录、`DISPLAY`、运行平台 |

## 已可操作

| 操作 | 说明 |
|---|---|
| 登记安装 | 指定任意绝对路径，校验 `cli` 后写入注册表（`$DSH_HOME/hbx/installs.json`） |
| 启用 / 移除 | 切换当前安装；移除只改注册表，不删除文件 |
| 启动 / 停止服务 | `cli open` / `cli app quit`，带版本探测 |
| 检查更新 | 解析官方 Linux CLI 页面，比对 release / alpha |
| 下载安装 | 下载 tarball（支持断点续传、MD5 校验），解压到新目录并启动校验 |
| 更新安装 | 解压到暂存目录 → 停服务 → 备份旧版 → 替换 → 补回 `compile-typescript` → 启动校验；失败自动回滚 |
| 项目与运行 | `project list` 解析 + 从 HBuilderX prefs 补全绝对路径；`launch web` / `launch app-android` 长任务，SSE 实时日志 |
| 设备与调试 | `devices list`、`logcat` 跟随、`screencap` 截图（面板内预览）、`restart app` |
| 项目列表 / 导入 | `project list` 解析为名称+类型，并用 `prefs` 里的 workspace 路径补全绝对路径；导入走 `project open` |
| 运行 Web / Android | `launch web`（Linux 默认 Chrome）、`launch app-android`，日志经 SSE 实时推送，可停止 |
| 回执 | 每条命令给出 `✔ / ✘`、耗时、退出码；空输出按命令解释；失败附 5 分钟内服务日志告警 |
| H5 发行 / 云打包 | `publish web`、`pack`（安心打包、自定义基座、证书别名、原生混淆），状态轮询、产物查询、按平台取消 |
| 插件市场 | 列出已装插件；从 `https` 直链 zip 安装/更新（解压 → 依赖 → `reloadExtensions`）；暂存 + 备份 + 回滚；卸载 |
| Agent 工具 | 12 个 `hbx_*` 工具经 `ctx.tools.register` 注册，与页面共用解析器与任务管理器 |
| 自检 | 安装 / CLI / 服务 / 账号 / DISPLAY / 数据目录可写 / 磁盘空间，状态汇总为通过 / 提醒 / 阻塞 |

检测顺序：`HBX_INSTALL_ROOT` → `~/.local/opt/hbx/HBuilderX` → `~/dev/hbx-linux/HBuilderX`。
数据目录优先使用 `HBUILDERX_CLI_APPDATA_DIR`，否则为 `~/.local/share/HBuilder X`。

## 使用

1. 安装本插件后，侧栏出现 **HBuilderX**；
2. 打开面板即可看到当前状态，点「重新检测」刷新；
3. 未检测到安装时，面板会说明当前的查找路径。

## 明确限制

- 仅支持 Linux；不管理 Windows/macOS 的 HBuilderX；
- 运行覆盖 Web 与 Android，iOS 真机联调不在范围内；
- iOS 真机联调不在本插件范围内（由其他方案承担）；
- 账号密码不读取、不保存；`user login` 表单不提供。

## 里程碑

M1 骨架 → M2 检测 → M3 安装与更新 → M4 运行 → M5 H5 与云打包 → M6 插件市场 → M8 Agent 工具；
M7 界面打磨与 A1–A20 验收清单见 `DSH-PLUGIN-DEV-PLAN.md`。
