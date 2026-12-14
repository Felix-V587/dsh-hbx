# hbx Desktop（Electron 壳）开发计划

> 目标：把 `hbx-linux`（原生 Linux 版 HBuilderX CLI，v5.39.2026120809）的常用命令与配置，做成一个轻量桌面壳。
> 壳只负责**调用 CLI + 可视化状态**，不改 HBuilderX 本体、不自研编辑器。
> 计划状态：待评审（评审通过后才动工）。

---

## 1. 目标（P0 必须交付）

| # | 能力 | 说明 |
|---|---|---|
| P0-1 | 项目面板 | 列项目（`project list`）、导入（`project open`）、最近项目、切换 |
| P0-2 | 运行 | 运行到 Web、运行到 Android 真机、停止运行；显示 dev server URL（从输出里解析，不写死端口） |
| P0-3 | 打包 | 云打包 Android / iOS / 双平台（`pack`）、wgt（`publish app --type wgt`）、发行 H5（`publish web`） |
| P0-4 | 实时日志 | 所有命令流式输出到面板，逐行滚动，可搜索、可复制、可导出 |
| P0-5 | 打包状态与取消 | `pack status` 轮询 + 阶段进度条；取消分两条路径（本地编译 = 终止进程；已提交云端 = `pack cancel`） |
| P0-6 | 设备 | `devices list`（Android/iOS）、一键截图（`screencap app-android\|app-ios\|web`） |
| P0-7 | 配置中心 | 登录状态、`cliPath`、`node.run.memoryParam`、`adb.path`、证书档案、编译插件自检 |
| P0-8 | 状态回执 | 每条命令都有 `▶ 开始 / 原样输出 / ✔ 完成 · 耗时 · rc / ✘ 异常 + 真实原因` |

## 2. 明确不做

| 不做 | 原因 |
|---|---|
| 代码编辑、补全、语法高亮 | 编辑仍用 Trae CN / HBuilderX GUI |
| 自动登录（替用户输密码） | 凭据只能用户输入；壳只做状态检测与引导 |
| 内嵌 WebView 预览 | Web 运行结果交给系统浏览器（CLI 本身也提示未装 Chrome） |
| uniCloud 全量子命令 | 子命令 60+，P2 再评估（先用 CLI 原文） |
| 修改 HBuilderX 安装目录 | 例外：缺失编译插件时可安装，但必须显式提示并由用户确认 |
| 复制 Trae CN 扩展的源码 | 避免 MIT 署名义务；如确需复用需保留 `Copyright (c) 2024 momo` + MIT 全文，并换掉 HBuilderX 官方 Logo |

---

## 3. 关键约束（全部来自本机实测，直接决定架构）

| CLI 行为 | 实测事实 | 架构应对 |
|---|---|---|
| exit code 不可靠 | `项目不存在`/`未登录`/`查询打包状态失败` 都是 **rc=0**，只有"命令不存在"是 1 | 判定层用**文本关键词**匹配，rc 只作参考 |
| 三类"静默成功" | `user info`（未登录）、`devices list`（无设备）、`config get`（值为空）→ 空输出 + rc=0 | 每个命令配"空输出语义"文案，不许显示成空白 |
| 输出无结尾换行 | `cli x \| wc -l` 返回 0 行 | 行读取器收尾时补 `\n` |
| 时间戳前缀不统一 | `launch status`/`pack status`/`logcat` 带 `HH:MM:SS.mmm`；`project list`/`devices list` 不带 | 解析前统一归一化 |
| 长命令是流式的 | `pack` 阶段输出：检查状态→检查资源→编译→压缩→提交→队列→完成；`launch` 编译日志实时 | 必须 `spawn` 逐行流，禁止用 `exec` 缓冲 |
| 真错误在服务日志 | `pack status` 只回"查询打包状态失败"，原因在 `~/.local/share/HBuilder X/.log`（`UserNotLogin 401`） | 失败时自动 tail 服务日志，取 5 分钟内告警 |
| 依赖常驻服务 | `cli` 是 Qt 进程的客户端，服务没起会报"未检测到已打开的HBuilder" | 启动自检 + 守护（`hbx-linux version` 拉起） |
| 打包取消分两段 | `pack cancel` 是**云端**接口（`--platform app-android\|app-ios`，必填）；本地编译阶段不归它管 | UI 上把"停止"和"取消云端任务"做成两个动作 |
| 登录态不可移植 | wine 侧登录态无法迁移，Linux 侧需 `user login` | 登录引导：复制命令 / 打开终端；密码永不落盘明文 |

