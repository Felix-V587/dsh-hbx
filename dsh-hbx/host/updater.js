import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { runCli } from './cli.js'
import { readCliVersion, serviceStatus, startService, stopService } from './service.js'
import { compareVersions, downloadUrl, parseReleaseLinks } from './versions.js'

export const DEFAULT_EXTRA_PLUGINS = ['compile-typescript']

export const DOC_URL = 'https://hx.dcloud.net.cn/zh-cn/Tutorial/install/linux-cli.md'
export const DOWNLOAD_BASE = 'https://download1.dcloud.net.cn/download'

function config(overrides = {}) {
  return {
    docUrl: process.env.HBX_DOC_URL || DOC_URL,
    downloadBase: process.env.HBX_DOWNLOAD_BASE || DOWNLOAD_BASE,
    ...overrides,
  }
}

/** Read the official page and return the newest tarball for one channel. */
export async function checkUpdate(install, options = {}) {
  const settings = config(options)
  const channel = options.channel === 'alpha' ? 'alpha' : 'release'
  const fetchImpl = options.fetchImpl || fetch
  const response = await fetchImpl(settings.docUrl, { signal: options.signal })
  if (!response.ok) throw new Error(`拉取官方下载页失败：HTTP ${response.status}`)
  const text = await response.text()
  const links = parseReleaseLinks(text)
  const entry = links[channel]
  if (!entry) throw new Error(`官方页面没有 ${channel} 的 Linux 包名（页面结构可能变了）`)
  return {
    channel,
    current: install?.version || '',
    latest: entry.version,
    file: entry.file,
    url: downloadUrl(settings.downloadBase, entry.file),
    upToDate: install?.version ? compareVersions(entry.version, install.version) <= 0 : false,
  }
}

function uniqueBackupPath(root) {
  let candidate = `${root}.bak`
  let index = 1
  while (existsSync(candidate)) {
    candidate = `${root}.bak-${index}`
    index += 1
  }
  return candidate
}

function backupLabel(root) {
  const name = root.split('/').filter(Boolean).pop() || 'HBuilderX'
  return name
}

/** List managed backups next to the installation, newest first. */
export function listBackups(root) {
  const base = dirname(root)
  const prefix = `${backupLabel(root)}.bak`
  try {
    return readdirSync(base)
      .filter((name) => name === prefix || name.startsWith(`${prefix}-`))
      .map((name) => {
        const path = join(base, name)
        let size = 0
        try {
          size = statSync(path).size
        } catch {
          size = 0
        }
        return { name, path, size }
      })
  } catch {
    return []
  }
}

export function pruneBackups(root, keep = 1) {
  const candidates = listBackups(root)
    .map((entry) => ({ ...entry, mtimeMs: safeMtime(entry.path) }))
    .sort((left, right) => right.mtimeMs - left.mtimeMs)
  const removed = []
  for (const entry of candidates.slice(Math.max(0, keep))) {
    try {
      rmSync(entry.path, { recursive: true, force: true })
      removed.push(entry.path)
    } catch {
      /* keep going; the caller reports what remains */
    }
  }
  return removed
}

function safeMtime(path) {
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}

async function runManaged(ctx, argv, options = {}) {
  const handle = ctx.subprocess.spawn({
    argv,
    cwd: options.cwd || dirname(argv[0]),
    stdio: {
      stdin: 'ignore',
      stdout: { maxBytes: 2 * 1024 * 1024 },
      stderr: { maxBytes: 2 * 1024 * 1024 },
    },
    graceMs: 5000,
    signal: options.signal,
  })
  const outcome = await handle.done
  return {
    exitCode: outcome.exitCode,
    stdout: handle.collected.stdout?.readFrom(0)?.text ?? '',
    stderr: handle.collected.stderr?.readFrom(0)?.text ?? '',
  }
}

