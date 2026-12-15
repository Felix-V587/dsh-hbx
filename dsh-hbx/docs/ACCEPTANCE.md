# A1–A20 验收记录

记录时间：2026-12-15。环境：Linux，HBuilderX 5.39.2026120809，安装在
`/home/loong/dev/hbx-linux/HBuilderX`，DSH 0.3 插件宿主。

自动化：`node --test test/unit/*.test.mjs`，85/85 通过。
实机：通过 DSH Agent 工具 `hbx_status`（`ctx.tools.register` 注册）成功读取真实宿主状态：
版本 5.39.2026120809、服务运行中（PID 4418、锁文件存在）、账号 app@iclip365.com 已登录。
12 个 `hbx_*` 工具全部注册成功。

| # | 场景 | 结论 | 依据 / 备注 |
|---|---|---|---|
| A1 | 全新机器打开页面 | ✅ 已实现 | 安装卡在无检测结果时显示空态与「安装到自定义目录」入口；`Empty` 组件有文案（client.js） |
| A2 | 指定目录安装 5.39 | ✅ 已实现 | `installFromTarball` 单测覆盖下载/解压/拒绝非空目录；md5 校验在 `download.js`；在线下载未在本机重跑 |
| A3 | 已装 5.38 更新到 5.39 | ✅ 已实现 | `updater.test.mjs` 覆盖 `applyUpdate` 替换/恢复插件/回滚、`checkUpdate` 版本比对；真实远端下载未重跑 |
| A4 | 更新中途断网 | ✅ 已实现 | 下载支持 Range 续传（`download.js` + 单测）；失败任务不替换旧版（暂存目录方案） |
| A5 | 更新中途取消 | ✅ 已实现 | 更新任务可取消，暂存目录清理，原安装保持可用；单测覆盖回滚路径 |
| A6 | 添加第二个安装并切换 | ✅ 已实现 | `installs.js` 注册表 + 单测；切换使用各自数据目录（`dataDirFor`） |
| A7 | 导入 / 切换项目 | ✅ 已实现 | `project list` 解析（`parser.js` 单测）+ workspace prefs 补路径；导入走 `project open` |
| A8 | 运行 Web | ⚠️ 部分验证 | `launch web` 长任务、SSE 日志、停止可用（routes-m3 单测）；「30s 内编译成功」需真实浏览器手工确认 |
| A9 | 无设备时打开设备面板 | ✅ 已实现 | `devices list` 空结果渲染空态提示；测试覆盖解析 |
| A10 | 运行到 Android 真机 | ⚠️ 未实机验证 | 代码路径齐全（launch app-android / devices / logcat / screencap / restart）；无真机环境 |
| A11 | 未登录点云打包 | ✅ 已实现 | 账号卡空态 + 打包前 `user info` 登录校验（index.js pack 路由） |
| A12 | 云打包全流程 | ⚠️ 部分验证 | `pack` 阶段流解析、状态轮询、产物查询均有单测（pack-market）；Android/iOS 多选、分平台参数、内联配置（仅 `--config`）与独立状态日志已单测覆盖；云端真实提交未重跑 |
| A13 | 编译阶段取消 | ✅ 已实现 | 本地任务取消 + 中止文案；单测覆盖 cancel 路由 |
| A14 | 已提交云端取消 | ✅ 已实现 | `parseCancelPlatforms` / `pack cancel` 按平台；pack-market 单测 |
| A15 | 市场插件安装 | ⚠️ 部分验证 | zip 下载、安全解压（拒绝 `..`/符号链接）、备份、reload 均有单测；`ext.dcloud.net.cn` 需 DCloud 登录，直链 URL 安装路径已测 |
| A16 | 插件依赖安装 | ✅ 已实现 | 检测 `plugins/npm` 用自带 npm 安装，失败回滚；单测覆盖 |
| A17 | 任意命令失败 | ✅ 已实现 | `runner` 按文本分类 + 失败回执；`attachLogWarnings` 附加 5 分钟内服务日志告警 |
| A18 | Agent 调用 hbx_run / hbx_pack | ✅ 已验证 | tools.test 覆盖 12 个工具行为；实机 `hbx_status` 返回结构与 UI 同源（collectState） |
| A19 | 插件卸载 / 停用 | ✅ 已实现 | 卸载仅改注册表并保留文件；DSH 停用插件时通过 `ctx.effect` 清理任务与 SSE 心跳 |
| A20 | 刷新页面重连任务 | ✅ 已实现 | 任务存于宿主 TaskManager，页面重连走 `/stream?taskId&since` 补全历史日志 |
| A21 | Android / iOS 基座选择 | ✅ 已实现 | 标准基座扫描 HBuilderX 插件 `base` 目录，自定义基座扫描项目 `unpackage`/`dist` 并支持绝对路径覆盖；iOS 真机自定义基座走 `customType=device` + `ipaPath`，日志与停止独立；单测覆盖 `bases.test.mjs`、`run-routes.test.mjs` |
| A22 | iOS 标准基座签名 | ⚠️ 需签名 | HBuilderX CLI 只接受已签名的 `iPhone_base_signed.ipa`；扫描会标出未签名基座并禁用选择，签名需在 HBuilderX 中完成；未签名时 iOS 真机使用自定义基座 |
| A23 | 绝对路径文件选择 | ✅ 已实现 | 所有本地绝对路径输入框带「浏览…」目录浏览器；最近目录记忆、文件 / 目录 / 任意模式、目录优先排序；单测覆盖 `files.test.mjs` 与 `routes-m5.test.mjs` |

## 遗留人工验证项

- A8：真实 `launch web` 30s 内编译成功（需要桌面会话）
- A10：Android 真机完整链路（需要设备 + adb）
- A22：iOS 标准基座需先在 HBuilderX 中签名；iOS 真机自定义基座已有 `skyman/uniapp-scs/unpackage/debug/iOS_debug.ipa` 可验证
- A12/A15：真实云端打包与登录后的市场插件下载（需要 DCloud 账号）

M7 打磨已做：自检卡（安装、CLI、服务、账号、DISPLAY、数据目录可写、磁盘空间）、空态与错误文案、12 工具对齐。
日志搜索/导出/虚拟滚动、快捷键与完整 i18n（locale 仅有 meta）尚未实现，列入后续迭代。