---

## 4. 架构

```
renderer (UI)
  ├─ 项目/运行/打包/设备/日志/配置 六个面板
  └─ IPC invoke + event 订阅（只读渲染，无 Node 权限）
        │
preload（白名单 API：run/tail/cancel/config/devices/screencap/openPath）
        │
main
  ├─ cliBridge     spawn 逐行流 / 超时 / SIGINT / 取消
  ├─ taskQueue     串行队列（同一时刻只跑一个编译/打包任务），带取消句柄
  ├─ parsers       文本 → 结构（项目、设备、运行平台、打包阶段、dev server URL）
  ├─ verdict       成功/失败判定（关键词表 + 空输出语义 + 服务日志补充）
  ├─ configStore   settings.json（0600）+ safeStorage 加密证书密码
  ├─ svcGuard      CLI 服务存活检测与拉起（开机自启可选）
  └─ logTail       服务日志增量（失败原因、插件告警）
```

| 决策点 | 建议 | 理由 |
|---|---|---|
| 渲染技术 | **P0 用原生 DOM + 少量组件函数**；P2 如需复杂表格/虚拟滚动再引 Vue3 | 面板数量有限（6 个），引 Vite/Vue 会显著拉长骨架期与打包链 |
| 进程模型 | 单窗口 + 后台任务队列 | 打包/编译互相抢占会互相污染日志与端口 |
| 权限 | `contextIsolation:true`、`nodeIntegration:false`、路径白名单（项目目录 + 证书目录） | 壳会 spawn 外部程序，收紧面必须 |
| 配置存储 | `~/.config/hbx-desktop/settings.json`（0600），证书密码走 `safeStorage` | 密钥环不可用时降级明文并在界面明示 |
| 日志留存 | 每次任务写 `logs/<时间戳>-<命令>.log`，保留最近 20 个 | 便于回溯"上次为什么失败" |

---

## 5. 常用命令清单（壳的覆盖面）

| 分组 | 命令 | 需要登录 | 需要项目 | 需要平台/设备 | 壳内入口 |
|---|---|---|---|---|---|
| 账号 | `user info` / `user login` / `user logout` | — | — | — | 顶栏徽标 + 登录引导 |
| 项目 | `project list` / `project open` / `project close` | — | — | — | 项目面板 |
| 配置 | `config get` / `config set` | — | — | — | 配置面板 |
| 运行 | `launch status` | — | ✓ | — | 运行看板（当前跑什么） |
| 运行 | `launch web` | — | ✓ | — | 运行 → Web |
| 运行 | `launch app-android` | — | ✓ | 设备 | 运行 → Android |
| 运行 | `launch app-ios` | — | ✓ | 设备 | 运行 → iOS（待真机验证） |
| 运行 | `restart app` | — | ✓ | 设备 | 运行看板上的"重载" |
| 打包 | `pack`（`--config` 或纯参数） | ✓ | ✓ | 平台 | 打包面板 |
| 打包 | `pack status` / `pack cancel` | ✓ | ✓ | `app-android\|app-ios` | 进度条 + 取消按钮 |
| 打包 | `pack certAlias` | — | — | — | 证书档案（读别名） |
| 发行 | `publish app --type wgt` | ✓ | ✓ | — | 发行面板（wgt） |
| 发行 | `publish app --type appResource` | ✓ | ✓ | — | 发行面板（本地资源） |
| 发行 | `publish web` | ✓ | ✓ | — | 发行面板（H5） |
| 设备 | `devices list` | — | — | 平台 | 设备面板（含"无设备"文案） |
| 日志 | `logcat pack` / `logcat app-android` / … | — | ✓ | — | 日志面板旁路拉取 |
| 截图 | `screencap app-android\|app-ios\|web` | — | ✓ | 设备 | 设备面板 |
| 编译 | `compile app-android\|app-ios`（UTS） | — | ✓ | — | 插件/UTS 面板（P2） |
| 工具 | `open file` / `app quit` / `decompress wgt` | — | — | — | 菜单（P2） |

