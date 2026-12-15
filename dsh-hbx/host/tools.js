import { join } from 'node:path'
import { attachProjectPaths, parseDevices, parseProjects } from './parser.js'
import { parsePackArtifact, parsePackStatus } from './pack.js'

/**
 * Agent tools for the HBuilderX workbench. Every tool is a thin wrapper over
 * the same host helpers the page uses (buildArgv + executeTask + TaskManager),
 * so a call from an agent and a click in the UI hit the same CLI paths.
 *
 * `deps` is supplied by index.js:
 *   state(), runShort(name, input), startTask(kind, name, input, timeoutMs),
 *   task(id), cancelTask(id), runningLong(), addInstall(root, options),
 *   checkUpdate(record, channel), startUpdate(record, channel),
 *   startPluginInstall(id, url), removePlugin(id), listPlugins(),
 *   screenshotPath(), activeInstall(), workspacePaths()
 */

const RESULT_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean', description: 'Whether the operation succeeded.' },
    receipt: { type: 'string', description: 'Human-readable one-line summary.' },
    error: { type: 'string', description: 'Failure reason when ok is false.' },
    data: { type: 'object', additionalProperties: true, description: 'Structured payload.' },
  },
  required: ['ok', 'receipt'],
  additionalProperties: false,
}

function render(_args, value) {
  const parts = [value.receipt]
  if (value.error) parts.push(`错误：${value.error}`)
  if (value.data) parts.push(JSON.stringify(value.data, null, 2))
  return [{ type: 'text', text: parts.join('\n') }]
}

function tool(name, description, properties, required, execute, timeoutMs = 120_000) {
  return {
    name,
    description,
    parameters: { type: 'object', properties, required, additionalProperties: false },
    output: { schema: RESULT_SCHEMA, render },
    timeoutMs,
    async execute(args, exec) {
      try {
        return await execute(args || {}, exec)
      } catch (error) {
        return { ok: false, receipt: `✘ ${name} 失败`, error: String(error?.message ?? error) }
      }
    },
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new Error('cancelled'))
      },
      { once: true },
    )
  })
}

function snapshot(task) {
  return {
    id: task.id,
    kind: task.kind,
    status: task.status,
    phase: task.phase,
    exitCode: task.exitCode,
    error: task.error,
    lines: task.lines.slice(-40).map((entry) => entry.line),
  }
}

async function waitLines(task, ms, signal) {
  const deadline = Date.now() + ms
  while (task.status === 'running' && Date.now() < deadline) {
    await sleep(250, signal)
  }
  return snapshot(task)
}

const PROJECT = { type: 'string', description: '项目绝对路径。' }
const PLATFORM = { type: 'string', description: 'HBuilderX 平台参数，如 app-android、app-ios、web。' }

