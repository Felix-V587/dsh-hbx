/**
 * Host half of the dsh-hbx bundle.
 *
 * M1 scope: install registry (add/activate/remove), service guard
 * (status/start/stop), update check (official docs page), resumable download
 * with MD5 verification, staged replacement with backup/rollback, and plugin
 * restoration. CLI commands run through `ctx.subprocess` with the Qt display
 * and install/data identity injected explicitly.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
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
import { buildArgv, isLongCommand } from './host/commands.js'
import { executeTask } from './host/runner.js'
import { parseDevices, parseLaunchStatus, parseProjects } from './host/parser.js'
import { recentWarnings } from './host/serviceLog.js'
import { readWorkspacePaths } from './host/prefs.js'

export const name = 'dsh-hbx'
export const inject = ['webServer', 'subprocess']

const API = '/api/hbx-desktop'
const PLUGIN_VERSION = '0.1.0'

const tasks = new TaskManager({ maxLines: 5000, keep: 20 })

let lastCheck = null
let updateTask = null
let updateAbort = null
let installTask = null
let installAbort = null

/** Only key names are read from `.user.json`; values are account tokens. */
function detectAccount(dataDir) {
  try {
    const raw = readFileSync(join(dataDir, '.user.json'), 'utf8')
    const keys = Object.keys(JSON.parse(raw))
    if (keys.length === 0) return { loggedIn: false, account: '' }
    return { loggedIn: true, account: keys[0] }
  } catch {
    return { loggedIn: false, account: '' }
  }
}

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
    plugin: { name: '@local/dsh-hbx', version: PLUGIN_VERSION, milestone: 'M1' },
    host: {
      platform: process.platform,
      node: process.version,
      display: process.env.DISPLAY || '',
    },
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
    runTaskId: tasks.runningOf(['run'])?.id ?? null,
    logTaskId: tasks.runningOf(['logcat'])?.id ?? null,
    capabilities: ['state', 'installs', 'service', 'update', 'commands', 'run'],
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
  const routes = [
    jsonRoute('GET', `${API}/state`, () => collectState(ctx)),

    jsonRoute('GET', `${API}/installs`, () => {
      const registry = loadRegistry()
      return {
        ok: true,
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
      const removed = removeInstall(String(body.id || ''))
      return stateResponse(ctx, { result: { removed: { id: removed.id, root: removed.root } } })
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
      const paths = readWorkspacePaths(dataDir)
      const projects = parseProjects(lines).map((project) => ({
        ...project,
        path: paths.find((candidate) => basename(candidate) === project.name) || '',
      }))
      return { ok: true, projects, receipt: task.receipt, lines }
    }),

    jsonRoute('POST', `${API}/projects/open`, async (body) => {
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const task = await runShort(ctx, record, dataDir, 'project open', { path: body.path })
      return stateResponse(ctx, { result: { receipt: task.receipt, lines: linesOf(task) } })
    }),

    jsonRoute('POST', `${API}/run/start`, async (body) => {
      const running = tasks.runningOf(['run'])
      if (running) throw new Error(`已有运行任务（${running.id}），先停止再启动`)
      const record = activeOrThrow(loadRegistry())
      const dataDir = dataDirFor(record)
      const platform = body.platform === 'app-android' ? 'app-android' : 'web'
      const name = platform === 'web' ? 'launch web' : 'launch app-android'
      const input = { project: body.project, ...(body.options || {}) }
      if (platform === 'app-android' && body.deviceId) input.deviceId = body.deviceId
      const argv = buildArgv(name, input)
      const task = tasks.create('run', { name, project: body.project, platform })
      void executeTask(ctx, { task, install: record, dataDir, argv, timeoutMs: 30 * 60_000 })
      return stateResponse(ctx, { result: { task: task.snapshot() } })
    }),

    jsonRoute('POST', `${API}/run/stop`, async () => {
      const running = tasks.runningOf(['run'])
      if (!running) throw new Error('当前没有运行任务')
      running.cancel()
      return stateResponse(ctx, { result: { cancelled: running.id } })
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
      const platform = url.searchParams.get('platform') || 'android'
      const task = await runShort(ctx, record, dataDir, 'devices list', { platform })
      return { ok: true, devices: parseDevices(linesOf(task)), receipt: task.receipt }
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
      const running = tasks.runningOf(['run', 'logcat'])
      if (running) throw new Error(`已有任务在运行（${running.id}），先停止再继续`)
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
