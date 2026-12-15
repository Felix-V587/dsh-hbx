/**
 * Host half of the dsh-hbx bundle.
 *
 * M1 scope: install registry (add/activate/remove), service guard
 * (status/start/stop), update check (official docs page), resumable download
 * with MD5 verification, staged replacement with backup/rollback, and plugin
 * restoration. CLI commands run through `ctx.subprocess` with the Qt display
 * and install/data identity injected explicitly.
 */
import { accessSync, constants, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { writeJson, readJsonBody } from './host/http.js'
import {
  activeInstall,
  activateInstall,
  addInstall,
  findDetected,
  loadRegistry,
  readVersion,
  removeInstall,
  updateInstall,
} from './host/installs.js'
import { dataRoot, defaultDataDir, installCandidates } from './host/paths.js'
import { readCliVersion, serviceStatus, startService, stopService } from './host/service.js'
import { applyUpdate, checkUpdate, ensureDiskSpace, installFromTarball, listBackups } from './host/updater.js'
import { downloadFile, remoteMd5 } from './host/download.js'
import { formatBytes } from './host/versions.js'
import { TaskManager } from './host/tasks.js'
import { buildArgv, DEVICE_PLATFORMS, isLongCommand } from './host/commands.js'
import { executeTask } from './host/runner.js'
import { attachProjectPaths, parseDevices, parseLaunchStatus, parseProjects } from './host/parser.js'
import { recentWarnings } from './host/serviceLog.js'
import { readWorkspacePaths } from './host/prefs.js'
import { cancelPlatform, parseCertAliases, parseJsonPayload, parsePackArtifact, parsePackStatus } from './host/pack.js'
import { fetchPluginMeta, installPluginTask, listInstalled, validPluginId } from './host/market.js'
import { createHbxTools } from './host/tools.js'
import { detectUniAppProject } from './host/projects.js'
import { listPickerDirectory } from './host/files.js'
import { detectAccount, runAccountAction } from './host/account.js'
import { basesForProject, prepareRunInput } from './host/bases.js'

export const name = 'dsh-hbx'
export const inject = ['webServer', 'subprocess', 'tools']

const API = '/api/hbx-desktop'
const PLUGIN_VERSION = '0.1.0'

const tasks = new TaskManager({ maxLines: 5000, keep: 20 })

let lastCheck = null
let updateTask = null
let updateAbort = null
let installTask = null
let installAbort = null

function dataDirFor(record) {
  return record?.dataDir || defaultDataDir()
}

function publicInstall(record, activeId) {
  return { ...record, active: record.id === activeId, dataDir: dataDirFor(record) }
}

function taskSnapshot() {
  if (!updateTask) return null
  return { ...updateTask }
}

function installSnapshot() {
  if (!installTask) return null
  return { ...installTask }
}

function selfCheckFor(active, dataDir, service, account) {
  const items = []
  const add = (id, label, level, detail) => items.push({ id, label, level, detail })
  if (!active) add('install', '安装已登记', 'fail', '还没有登记任何 HBuilderX 安装目录')
  else {
    const cli = join(active.root, 'cli')
    add('install', '安装已登记', 'ok', `${active.root}（${active.version || '版本未知'}）`)
    add('cli', 'CLI 可执行', existsSync(cli) ? 'ok' : 'fail', cli)
  }
  add('service', '服务运行', service.running ? 'ok' : service.stale ? 'warn' : 'warn', service.running ? `PID ${service.pid}` : service.stale ? '锁文件残留，服务未运行' : '服务未运行')
  add('account', '账号登录', account.loggedIn ? 'ok' : 'warn', account.loggedIn ? account.account || '已登录' : '未登录（云打包与发行需要登录）')
  add('display', '图形显示', process.env.DISPLAY ? 'ok' : 'warn', process.env.DISPLAY || '未设置 DISPLAY，桌面类命令可能失败')
  try {
    accessSync(dataDir, constants.W_OK)
    add('data', '数据目录可写', 'ok', dataDir)
  } catch {
    add('data', '数据目录可写', 'fail', `${dataDir} 不可写`)
  }
  try {
    const fs = statfsSync(dataDir)
    const free = fs.bavail * fs.bsize
    add('disk', '磁盘可用空间', free > 1_000_000_000 ? 'ok' : 'warn', formatBytes(free))
  } catch {
    add('disk', '磁盘可用空间', 'warn', '无法读取')
  }
  const status = items.some((item) => item.level === 'fail') ? 'fail' : items.some((item) => item.level === 'warn') ? 'warn' : 'ok'
  return { status, items }
}

async function collectState(ctx) {
  const registry = loadRegistry()
  const active = activeInstall(registry)
  const dataDir = dataDirFor(active)
  const service = serviceStatus(dataDir)
  let version = active?.version || ''
  if (active && !version) {
    version = readVersion(active.root, dataDir)
    if (version) updateInstall(active.id, { version })
  }
  return {
    ok: true,
    plugin: { name: '@local/dsh-hbx', version: PLUGIN_VERSION, milestone: 'M8' },
    host: {
      platform: process.platform,
      node: process.version,
      display: process.env.DISPLAY || '',
    },
    selfCheck: selfCheckFor(active, dataDir, service, detectAccount(dataDir)),
    installs: registry.installs.map((record) => publicInstall(record, registry.activeId)),
    activeId: registry.activeId,
    activeResolvedId: active?.id ?? null,
    detected: findDetected(installCandidates(), registry),
    dataDir,
    service,
    account: detectAccount(dataDir),
    update: taskSnapshot(),
    installTask: installSnapshot(),
    lastCheck: lastCheck ? { ...lastCheck } : null,
    backups: active ? listBackups(active.root) : [],
    tasks: tasks.list().slice(0, 12),
    runTaskId: runningRunTasks()[0]?.id ?? null,
    runTaskIds: runningRunTasks().map((task) => task.id),
    logTaskId: tasks.runningOf(['logcat'])?.id ?? null,
    packTaskId: tasks.runningOf(['pack'])?.id ?? null,
    publishTaskId: tasks.runningOf(['publish'])?.id ?? null,
    pluginTaskId: tasks.runningOf(['plugin'])?.id ?? null,
    capabilities: [
      'state',
      'installs',
      'service',
      'account',
      'update',
      'commands',
      'run',
      'devices',
      'logcat',
      'screenshot',
      'publish',
      'pack',
      'market',
      'selfCheck',
    ],
    generatedAt: Date.now(),
  }
}

async function runShort(ctx, install, dataDir, name, input, timeoutMs = 60_000) {
  const task = tasks.create('command', { name })
  await executeTask(ctx, { task, install, dataDir, argv: buildArgv(name, input), timeoutMs })
  return task
}

function screenshotsDir() {
  return join(dataRoot(), 'screenshots')
}

function linesOf(task) {
  return task.lines.map((entry) => entry.line)
}

async function refreshActiveVersion(ctx, install, dataDir) {
  const probe = await readCliVersion(ctx, install, dataDir)
  if (probe.version) updateInstall(install.id, { version: probe.version, lastUsedAt: Date.now() })
  return probe
}

function activeOrThrow(registry) {
  const active = activeInstall(registry)
  if (!active) throw new Error('还没有登记任何安装，请先添加安装目录')
  return active
}

function pickInstall(registry, id) {
  if (!id) return activeOrThrow(registry)
  const record = registry.installs.find((item) => item.id === id)
  if (!record) throw new Error('安装不存在')
  return record
}

const LONG_KINDS = ['run', 'logcat', 'publish', 'pack', 'plugin']

function longRunning() {
  return tasks.runningOf(LONG_KINDS)
}

function runningRunTasks() {
  return tasks.tasks.filter((task) => task.kind === 'run' && task.status === 'running')
}

function runPlatformFromName(name) {
  if (name === 'launch app-ios') return 'app-ios'
  if (name === 'launch app-android') return 'app-android'
  return 'web'
}

function runPlatformLabel(platform) {
  return platform === 'app-android' ? 'Android' : platform === 'app-ios' ? 'iOS' : 'Web'
}

function assertIdle() {
  const running = longRunning()
  if (running) throw new Error(`已有任务在运行（${running.id}），先停止再继续`)
}

/** Runs may coexist across platforms, but never with the other long tasks. */
function assertRunStartAllowed(platform) {
  const other = tasks
    .list()
    .find((task) => task.status === 'running' && LONG_KINDS.includes(task.kind) && task.kind !== 'run')
  if (other) throw new Error(`已有任务在运行（${other.id}），先停止再继续`)
  const same = runningRunTasks().find((task) => (task.meta?.platform || 'web') === platform)
  if (same) throw new Error(`已有 ${runPlatformLabel(platform)} 运行任务（${same.id}）在运行，先停止再继续`)
}

function prepareRunTaskInput(name, input, record) {
  if (name !== 'launch app-android' && name !== 'launch app-ios') return { input, meta: {} }
  const platform = name === 'launch app-ios' ? 'app-ios' : 'app-android'
  return prepareRunInput(input, { platform, installRoot: record.root })
}

function runTaskMeta(name, input, project, extra = {}) {
  const platform = runPlatformFromName(name)
  const meta = { name, project, platform, ...extra }
  if (platform !== 'web') meta.playground = input.playground === 'custom' ? 'custom' : 'standard'
  if (input.iosTarget) meta.iosTarget = input.iosTarget
  if (input.deviceId) meta.deviceId = input.deviceId
  return meta
}

async function stateResponse(ctx, extra = {}) {
  return { ok: true, ...extra, state: await collectState(ctx) }
}

function jsonRoute(method, path, run) {
  return {
    method,
    path,
    async handler(req, res) {
      if (req.method !== method) {
        res.setHeader('allow', method)
        writeJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      try {
        const body = method === 'POST' ? await readJsonBody(req) : {}
        writeJson(res, 200, await run(body))
      } catch (error) {
        writeJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }
}

/** GET route that needs query parameters. */
function queryRoute(path, run) {
  return {
    method: 'GET',
    path,
    async handler(req, res) {
      if (req.method !== 'GET') {
        res.setHeader('allow', 'GET')
        writeJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      try {
        const url = new URL(req.url || '/', 'http://localhost')
        writeJson(res, 200, await run(url))
      } catch (error) {
        writeJson(res, 400, { ok: false, error: String(error?.message ?? error) })
      }
    },
  }
}

async function runUpdate(ctx, record, dataDir, channel) {
  const task = {
    status: 'running',
    phase: 'checking',
    channel,
    from: record.version || '',
    version: '',
    received: 0,
    total: 0,
    startedAt: Date.now(),
    endedAt: 0,
    error: '',
    result: null,
  }
  updateTask = task
  const controller = new AbortController()
  updateAbort = controller
  try {
    const info = await checkUpdate(record, { channel, signal: controller.signal })
    lastCheck = info
    task.version = info.latest
    task.from = info.current || task.from
    if (info.upToDate) {
      task.status = 'up-to-date'
      return
    }

    const head = await remoteMd5(info.url)
    task.total = head.size

    const base = dirname(record.root)
    const space = await ensureDiskSpace(ctx, { base, root: record.root, downloadSize: head.size })
    if (!space.ok) {
      throw new Error(`磁盘空间不足：需要约 ${formatBytes(space.required)}，可用 ${formatBytes(space.free)}`)
    }

    task.phase = 'downloading'
    const dest = join(dataRoot(), 'downloads', info.file)
    await downloadFile(info.url, dest, {
      signal: controller.signal,
      expectedMd5: head.md5,
      onProgress: (progress) => {
        task.received = progress.received
        if (progress.total) task.total = progress.total
      },
    })

    task.phase = 'extracting'
    const result = await applyUpdate(ctx, {
      install: record,
      dataDir,
      file: dest,
      version: info.latest,
      channel,
      signal: controller.signal,
      onPhase: (phase) => {
        task.phase = phase
      },
    })
    task.result = result
    if (result.ok) {
      updateInstall(record.id, { version: result.version || info.latest, lastUsedAt: Date.now() })
      task.status = 'succeeded'
      task.version = result.version || info.latest
    } else {
      task.status = 'failed'
      task.error = '新版本启动校验失败，已自动回滚'
    }
  } catch (error) {
    const aborted = controller.signal.aborted
    task.status = aborted ? 'cancelled' : 'failed'
    task.error = aborted ? '已取消' : String(error?.message ?? error)
  } finally {
    task.endedAt = Date.now()
    updateAbort = null
  }
}

async function runInstall(ctx, options) {
  const { root, channel, dataDir } = options
  const task = {
    kind: 'install',
    status: 'running',
    phase: 'checking',
    channel,
    root,
    version: '',
    received: 0,
    total: 0,
    startedAt: Date.now(),
    endedAt: 0,
    error: '',
    result: null,
  }
  installTask = task
  const controller = new AbortController()
  installAbort = controller
  const effectiveDataDir = dataDir || defaultDataDir()
  try {
    const info = await checkUpdate({ version: '' }, { channel, signal: controller.signal })
    task.version = info.latest
    const head = await remoteMd5(info.url)
    task.total = head.size
    const space = await ensureDiskSpace(ctx, { base: dirname(root), root, downloadSize: head.size })
    if (!space.ok) throw new Error(`磁盘空间不足：需要约 ${formatBytes(space.required)}，可用 ${formatBytes(space.free)}`)

    task.phase = 'downloading'
    const dest = join(dataRoot(), 'downloads', info.file)
    await downloadFile(info.url, dest, {
      signal: controller.signal,
      expectedMd5: head.md5,
      onProgress: (progress) => {
        task.received = progress.received
        if (progress.total) task.total = progress.total
      },
    })

    task.phase = 'extracting'
    const installed = await installFromTarball(ctx, {
      targetRoot: root,
      file: dest,
      version: info.latest,
      signal: controller.signal,
      onPhase: (phase) => {
        task.phase = phase
      },
    })

    task.phase = 'starting'
    const record = {
      id: 'pending',
      root: installed.root,
      cliPath: join(installed.root, 'cli'),
      version: info.latest,
      dataDir: effectiveDataDir,
      source: 'managed',
      channel,
    }
    const started = await startService(ctx, record, effectiveDataDir)
    if (!started.version) {
      rmSync(installed.root, { recursive: true, force: true })
      throw new Error('新安装启动校验失败，已删除该目录')
    }
    addInstall(installed.root, {
      dataDir: effectiveDataDir,
      source: 'managed',
      channel,
      version: started.version,
      activate: true,
    })
    task.status = 'succeeded'
    task.version = started.version
  } catch (error) {
    const aborted = controller.signal.aborted
    task.status = aborted ? 'cancelled' : 'failed'
    task.error = aborted ? '已取消' : String(error?.message ?? error)
  } finally {
    task.endedAt = Date.now()
    installAbort = null
  }
}

export function apply(ctx) {
  const startPluginInstall = (id, url) => {
    assertIdle()
    if (!validPluginId(id)) throw new Error('插件 id 非法')
    if (url && !/^https:\/\//i.test(url)) throw new Error('插件包地址必须是 https')
    const record = activeOrThrow(loadRegistry())
    const dataDir = dataDirFor(record)
    const controller = new AbortController()
    const task = tasks.create('plugin', { id })
    task.handle = { terminate: () => controller.abort(new Error('cancelled')) }
    void (async () => {
      try {
        const result = await installPluginTask(ctx, {
          root: record.root,
          dataDir,
          task,
          id,
          url,
          signal: controller.signal,
        })
        const reload = await runShort(ctx, record, dataDir, 'reloadExtensions', {})
        task.addLine(reload.receipt?.ok ? '插件已重载' : '插件已安装，但重载失败，请重启 HBuilderX')
        task.finish(task.cancelRequested ? 'cancelled' : 'succeeded', { receipt: { ok: true, data: result } })
      } catch (error) {
        task.finish(task.cancelRequested ? 'cancelled' : 'failed', { error: String(error?.message ?? error) })
      }
    })()
    return task
  }

  const removePluginDir = (id) => {
    assertIdle()
    if (!validPluginId(id)) throw new Error('插件 id 非法')
    const record = activeOrThrow(loadRegistry())
    const dir = join(record.root, 'plugins', id)
    if (!existsSync(dir)) throw new Error(`插件 ${id} 未安装`)
    const backup = join(record.root, 'plugins', `.removed-${id}-${Date.now()}`)
    renameSync(dir, backup)
    return { removed: id, backup }
  }

  const toolDeps = {
    state: () => collectState(ctx),
    selectInstall: (id) => pickInstall(loadRegistry(), id),
    addInstall: (root, options) => addInstall(root, options),
    checkUpdate: async (record, channel) => {
      const info = await checkUpdate(record, { channel })
      lastCheck = info
      return info
    },
    startUpdate: (record, channel) => {
      if (updateTask?.status === 'running') throw new Error('已有更新任务在运行')
      void runUpdate(ctx, record, dataDirFor(record), channel)
    },
    runShort: async (name, input) => {
      const record = activeOrThrow(loadRegistry())
      return runShort(ctx, record, dataDirFor(record), name, input)
    },
    workspacePaths: () => {
      const record = activeOrThrow(loadRegistry())
      return readWorkspacePaths(dataDirFor(record))
    },
    startTask: (kind, name, input, timeoutMs) => {
      if (kind === 'run') assertRunStartAllowed(runPlatformFromName(name))
      else assertIdle()
      const record = activeOrThrow(loadRegistry())
      const prepared = kind === 'run' ? prepareRunTaskInput(name, input, record) : { input, meta: {} }
      const meta = kind === 'run' ? runTaskMeta(name, prepared.input, input.project, prepared.meta) : { name }
      const task = tasks.create(kind, meta)
      void executeTask(ctx, {
        task,
        install: record,
        dataDir: dataDirFor(record),
        argv: buildArgv(name, prepared.input),
        timeoutMs,
      })
      return task
    },
    task: (id) => tasks.get(id),
    cancelTask: (id) => tasks.get(id)?.cancel(),
    runningLong: () => longRunning(),
    startPluginInstall,
    removePlugin: removePluginDir,
    listPlugins: () => listInstalled(activeOrThrow(loadRegistry()).root),
    screenshotPath: () => join(screenshotsDir(), `agent-${Date.now()}.png`),
  }

  if (ctx.tools) {
    for (const definition of createHbxTools(toolDeps)) ctx.tools.register(definition)
  }

  const routes = [
    jsonRoute('GET', `${API}/state`, () => collectState(ctx)),

    jsonRoute('GET', `${API}/installs`, () => {
      const registry = loadRegistry()
      return {
        ok: true,
        selfCheck: selfCheckFor(active, dataDir, service, detectAccount(dataDir)),
    installs: registry.installs.map((record) => publicInstall(record, registry.activeId)),
        activeId: registry.activeId,
      }
    }),

    jsonRoute('POST', `${API}/installs/add`, async (body) => {
      const root = typeof body.root === 'string' ? body.root.trim() : ''
      if (!root) throw new Error('缺少 root（安装目录绝对路径）')
      const { record, created } = addInstall(root, {
        dataDir: typeof body.dataDir === 'string' && body.dataDir.trim() ? body.dataDir.trim() : null,
        channel: body.channel === 'alpha' ? 'alpha' : 'release',
        activate: body.activate !== false,
      })
      const dataDir = dataDirFor(record)
      if (serviceStatus(dataDir).running) await refreshActiveVersion(ctx, record, dataDir)
      return stateResponse(ctx, { result: { created, install: publicInstall(record, record.id) } })
    }),

    jsonRoute('POST', `${API}/installs/activate`, async (body) => {
      const record = activateInstall(String(body.id || ''))
      await refreshActiveVersion(ctx, record, dataDirFor(record))
      return stateResponse(ctx)
    }),

    jsonRoute('POST', `${API}/installs/remove`, async (body) => {
      const id = String(body.id || '')
      const deleteFiles = body.deleteFiles === true
      const registry = loadRegistry()
      const record = registry.installs.find((item) => item.id === id)
      if (!record) throw new Error('安装不存在')
      if (deleteFiles) {
        if (record.id === registry.activeId) {
          throw new Error('不能删除当前在用安装的目录，请先切换到其他安装')
        }
        if (longRunning() || updateTask?.status === 'running' || installTask?.status === 'running') {
          throw new Error('有任务正在运行，先停止再移除安装环境')
        }
        if (record.dataDir && serviceStatus(record.dataDir).running) {
          throw new Error('该安装的服务正在运行，先停止服务再删除目录')
        }
      }
      const removed = removeInstall(id, { deleteFiles })
      return stateResponse(ctx, {
        result: {
          removed: {
            id: removed.id,
            root: removed.root,
            filesDeleted: removed.filesDeleted,
            cleanupWarning: removed.cleanupWarning || '',
          },
        },
      })
    }),

    jsonRoute('POST', `${API}/installs/refresh`, async (body) => {
      const registry = loadRegistry()
      const record = pickInstall(registry, body.id)
      const dataDir = dataDirFor(record)
      if (!serviceStatus(dataDir).running) throw new Error('服务未运行，先启动服务再刷新版本')
      const probe = await refreshActiveVersion(ctx, record, dataDir)
      return stateResponse(ctx, { result: { version: probe.version } })
    }),

    jsonRoute('GET', `${API}/installs/backups`, async () => {
      const record = activeOrThrow(loadRegistry())
      return { ok: true, backups: listBackups(record.root) }
    }),

    jsonRoute('POST', `${API}/installs/create`, async (body) => {
      if (installTask?.status === 'running') throw new Error('已有安装任务在运行')
      const root = typeof body.root === 'string' ? body.root.trim() : ''
      if (!root) throw new Error('缺少 root（目标安装目录绝对路径）')
      const registry = loadRegistry()
      let dataDir = typeof body.dataDir === 'string' && body.dataDir.trim() ? body.dataDir.trim() : null
      if (!dataDir && registry.installs.length > 0) {
        // A second installation must not share the service identity of the first.
        dataDir = join(dirname(root), 'userdata')
      }
      const channel = body.channel === 'alpha' ? 'alpha' : 'release'
      void runInstall(ctx, { root, channel, dataDir })
      return stateResponse(ctx, { result: { started: true, root, dataDir: dataDir || defaultDataDir() } })
    }),

    jsonRoute('POST', `${API}/service/start`, async () => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const result = await startService(ctx, record, dataDir)
      if (result.version) updateInstall(record.id, { version: result.version, lastUsedAt: Date.now() })
      return stateResponse(ctx, { result: { ready: Boolean(result.version), version: result.version || '' } })
    }),

    jsonRoute('POST', `${API}/service/stop`, async () => {
      const record = activeOrThrow(loadRegistry())
      const result = await stopService(ctx, record, dataDirFor(record))
      return stateResponse(ctx, { result: { stopped: result.stopped } })
    }),

    jsonRoute('POST', `${API}/account/login`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const result = await runAccountAction(ctx, record, dataDirFor(record), 'login', body)
      return stateResponse(ctx, { result })
    }),

    jsonRoute('POST', `${API}/account/logout`, async () => {
      const record = activeOrThrow(loadRegistry())
      const result = await runAccountAction(ctx, record, dataDirFor(record), 'logout')
      return stateResponse(ctx, { result })
    }),

    jsonRoute('POST', `${API}/update/check`, async (body) => {
      const record = pickInstall(loadRegistry(), body.id)
      const channel = body.channel === 'alpha' ? 'alpha' : 'release'
      const info = await checkUpdate(record, { channel })
      lastCheck = info
      return stateResponse(ctx, { result: info })
    }),

    jsonRoute('POST', `${API}/update/start`, async (body) => {
      if (updateTask?.status === 'running') throw new Error('已有更新任务在运行')
      const record = pickInstall(loadRegistry(), body.id)
      const channel = body.channel === 'alpha' ? 'alpha' : 'release'
      void runUpdate(ctx, record, dataDirFor(record), channel)
      return stateResponse(ctx, { result: { started: true } })
    }),

    jsonRoute('POST', `${API}/update/cancel`, async () => {
      if (!updateAbort && !installAbort) throw new Error('没有正在运行的任务')
      updateAbort?.abort(new Error('cancelled'))
      installAbort?.abort(new Error('cancelled'))
      return stateResponse(ctx, { result: { cancelled: true } })
    }),

    jsonRoute('GET', `${API}/tasks`, () => ({ ok: true, tasks: tasks.list() })),

    queryRoute(`${API}/tasks/log`, (url) => {
      const id = url.searchParams.get('id') || ''
      const since = Number.parseInt(url.searchParams.get('since') || '0', 10) || 0
      const task = tasks.get(id)
      if (!task) throw new Error('任务不存在')
      return { ok: true, task: task.snapshot(), lines: task.linesSince(since) }
    }),

    jsonRoute('POST', `${API}/commands/run`, async (body) => {
      const name = String(body.name || '')
      if (isLongCommand(name)) throw new Error('长命令请使用 run/start')
      const registry = loadRegistry()
      const record = activeOrThrow(registry)
      const dataDir = dataDirFor(record)
      const task = await runShort(ctx, record, dataDir, name, body.input || {})
      return stateResponse(ctx, { result: { task: task.snapshot(), lines: linesOf(task) } })
    }),

    jsonRoute('GET', `${API}/projects`, async () => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const task = await runShort(ctx, record, dataDir, 'project list', {})
      const lines = linesOf(task)
      const projects = attachProjectPaths(parseProjects(lines), readWorkspacePaths(dataDir))
      return { ok: true, projects, receipt: task.receipt, lines }
    }),

    queryRoute(`${API}/projects/detect`, (url) => ({
      ok: true,
      ...detectUniAppProject(url.searchParams.get('path') || ''),
    })),

    queryRoute(`${API}/fs/list`, (url) =>
      listPickerDirectory(url.searchParams.get('path') || ''),
    ),

    jsonRoute('POST', `${API}/projects/open`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const task = await runShort(ctx, record, dataDir, 'project open', { path: body.path })
      return stateResponse(ctx, { result: { receipt: task.receipt, lines: linesOf(task) } })
    }),

    jsonRoute('POST', `${API}/run/start`, async (body) => {
      const platform = ['app-android', 'app-ios', 'web'].includes(body.platform) ? body.platform : 'web'
      assertRunStartAllowed(platform)
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const name = platform === 'web' ? 'launch web' : platform === 'app-ios' ? 'launch app-ios' : 'launch app-android'
      const requested = { project: body.project, ...(body.options || {}) }
      if (platform !== 'web' && body.deviceId) requested.deviceId = body.deviceId
      const prepared = prepareRunTaskInput(name, requested, record)
      const argv = buildArgv(name, prepared.input)
      const task = tasks.create('run', runTaskMeta(name, prepared.input, body.project, prepared.meta))
      void executeTask(ctx, { task, install: record, dataDir, argv, timeoutMs: 30 * 60_000 })
      return stateResponse(ctx, { result: { task: task.snapshot() } })
    }),

    jsonRoute('POST', `${API}/run/stop`, async (body) => {
      if (body.taskId) {
        const task = tasks.get(String(body.taskId))
        if (!task || task.kind !== 'run') throw new Error('运行任务不存在')
        if (task.status !== 'running') throw new Error('运行任务已结束')
        task.cancel()
        return stateResponse(ctx, { result: { cancelled: task.id, cancelledIds: [task.id] } })
      }
      const running = runningRunTasks()
      if (running.length === 0) throw new Error('当前没有运行任务')
      for (const task of running) task.cancel()
      return stateResponse(ctx, {
        result: { cancelled: running[0].id, cancelledIds: running.map((task) => task.id) },
      })
    }),

    queryRoute(`${API}/bases`, async (url) => {
      const record = activeOrThrow(loadRegistry())
      const project = url.searchParams.get('project') || ''
      if (!project) throw new Error('缺少 project')
      return { ok: true, ...basesForProject(project, record.root) }
    }),

    queryRoute(`${API}/run/status`, async (url) => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const project = url.searchParams.get('project') || ''
      const task = await runShort(ctx, record, dataDir, 'launch status', { project })
      return { ok: true, status: parseLaunchStatus(linesOf(task)), receipt: task.receipt }
    }),

    queryRoute(`${API}/devices`, async (url) => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const requested = url.searchParams.get('platforms') || url.searchParams.get('platform') || ''
      const platforms = requested
        ? [...new Set(requested.split(',').map((value) => value.trim()).filter(Boolean))]
        : DEVICE_PLATFORMS
      const unknown = platforms.filter((platform) => !DEVICE_PLATFORMS.includes(platform))
      if (unknown.length > 0) throw new Error(`不支持的平台：${unknown.join(', ')}`)
      const outcomes = await Promise.all(
        platforms.map(async (platform) => {
          try {
            const task = await runShort(ctx, record, dataDir, 'devices list', { platform })
            return { platform, devices: parseDevices(linesOf(task), platform), receipt: task.receipt }
          } catch (error) {
            return { platform, error: String(error?.message ?? error) }
          }
        }),
      )
      const seen = new Set()
      const devices = []
      const platformErrors = []
      for (const outcome of outcomes) {
        if (outcome.error) {
          platformErrors.push({ platform: outcome.platform, error: outcome.error })
          continue
        }
        for (const device of outcome.devices) {
          const key = `${outcome.platform}:${device.id}`
          if (seen.has(key)) continue
          seen.add(key)
          devices.push(device)
        }
      }
      return {
        ok: true,
        devices,
        platformErrors,
        receipt: platformErrors.length > 0 ? `${devices.length} 台设备，${platformErrors.length} 个平台查询失败` : `发现 ${devices.length} 台设备`,
      }
    }),

    jsonRoute('POST', `${API}/devices/restart`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const task = await runShort(ctx, record, dataDir, 'restart app', {
        project: body.project,
        deviceId: body.deviceId,
        debug: body.debug === true,
      })
      return stateResponse(ctx, { result: { receipt: task.receipt, lines: linesOf(task) } })
    }),

    jsonRoute('POST', `${API}/devices/screenshot`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const platform = ['app-android', 'app-ios', 'app-harmony', 'web'].includes(body.platform)
        ? body.platform
        : 'app-android'
      const name = `${Date.now()}-${platform}.png`
      mkdirSync(screenshotsDir(), { recursive: true })
      const file = join(screenshotsDir(), name)
      const task = await runShort(ctx, record, dataDir, 'screencap', {
        project: body.project,
        platform,
        deviceId: body.deviceId,
        saveFile: file,
        fullPage: body.fullPage === undefined ? true : body.fullPage === true,
      })
      const ok = Boolean(task.receipt?.ok) && existsSync(file) && statSync(file).size > 0
      return stateResponse(ctx, {
        result: { ok, name: ok ? name : '', receipt: task.receipt, lines: linesOf(task) },
      })
    }),

    jsonRoute('POST', `${API}/log/start`, async (body) => {
      assertIdle()
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const platform = typeof body.platform === 'string' && body.platform ? body.platform : 'app-android'
      const argv = buildArgv('logcat', {
        platform,
        project: body.project,
        deviceId: body.deviceId,
        mode: body.mode || 'prevBuild',
      })
      const task = tasks.create('logcat', { platform, project: body.project })
      void executeTask(ctx, { task, install: record, dataDir, argv, timeoutMs: 60 * 60_000 })
      return stateResponse(ctx, { result: { task: task.snapshot() } })
    }),

    jsonRoute('POST', `${API}/log/stop`, async () => {
      const running = tasks.runningOf(['logcat'])
      if (!running) throw new Error('当前没有日志跟随任务')
      running.cancel()
      return stateResponse(ctx, { result: { cancelled: running.id } })
    }),

    jsonRoute('POST', `${API}/publish/web`, async (body) => {
      assertIdle()
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const argv = buildArgv('publish web', {
        project: body.project,
        webTitle: body.webTitle,
        webDomain: body.webDomain,
        ssr: body.ssr,
        webHosting: body.webHosting,
        provider: body.provider,
        spaceId: body.spaceId,
      })
      const task = tasks.create('publish', { name: 'publish web', project: body.project })
      void executeTask(ctx, { task, install: record, dataDir, argv, timeoutMs: 60 * 60_000 })
      return stateResponse(ctx, { result: { task: task.snapshot() } })
    }),

    jsonRoute('POST', `${API}/pack/start`, async (body) => {
      assertIdle()
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const platforms = String(body.platform || 'android')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
      if (platforms.length === 0) throw new Error('请至少选择一个打包平台')
      if (platforms.some((item) => item !== 'android' && item !== 'ios')) {
        throw new Error('打包平台仅支持 android、ios')
      }
      const platform = platforms.join(',')
      let config = typeof body.config === 'string' ? body.config : ''
      let cleanup = null
      if (body.config && typeof body.config === 'object') {
        const tmp = join(dataRoot(), 'tmp')
        mkdirSync(tmp, { recursive: true })
        config = join(tmp, `pack-${Date.now()}.json`)
        writeFileSync(
          config,
          JSON.stringify(
            {
              ...body.config,
              project: body.project,
              platform,
              iscustom: body.iscustom === true,
              safemode: body.safemode === true,
              sourceMap: body.sourceMap === true,
              dsyms: body.dsyms === true,
            },
            null,
            2,
          ),
          { mode: 0o600 },
        )
        cleanup = () => rmSync(config, { force: true })
      }
      const argv = buildArgv(
        'pack',
        config
          ? { config }
          : {
              project: body.project,
              platform,
              safemode: body.safemode,
              iscustom: body.iscustom,
              sourceMap: body.sourceMap,
              dsyms: body.dsyms,
              async: body.async === true,
            },
      )
      const task = tasks.create('pack', { name: 'pack', project: body.project, platform })
      void (async () => {
        try {
          await executeTask(ctx, { task, install: record, dataDir, argv, timeoutMs: 60 * 60_000 })
        } finally {
          cleanup?.()
        }
      })()
      return stateResponse(ctx, { result: { task: task.snapshot(), inlineConfig: Boolean(cleanup) } })
    }),

    queryRoute(`${API}/pack/status`, async (url) => {
      const record = activeOrThrow(loadRegistry())
      const task = await runShort(ctx, record, dataDirFor(record), 'pack status', {
        project: url.searchParams.get('project') || '',
      })
      return {
        ok: true,
        status: parsePackStatus(linesOf(task)),
        lines: linesOf(task),
        at: Date.now(),
        receipt: task.receipt,
      }
    }),

    jsonRoute('POST', `${API}/pack/artifact`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const task = await runShort(
        ctx,
        record,
        dataDirFor(record),
        'pack artifact',
        { project: body.project, ticket: body.ticket },
        300_000,
      )
      return { ok: true, artifact: parsePackArtifact(linesOf(task)), receipt: task.receipt }
    }),

    jsonRoute('POST', `${API}/pack/cancel`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const task = await runShort(ctx, record, dataDirFor(record), 'pack cancel', {
        project: body.project,
        platform: cancelPlatform(body.platform) || body.platform,
      })
      return stateResponse(ctx, { result: { receipt: task.receipt, lines: linesOf(task) } })
    }),

    jsonRoute('POST', `${API}/pack/precheck`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const task = await runShort(ctx, record, dataDirFor(record), 'pack precheck', { project: body.project }, 180_000)
      return { ok: true, precheck: parseJsonPayload(linesOf(task)), receipt: task.receipt, lines: linesOf(task) }
    }),

    jsonRoute('POST', `${API}/pack/cert-alias`, async (body) => {
      if (typeof body.storepassword !== 'string' || body.storepassword === '') throw new Error('缺少证书密码')
      const record = activeOrThrow(loadRegistry())
      // The password travels through argv for this one call only; it is never
      // written to disk, task meta or logs.
      const task = await runShort(ctx, record, dataDirFor(record), 'pack certAlias', {
        certfile: body.certfile,
        storepassword: body.storepassword,
      })
      return { ok: true, aliases: parseCertAliases(linesOf(task)), receipt: task.receipt }
    }),

    jsonRoute('GET', `${API}/market/plugins`, async () => {
      const record = activeOrThrow(loadRegistry())
      return { ok: true, plugins: listInstalled(record.root) }
    }),

    jsonRoute('POST', `${API}/market/info`, async (body) => {
      const id = String(body.id || '')
      if (!validPluginId(id)) throw new Error('插件 id 非法')
      return { ok: true, plugin: await fetchPluginMeta(id) }
    }),

    jsonRoute('POST', `${API}/market/install`, async (body) => {
      const id = String(body.id || '')
      const url = typeof body.url === 'string' ? body.url.trim() : ''
      const task = startPluginInstall(id, url)
      return stateResponse(ctx, { result: { task: task.snapshot() } })
    }),

    jsonRoute('POST', `${API}/market/uninstall`, async (body) => {
      const result = removePluginDir(String(body.id || ''))
      return stateResponse(ctx, { result })
    }),

    jsonRoute('GET', `${API}/service/log`, async () => {
      const record = activeOrThrow(loadRegistry())
      return { ok: true, warnings: recentWarnings(dataDirFor(record)) }
    }),
  ]

  for (const route of routes) {
    ctx.effect(
      () => ctx.webServer.register({ kind: 'exact', path: route.path, handler: route.handler }),
      `dsh-hbx: ${route.method} ${route.path}`,
    )
  }

  // SSE: backlog + live lines for one task, ending when the task finishes.
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${API}/stream`,
        handler(req, res) {
          const url = new URL(req.url || '/', 'http://localhost')
          const taskId = url.searchParams.get('taskId') || ''
          const since = Number.parseInt(url.searchParams.get('since') || '0', 10) || 0
          const task = tasks.get(taskId)
          if (!task) {
            writeJson(res, 404, { ok: false, error: '任务不存在' })
            return
          }
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
            'x-accel-buffering': 'no',
          })
          const send = (event, data) => {
            res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          }
          for (const entry of task.linesSince(since)) send('line', entry)
          if (task.status !== 'running') {
            send('end', task.snapshot())
            res.end()
            return
          }
          const unsubscribe = task.subscribe((payload) => {
            if (payload.type === 'end') {
              send('end', payload.task)
              unsubscribe()
              res.end()
              return
            }
            send('line', payload.entry)
          })
          const heartbeat = setInterval(() => {
            try {
              res.write(': ping\n\n')
            } catch {
              /* the client went away */
            }
          }, 15_000)
          req.on('close', () => {
            clearInterval(heartbeat)
            unsubscribe()
          })
        },
      }),
    `dsh-hbx: GET ${API}/stream`,
  )

  // Screenshots are written under the plugin data directory and served back
  // by exact name; traversal is rejected before touching the filesystem.
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${API}/screenshot`,
        handler(req, res) {
          if (req.method !== 'GET') {
            res.setHeader('allow', 'GET')
            writeJson(res, 405, { ok: false, error: 'method not allowed' })
            return
          }
          const url = new URL(req.url || '/', 'http://localhost')
          const name = url.searchParams.get('name') || ''
          if (!/^[A-Za-z0-9._-]+\.png$/.test(name)) {
            writeJson(res, 400, { ok: false, error: '文件名不合法' })
            return
          }
          const dir = resolve(screenshotsDir())
          const file = resolve(dir, name)
          if (!file.startsWith(`${dir}/`) || !existsSync(file)) {
            writeJson(res, 404, { ok: false, error: '截图不存在' })
            return
          }
          const data = readFileSync(file)
          res.writeHead(200, {
            'content-type': 'image/png',
            'content-length': String(data.length),
            'cache-control': 'no-store',
          })
          res.end(data)
        },
      }),
    `dsh-hbx: GET ${API}/screenshot`,
  )
}