---

## 6. 里程碑与工作量（单人，按 6 小时/日估）

| 里程碑 | 内容 | 交付物 | 估时 |
|---|---|---|---|
| **M0 骨架** | 窗口、preload 白名单、`app:boot`、服务守护、日志面板骨架、任务队列空跑 | 能启动、能显示版本与登录态、能跑 `project list` 并在面板显示 | 0.5 天 |
| **M1 命令台** | 命令注册表（数据驱动）、spawn 流式、回执层（关键词判定 + 空输出语义 + 服务日志补充）、命令历史 | 任意命令可在面板运行，必有 `▶/✔/✘` 回执 | 1 天 |
| **M2 运行与设备** | `launch web / app-android`、`launch status`、`devices list`、`screencap`、`logcat` 跟随、dev server URL 提取 | 一键运行 Web/Android，能看设备、能截图 | 1 天 |
| **M3 打包** | 证书档案、pack 参数/配置生成、阶段进度条、`pack status` 轮询、双段取消、产物列表 + 打开目录 | 一次完整云打包从提交到下载在壳里闭环 | 1.5 天 |
| **M4 配置与自检** | 配置读写（`config get/set`）、登录态、编译插件探测、`memoryParam`、端口/磁盘检查、一键修复建议 | 自检面板 + 配置面板 | 0.5–1 天 |
| **M5 打包分发** | electron-builder / 免打包目录 + `.desktop`、单实例锁、托盘/通知、更新提示 | 可双击启动的桌面应用 | 0.5 天 |

**合计：4.5–5.5 人日**（不含 iOS 真机联调；iOS 需设备到位才能验收）

---

## 7. 验收标准（可执行、可复现）

| # | 场景 | 预期 |
|---|---|---|
| A1 | 冷启动且 CLI 服务未运行 | 自动拉起服务，顶栏显示 `5.39.2026120809` |
| A2 | 未登录点「云打包」 | 不发起打包，红字「未登录」+ 可复制的 `hbx user login` 命令 |
| A3 | 运行 Web | 日志面板 30 秒内出现 `编译成功` + `ready in NNNNms`；URL 可点击打开 |
| A4 | 无设备时看设备面板 | 明确显示"无设备（检查 adb / usbmux 桥）"，不是空白 |
| A5 | 打包 | 阶段条依次点亮：检查状态 → 检查资源 → 编译 → 压缩 → 提交 → 队列 → 完成；完成后显示下载链接/产物路径 |
| A6 | 编译阶段点「停止」 | 本地 cli 进程被终止，面板显示"已中止（本地）"，不误报云端取消成功 |
| A7 | 已提交云端点「取消」 | 分别对 `app-android` / `app-ios` 调 `pack cancel`，随后 `pack status` 变化被面板捕获 |
| A8 | 改 `node.run.memoryParam` | 面板回读与 `config get` 一致（如 6144） |
| A9 | 任一命令失败 | 面板 `✘` 行 + 服务日志最近告警（5 分钟内）一并显示 |
| A10 | 关闭应用 | 无僵尸 cli 进程；任务进行中关闭需二次确认 |

---