function build(deps) {
  const tools = []

  tools.push(
    tool('hbx_status', '查询 HBuilderX 工作台状态：安装目录、版本、服务是否运行、账号、最近任务。只读。', {}, [], async () => {
      const state = await deps.state()
      const active = state.installs.find((item) => item.id === state.activeId) || null
      const data = {
        installed: Boolean(active),
        activeId: state.activeId,
        install: active ? { id: active.id, root: active.root, version: active.version, channel: active.channel } : null,
        installs: state.installs.map((item) => ({ id: item.id, root: item.root, version: item.version, active: item.active })),
        service: state.service,
        account: state.account,
        running: {
          run: state.runTaskId,
          logcat: state.logTaskId,
          pack: state.packTaskId,
          publish: state.publishTaskId,
          plugin: state.pluginTaskId,
        },
        tasks: state.tasks.slice(0, 5),
      }
      return { ok: true, receipt: active ? `已安装 ${active.version || '版本未知'}（${active.root}）` : '尚未登记安装目录', data }
    }),
  )

  tools.push(
    tool(
      'hbx_install',
      '登记一个已存在的 HBuilderX 安装目录（不会下载）。仅接受绝对路径且目录内存在 cli。',
      { path: { type: 'string', description: '已有安装根目录的绝对路径。' }, channel: { type: 'string', enum: ['release', 'alpha'], description: '更新通道，默认 release。' } },
      ['path'],
      async (args) => {
        const { record, created } = deps.addInstall(String(args.path || '').trim(), {
          channel: args.channel === 'alpha' ? 'alpha' : 'release',
          activate: true,
        })
        return { ok: true, receipt: created ? `已登记 ${record.root}` : `安装已存在：${record.root}`, data: { id: record.id, root: record.root } }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_update',
      '检查 HBuilderX 更新；apply 为 true 时下载并应用（会重启服务）。不传 installId 时使用当前激活安装。',
      {
        installId: { type: 'string', description: '安装 id，省略则用当前激活安装。' },
        channel: { type: 'string', enum: ['release', 'alpha'], description: '更新通道，默认 release。' },
        apply: { type: 'boolean', description: '为 true 时执行更新，否则只检查。' },
      },
      [],
      async (args) => {
        const record = deps.selectInstall(args.installId)
        const channel = args.channel === 'alpha' ? 'alpha' : 'release'
        const info = await deps.checkUpdate(record, channel)
        if (!info.hasUpdate) return { ok: true, receipt: `已是最新版本 ${info.latest || ''}`.trim(), data: info }
        if (args.apply) {
          deps.startUpdate(record, channel)
          return { ok: true, receipt: `开始更新 ${info.current || ''} → ${info.latest}`, data: info }
        }
        return { ok: true, receipt: `发现新版本 ${info.latest}（当前 ${info.current || '未知'}）`, data: info }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_project',
      'HBuilderX 项目操作：list 列出项目，open/close 打开或关闭项目。',
      {
        action: { type: 'string', enum: ['list', 'open', 'close'], description: '操作。' },
        path: { type: 'string', description: 'open/close 时的项目绝对路径。' },
      },
      ['action'],
      async (args) => {
        if (args.action === 'list') {
          const task = await deps.runShort('project list', {})
          const projects = parseProjects(task.lines.map((entry) => entry.line))
          const paths = typeof deps.workspacePaths === 'function' ? deps.workspacePaths() : []
          return {
            ok: true,
            receipt: `共 ${projects.length} 个项目`,
            data: { projects: attachProjectPaths(projects, paths), task: snapshot(task) },
          }
        }
        if (args.action === 'open') {
          if (!args.path) throw new Error('open 需要 path')
          const task = await deps.runShort('project open', { path: args.path })
          return { ok: true, receipt: task.receipt?.ok === false ? '打开项目失败' : '已打开项目', data: snapshot(task) }
        }
        if (!args.path) throw new Error('close 需要 path')
        const task = await deps.runShort('project close', { path: args.path })
        return { ok: true, receipt: '已关闭项目', data: snapshot(task) }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_run',
      '运行项目：web 打开浏览器运行，app-android 运行到 Android 设备或模拟器，app-ios 运行到 iOS 设备或模拟器（iosTarget 选 device 或 simulator）。可通过 options.playground 选择标准基座（standard）或自定义基座（custom）；标准基座可用 standardBase 指定扫描到的基座 id，自定义基座用 customBasePath 指定 .apk/.ipa/.app 绝对路径（缺省用项目 unpackage 默认基座）。各平台运行任务可共存。返回任务 id 和早期日志，长任务用 hbx_stop 停止。',
      {
        project: PROJECT,
        platform: { type: 'string', enum: ['web', 'app-android', 'app-ios'], description: '运行平台。' },
        deviceId: { type: 'string', description: '设备 id，app-android / app-ios 可省略。' },
        options: {
          type: 'object',
          additionalProperties: true,
          description:
            '附加参数：browser、compile、pagePath、cleanCache、nativeLog、playground（standard / custom）、standardBase（标准基座 id）、customBasePath（自定义基座绝对路径）、customType（local / device）、packageName、localRepoPath、iosTarget（device / simulator）、ipaPath。',
        },
      },
      ['project', 'platform'],
      async (args) => {
        const options = args.options || {}
        const platform = args.platform === 'app-ios' ? 'app-ios' : args.platform === 'app-android' ? 'app-android' : 'web'
        const name = platform === 'web' ? 'launch web' : platform === 'app-ios' ? 'launch app-ios' : 'launch app-android'
        const input =
          platform === 'web'
            ? { project: args.project, browser: options.browser, compile: options.compile, pagePath: options.pagePath }
            : {
                project: args.project,
                deviceId: args.deviceId,
                playground: options.playground,
                standardBase: options.standardBase,
                customBasePath: options.customBasePath,
                customType: options.customType,
                packageName: options.packageName,
                localRepoPath: options.localRepoPath,
                iosTarget: options.iosTarget,
                ipaPath: options.ipaPath,
                nativeLog: options.nativeLog,
                cleanCache: options.cleanCache,
                compile: options.compile,
                pagePath: options.pagePath,
              }
        const task = deps.startTask('run', name, input, 30 * 60_000)
        const early = await waitLines(task, 6_000)
        return { ok: true, receipt: `已启动运行任务 ${task.id}`, data: early }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_stop',
      '停止一个正在运行的任务（运行/日志/打包/发行/插件安装）。省略 taskId 时停止当前唯一的长任务。',
      { taskId: { type: 'string', description: '任务 id，省略则停止当前长任务。' } },
      [],
      async (args) => {
        const task = args.taskId ? deps.task(String(args.taskId)) : deps.runningLong()
        if (!task) throw new Error('没有可停止的任务')
        deps.cancelTask(task.id)
        return { ok: true, receipt: `已请求停止任务 ${task.id}`, data: snapshot(task) }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_devices',
      '列出设备（Android 默认）。需要 HBuilderX 服务已启动。',
      { platform: { type: 'string', description: '设备平台，默认 android。' } },
      [],
      async (args) => {
        const platform = args.platform || 'android'
        const task = await deps.runShort('devices list', { platform })
        const devices = parseDevices(task.lines.map((entry) => entry.line), platform)
        return { ok: true, receipt: `发现 ${devices.length} 台设备`, data: { devices, task: snapshot(task) } }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_screenshot',
      '截取运行中的 Web 或 Android 画面并保存到数据目录，返回文件路径。',
      {
        project: PROJECT,
        platform: { type: 'string', enum: ['app-android', 'app-ios', 'app-harmony', 'web'], description: '默认 app-android。' },
        deviceId: { type: 'string', description: '设备 id，可省略。' },
        fullPage: { type: 'boolean', description: 'Web 平台是否整页截图。' },
      },
      ['project'],
      async (args) => {
        const saveFile = deps.screenshotPath()
        const task = await deps.runShort('screencap', {
          project: args.project,
          platform: args.platform || 'app-android',
          deviceId: args.deviceId,
          saveFile,
          fullPage: args.fullPage,
        })
        return { ok: task.status === 'succeeded', receipt: task.status === 'succeeded' ? `截图已保存：${saveFile}` : '截图失败', data: { path: saveFile, ...snapshot(task) } }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_pack',
      '提交 App 云打包（后台任务）。返回任务 id 和当前阶段，用 hbx_pack_query 查询/取消/取产物。',
      {
        project: PROJECT,
        platform: PLATFORM,
        config: { type: 'string', description: '打包配置 JSON 的绝对路径；省略时用参数。' },
        safemode: { type: 'boolean', description: '是否安心打包。' },
        iscustom: { type: 'boolean', description: '是否自定义基座。' },
      },
      ['project'],
      async (args) => {
        const task = deps.startTask(
          'pack',
          'pack',
          { project: args.project, platform: args.platform, config: args.config, safemode: args.safemode, iscustom: args.iscustom },
          60 * 60_000,
        )
        const early = await waitLines(task, 5_000)
        const status = parsePackStatus(early.lines)
        return { ok: true, receipt: `已提交云打包任务 ${task.id}（阶段：${status.stage}）`, data: { ...early, status } }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_pack_query',
      '云打包辅助操作：status 查阶段，cancel 取消云端打包，artifact 查询异步产物。',
      {
        project: PROJECT,
        action: { type: 'string', enum: ['status', 'cancel', 'artifact'], description: '操作。' },
        platform: PLATFORM,
        ticket: { type: 'string', description: 'artifact 的异步票据。' },
      },
      ['project', 'action'],
      async (args) => {
        if (args.action === 'status') {
          const task = await deps.runShort('pack status', { project: args.project })
          const status = parsePackStatus(task.lines.map((entry) => entry.line))
          return { ok: true, receipt: `阶段：${status.stage}${status.failed ? '（失败）' : ''}`, data: { status, task: snapshot(task) } }
        }
        if (args.action === 'cancel') {
          const task = await deps.runShort('pack cancel', { project: args.project, platform: args.platform })
          return { ok: true, receipt: '已请求取消云端打包', data: snapshot(task) }
        }
        const task = await deps.runShort('pack artifact', { project: args.project, ticket: args.ticket })
        const artifact = parsePackArtifact(task.lines.map((entry) => entry.line))
        return { ok: true, receipt: artifact.state ? `产物状态：${artifact.state}` : '未取得产物信息', data: { artifact, task: snapshot(task) } }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_publish_web',
      '发行 H5/Web 版本（后台任务）。返回任务 id 和早期日志。',
      {
        project: PROJECT,
        webTitle: { type: 'string', description: '站点标题。' },
        ssr: { type: 'boolean', description: '是否 SSR。' },
        webHosting: { type: 'boolean', description: '是否托管。' },
        provider: { type: 'string', description: '托管服务商，如 aliyun。' },
        spaceId: { type: 'string', description: '托管空间 id。' },
      },
      ['project'],
      async (args) => {
        const task = deps.startTask(
          'publish',
          'publish web',
          { project: args.project, webTitle: args.webTitle, ssr: args.ssr, webHosting: args.webHosting, provider: args.provider, spaceId: args.spaceId },
          60 * 60_000,
        )
        const early = await waitLines(task, 6_000)
        return { ok: true, receipt: `已启动 H5 发行任务 ${task.id}`, data: early }
      },
    ),
  )

  tools.push(
    tool(
      'hbx_plugin',
      'HBuilderX 插件管理：list 列出已安装插件，install/update 安装（name + 可选 https zip url），remove 卸载。',
      {
        action: { type: 'string', enum: ['list', 'install', 'update', 'remove'], description: '操作。' },
        name: { type: 'string', description: '插件 id，如 compile-typescript。' },
        url: { type: 'string', description: '可选 https zip 下载地址（市场下载需要登录时使用）。' },
      },
      ['action'],
      async (args) => {
        if (args.action === 'list') {
          const plugins = deps.listPlugins()
          return { ok: true, receipt: `已安装 ${plugins.length} 个插件`, data: { plugins } }
        }
        const id = String(args.name || '')
        if (!id) throw new Error(`${args.action} 需要 name`)
        if (args.action === 'remove') {
          const removed = deps.removePlugin(id)
          return { ok: true, receipt: `已卸载插件 ${id}`, data: removed }
        }
        const task = deps.startPluginInstall(id, typeof args.url === 'string' ? args.url.trim() : '')
        return { ok: true, receipt: `已开始${args.action === 'update' ? '更新' : '安装'}插件 ${id}（任务 ${task.id}）`, data: snapshot(task) }
      },
    ),
  )

  return tools
}

export function createHbxTools(deps) {
  return build(deps)
}