export async function extractTarball(ctx, file, targetDir, signal) {
  mkdirSync(targetDir, { recursive: true })
  const tar = await ctx.subprocess.resolveExecutable('tar')
  const result = await runManaged(ctx, [tar, '-xzf', file, '-C', targetDir], { signal })
  if (result.exitCode !== 0) {
    throw new Error(`解压失败：${(result.stderr || result.stdout || '').trim() || `exit ${result.exitCode}`}`)
  }
  return targetDir
}

/** Free bytes on the filesystem that holds `path`, or 0 when unknown. */
export function freeBytes(path) {
  try {
    const stats = statfsSync(path)
    return stats.bavail * stats.bsize
  } catch {
    return 0
  }
}

/** Approximate directory size in bytes; 0 when it cannot be measured. */
export async function directorySize(ctx, path) {
  try {
    const du = await ctx.subprocess.resolveExecutable('du')
    const result = await runManaged(ctx, [du, '-sb', path])
    const match = result.stdout.trim().match(/^(\d+)/)
    return match ? Number.parseInt(match[1], 10) : 0
  } catch {
    return 0
  }
}

/**
 * Refuse an update that cannot fit: the downloaded archive is extracted next
 * to the old tree, and the old tree is kept as a backup during the swap.
 */
export async function ensureDiskSpace(ctx, { base, root, downloadSize }) {
  const free = freeBytes(base)
  if (free <= 0) return { free: 0, required: 0, ok: true }
  const installed = await directorySize(ctx, root)
  // A not-yet-installed target has no size of its own; estimate from the archive.
  const estimate = installed > 0 ? installed : (downloadSize || 0) * 2.6
  const required = Math.round((downloadSize || 0) + estimate * 2.1)
  return { free, required, ok: free >= required }
}

/**
 * Install a tarball into a directory that does not exist yet (or is empty).
 * The caller registers the installation after the service verifies the version,
 * so a failed first start leaves no registry entry behind.
 */