## 8. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| Electron 二进制下载受阻（GitHub 被限速/中断） | 装不上 | 固化 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` |
| electron-builder 需再拉 GitHub 二进制 | 打不了包 | 设 `ELECTRON_BUILDER_BINARIES_MIRROR`，或**不分发**，直接 `.desktop` 指向目录 |
| 大项目编译 OOM（默认堆 ~2G） | 编译必失败 | 启动自检 `node.run.memoryParam`，缺失则建议设 6144 并一键写入 |
| 缺 `compile-typescript` 插件 | `launch` 直接中止 | 启动自检插件目录，缺失时提示安装路径（可从 wine 版复制） |
| 8888 端口被 wine 侧占用 | 运行 Web 端口漂移 | 一律解析输出里的 `Local: http://…`，不写死端口 |
| CLI 版本演进（5.39 → 6.x）改变输出文案 | 解析器失效 | 解析器带"未知输出"兜底：原样展示 + 提示上报；启动读版本，跨大版本给警告 |
| 与 Trae CN 扩展功能重叠 | 维护两份 UI | 定位互补：壳=桌面上的一键运行/打包/自检；扩展=IDE 内嵌。若最终只用扩展，本壳可只保留"打包+自检" |
| 证书密码泄露 | 安全事故 | 默认不保存；保存则 `safeStorage`，密钥环不可用时明文 0600 并在界面红字提示 |

---

## 9. 依赖与前置条件（当前状态）

| 依赖 | 状态 |
|---|---|
| 原生 Linux HBuilderX | ✅ `/home/loong/dev/hbx-linux/HBuilderX`（5.39.2026120809） |
| CLI 包装器 | ✅ `~/.local/bin/hbx-linux`（自动拉起服务） |
| 更新脚本 | ✅ `~/.local/bin/hbx-linux-update`（`--check` / `--alpha` / `--dry-run`） |
| 回执包装器 | ✅ `~/.local/bin/hbx`（作为判定规则参考） |
| 打包监视器 | ✅ `~/.local/bin/hbx-pack-watch`（作为轮询逻辑参考） |
| 编译插件 | ✅ `plugins/compile-typescript`（38 M） |
| 内存参数 | ✅ `node.run.memoryParam=6144` |
| 项目与证书 | ✅ `uniapp-scs`、`static/build/test/scs20230320.keystore`（别名 ceshi）、`static/build/pro/pro_27_7_3.{p12,mobileprovision}` |
| 登录 | ❌ 未登录（发行/打包前必须 `user login`） |
| iOS 真机 | ⚠️ 未验证（包内有 Linux 版 mdb，需设备到位） |

---

## 10. 待你拍板的开放问题

| # | 问题 | 我的建议 |
|---|---|---|
| Q1 | 渲染层用原生 DOM 还是 Vue3+Vite？ | 原生 DOM（6 个面板足够，省掉构建链） |
| Q2 | P0 是否包含 uniCloud（云函数/托管）？ | 不包含，P2 再看 |
| Q3 | 单项目还是多项目多标签？ | 单项目切换（多标签会显著增加状态管理） |
| Q4 | 是否需要开机自启 + 托盘常驻？ | 常驻托盘可选，默认关闭 |
| Q5 | 是否复用 Trae CN 扩展的 webview UI？ | 不复用（署名/Logo 成本），自建 6 个面板 |
| Q6 | 打包分发方式：安装包还是目录 + `.desktop`？ | 先目录 + `.desktop`（绕开 GitHub 二进制依赖） |

---

## 11. 建议的推进节奏

1. **评审本计划**（本文档）→ 定 Q1–Q6；
2. 先做 **M0+M1**（1.5 天），此时已经能"任何命令都有回执"，价值最先兑现；
3. 再做 **M3 打包**（1.5 天）——这是你最痛的场景（wine 侧崩、扩展无取消）；
4. M2（运行/设备）与 M4（配置自检）可并行或调序，取决于你更常用哪个；
5. M5 分发最后做，且默认不分发安装包。