export async function installFromTarball(ctx, options) {
  const { targetRoot, file, version, signal, onPhase = () => {} } = options
  if (!targetRoot || !targetRoot.startsWith('/')) throw new Error('安装目录必须是绝对路径')
  if (!file || !existsSync(file)) throw new Error('安装包不存在')
  const base = dirname(targetRoot)
  mkdirSync(base, { recursive: true })
  if (existsSync(targetRoot)) {
    const entries = readdirSync(targetRoot)
    if (entries.length > 0) throw new Error(`目标目录已存在且非空：${targetRoot}`)
    rmSync(targetRoot, { recursive: true, force: true })
  }

  const staging = join(base, `.hbx-install-${version || 'new'}-${process.pid}`)
  onPhase('extracting', { version })
  rmSync(staging, { recursive: true, force: true })
  try {
    await extractTarball(ctx, file, staging, signal)
    let stagedRoot = join(staging, 'HBuilderX')
    if (!existsSync(join(stagedRoot, 'cli'))) {
      stagedRoot = existsSync(join(staging, 'cli')) ? staging : ''
    }
    if (!stagedRoot || !existsSync(join(stagedRoot, 'cli'))) {
      throw new Error('安装包结构不符合预期（找不到 cli）')
    }
    onPhase('moving', { version })
    renameSync(stagedRoot, targetRoot)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
  try {
    rmSync(file, { force: true })
  } catch {
    /* archive is disposable once extracted */
  }
  return { root: targetRoot }
}

function restoreExtraPlugins(backupRoot, newRoot, extraPlugins) {
  const restored = []
  const skipped = []
  for (const plugin of extraPlugins) {
    const target = join(newRoot, 'plugins', plugin)
    if (existsSync(target)) {
      skipped.push(plugin)
      continue
    }
    const source = join(backupRoot, 'plugins', plugin)
    if (!existsSync(source)) continue
    try {
      cpSync(source, target, { recursive: true })
      restored.push(plugin)
    } catch {
      /* the caller reports the mismatch through the version check */
    }
  }
  return { restored, skipped }
}

/**
 * Replace an installation with a staged tarball.
 *
 * The old tree is renamed to `<root>.bak-<version>` and restored if extraction
 * verification fails. The service is stopped before the swap and started
 * afterwards; the running version is compared with the target.
 */
export async function applyUpdate(ctx, options) {
  const {
    install,
    dataDir,
    file,
    version,
    channel = 'release',
    onPhase = () => {},
    signal,
    extraPlugins = DEFAULT_EXTRA_PLUGINS,
    keepBackups = 1,
  } = options

  if (!install?.root) throw new Error('没有可更新的安装')
  if (!file || !existsSync(file)) throw new Error('更新包不存在')
  if (!version) throw new Error('缺少目标版本')

  const root = install.root
  const base = dirname(root)
  const staging = join(base, `.hbx-staging-${version}-${process.pid}`)
  const current = install.version || ''
  const backup = `${root}.bak${current ? `-${current}` : ''}`
  const keepTarball = options.keepTarball === true

  onPhase('extracting', { version })
  rmSync(staging, { recursive: true, force: true })
  try {
    await extractTarball(ctx, file, staging, signal)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  }

  let stagedRoot = join(staging, 'HBuilderX')
  if (!existsSync(stagedRoot)) {
    stagedRoot = existsSync(join(staging, 'cli')) ? staging : ''
  }
  if (!stagedRoot || !existsSync(join(stagedRoot, 'cli'))) {
    rmSync(staging, { recursive: true, force: true })
    throw new Error('更新包结构不符合预期（找不到 cli）')
  }
  if (!keepTarball) {
    try {
      rmSync(file, { force: true })
    } catch {
      /* the archive is only a convenience once extracted */
    }
  }

  onPhase('stopping', { version })
  const wasRunning = serviceStatus(dataDir).running
  if (wasRunning) await stopService(ctx, install, dataDir)

  onPhase('swapping', { version })
  const finalBackup = existsSync(backup) ? uniqueBackupPath(root) : backup
  try {
    renameSync(root, finalBackup)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    if (wasRunning) await startService(ctx, install, dataDir).catch(() => {})
    throw new Error(`无法备份旧版本：${error?.message ?? error}`)
  }

  try {
    renameSync(stagedRoot, root)
  } catch (error) {
    renameSync(finalBackup, root)
    rmSync(staging, { recursive: true, force: true })
    if (wasRunning) await startService(ctx, install, dataDir).catch(() => {})
    throw new Error(`无法启用新版本：${error?.message ?? error}`)
  }
  rmSync(staging, { recursive: true, force: true })

  onPhase('restoring-plugins', { version })
  const plugins = restoreExtraPlugins(finalBackup, root, extraPlugins)

  onPhase('starting', { version })
  let started = { ready: false, version: '' }
  try {
    started = await startService(ctx, { ...install, root, cliPath: join(root, 'cli') }, dataDir)
  } catch {
    started = { ready: false, version: '' }
  }

  const verified = started.version ? compareVersions(started.version, version) >= 0 : false
  if (!verified) {
    onPhase('rolling-back', { version })
    try {
      await stopService(ctx, { ...install, root, cliPath: join(root, 'cli') }, dataDir).catch(() => {})
    } catch {
      /* best effort */
    }
    rmSync(root, { recursive: true, force: true })
    renameSync(finalBackup, root)
    if (wasRunning) {
      await startService(ctx, { ...install, root, cliPath: join(root, 'cli') }, dataDir).catch(() => {})
    }
    return {
      ok: false,
      rolledBack: true,
      version: current,
      backup: '',
      started: started.version,
      restoredPlugins: [],
      removedBackups: [],
    }
  }

  onPhase('pruning', { version })
  const removedBackups = pruneBackups(root, keepBackups)

  return {
    ok: true,
    rolledBack: false,
    version: started.version,
    backup: finalBackup,
    restoredPlugins: plugins.restored,
    removedBackups,
  }
}

export async function currentVersion(ctx, install, dataDir) {
  if (serviceStatus(dataDir).running) {
    const probe = await readCliVersion(ctx, install, dataDir)
    if (probe.version) return probe.version
  }
  const result = await runCli(ctx, install, dataDir, ['version'], { timeoutMs: 30_000 })
  return result.stdout.trim()
}
