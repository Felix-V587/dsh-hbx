import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { downloadFile, fileMd5, remoteMd5 } from './download.js'

const PLUGIN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const BUILTIN_DIRS = new Set(['npm', 'node', 'cli', 'hbuilderx'])
const PLUGIN_PAGE = 'https://ext.dcloud.net.cn/plugin?name='
const ZIP_RE = /https:\/\/download1\.dcloud\.net\.cn\/hbuilderx\/patch\/[A-Za-z0-9._-]+\.zip/g

export function validPluginId(id) {
  return typeof id === 'string' && PLUGIN_ID.test(id)
}

/**
 * Extract the download URL and version from a plugin detail page. The page is
 * an SPA but embeds the static download link in its bootstrap JSON.
 */
export function parsePluginPage(html, id) {
  // The bootstrap JSON may escape slashes; normalize before matching.
  const text = String(html || '').replace(/\\\//g, '/')
  const urls = [...new Set(text.match(ZIP_RE) || [])]
  const own = urls.find((url) => url.includes(`/${id}.`)) || urls[0] || ''
  const version = versionFromUrl(own)
  const pluginId = (text.match(/'id'\s*:\s*(\d+)/) || text.match(/"id"\s*:\s*(\d+)/) || [])[1] || ''
  return {
    id,
    pluginId,
    url: own,
    version,
    page: `${PLUGIN_PAGE}${encodeURIComponent(id)}`,
  }
}

/** `<id>.<version>.zip` → `<version>`; returns '' when the name does not fit. */
export function versionFromUrl(url) {
  const match = /\/[A-Za-z0-9_-]+\.([0-9][0-9A-Za-z.-]*)\.zip$/.exec(String(url || ''))
  return match ? match[1] : ''
}

export async function fetchPluginMeta(id, options = {}) {
  if (!validPluginId(id)) throw new Error('插件 id 非法')
  const { fetchImpl = fetch, signal } = options
  const page = `${PLUGIN_PAGE}${encodeURIComponent(id)}`
  const response = await fetchImpl(page, { signal, headers: { 'user-agent': 'Mozilla/5.0' } })
  if (!response.ok) throw new Error(`插件页请求失败：HTTP ${response.status}`)
  const html = await response.text()
  return parsePluginPage(html, id)
}

async function runManaged(ctx, argv, options = {}) {
  const handle = ctx.subprocess.spawn({
    argv,
    cwd: options.cwd || '/',
    env: options.env || {},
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
    stdout: handle.collected?.stdout?.readFrom(0)?.text ?? '',
    stderr: handle.collected?.stderr?.readFrom(0)?.text ?? '',
    handle,
  }
}

function npmCommand(root) {
  return join(root, 'plugins', 'npm', 'npm')
}

/** Run the bundled npm in a plugin directory; returns false when npm failed. */
export async function runNpmInstall(ctx, { root, dir, signal }) {
  const npm = npmCommand(root)
  if (!existsSync(npm)) return { ok: true, skipped: true }
  const result = await runManaged(ctx, [npm, 'install', '--no-audit', '--no-fund'], {
    cwd: dir,
    signal,
    env: { ...process.env, PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin' },
  })
  return { ok: result.exitCode === 0, output: `${result.stdout}\n${result.stderr}`.trim() }
}

/**
 * Unpack a downloaded plugin zip into plugins/<id>, keeping the previous copy
 * as a rollback target until npm install (when needed) succeeds.
 */
export async function installPluginZip(ctx, options) {
  const { root, id, file, signal, onPhase = () => {}, npmInstall = runNpmInstall } = options
  if (!validPluginId(id)) throw new Error('插件 id 非法')
  if (!existsSync(file)) throw new Error(`插件包不存在：${file}`)

  const pluginsDir = join(root, 'plugins')
  mkdirSync(pluginsDir, { recursive: true })
  const stamp = String(Date.now())
  const staging = join(pluginsDir, `.staging-${id}-${stamp}`)
  const backup = join(pluginsDir, `.backup-${id}-${stamp}`)
  const target = join(pluginsDir, id)

  onPhase('extract', `解压插件 ${id}`)
  const unzip = await ctx.subprocess.resolveExecutable('unzip')
  const extracted = await runManaged(ctx, [unzip, '-o', '-q', file, '-d', staging], { signal })
  if (extracted.exitCode !== 0) {
    rmSync(staging, { recursive: true, force: true })
    throw new Error(`解压失败：${(extracted.stderr || extracted.stdout || '').trim() || `exit ${extracted.exitCode}`}`)
  }

  // Some archives wrap everything in one top-level directory.
  let source = staging
  if (!existsSync(join(source, 'package.json'))) {
    const entries = readdirSync(staging, { withFileTypes: true })
    if (entries.length === 1 && entries[0].isDirectory()) source = join(staging, entries[0].name)
  }
  if (!existsSync(source)) throw new Error('插件包结构异常')

  onPhase('install', '替换插件目录')
  if (existsSync(target)) renameSync(target, backup)
  try {
    renameSync(source, target)
    onPhase('dependencies', '安装插件依赖')
    let pkg = {}
    try {
      pkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))
    } catch {
      pkg = {}
    }
    const hasDependencies = pkg.dependencies && Object.keys(pkg.dependencies).length > 0
    if (hasDependencies) {
      const npm = await npmInstall(ctx, { root, dir: target, signal })
      if (!npm || npm.ok === false) {
        throw new Error(`插件依赖安装失败：${String(npm?.output || '').slice(-600)}`)
      }
    }
    rmSync(staging, { recursive: true, force: true })
    rmSync(backup, { recursive: true, force: true })
    return { id, version: String(pkg.version || ''), name: String(pkg.name || id), target }
  } catch (error) {
    rmSync(target, { recursive: true, force: true })
    if (existsSync(backup)) renameSync(backup, target)
    rmSync(staging, { recursive: true, force: true })
    throw error
  }
}

/** List installed plugins by reading plugins/<id>/package.json. */
export function listInstalled(root) {
  const dir = join(root, 'plugins')
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || BUILTIN_DIRS.has(entry.name)) continue
    const pkgPath = join(dir, entry.name, 'package.json')
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
      out.push({ id: entry.name, name: String(pkg.name || entry.name), version: String(pkg.version || '') })
    } catch {
      out.push({ id: entry.name, name: entry.name, version: '' })
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

/** Download, verify and install a plugin inside a background task. */
export async function installPluginTask(ctx, options) {
  const {
    root,
    dataDir,
    task,
    id,
    url = '',
    signal,
    onPhase = (phase, message) => task.addLine(`[${phase}] ${message}`),
  } = options
  const downloads = join(dataDir, 'downloads', 'plugins')
  mkdirSync(downloads, { recursive: true })

  let meta
  if (url) {
    if (!/^https:\/\//i.test(url)) throw new Error('插件包地址必须是 https')
    meta = { id, url, version: versionFromUrl(url) }
    onPhase('resolve', `使用指定下载地址 ${url}`)
  } else {
    onPhase('resolve', `查询插件 ${id}`)
    meta = await fetchPluginMeta(id, { signal })
    if (!meta.url) {
      throw new Error(
        `插件 ${id} 的下载需要登录 DCloud 账号（市场接口返回登录页）。请在 HBuilderX 中登录后重试，或改用「从 URL 安装」并提供 zip 地址。`,
      )
    }
  }
  if (meta.version) task.addLine(`目标版本：${meta.version}`)

  const dest = join(downloads, `${id}-${meta.version || 'latest'}.zip`)
  const remote = await remoteMd5(meta.url)
  await downloadFile(meta.url, dest, {
    signal,
    expectedMd5: remote.md5,
    onProgress: (progress) => {
      if (progress.total > 0) task.addLine(`下载中 ${Math.round((progress.received / progress.total) * 100)}%`)
    },
  })
  if (remote.md5) {
    const local = await fileMd5(dest)
    if (local !== remote.md5) {
      rmSync(dest, { force: true })
      throw new Error('插件包校验失败')
    }
  }

  const result = await installPluginZip(ctx, { root, id, file: dest, signal, onPhase })
  task.addLine(`插件 ${result.id} 已安装${result.version ? `（${result.version}）` : ''}`)
  return result
}

/** Path helper kept here so callers do not duplicate layout knowledge. */
export function pluginDir(root, id) {
  return join(root, 'plugins', id)
}

export function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** Write text atomically-ish for config files that must be 0600. */
export function writePrivateJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 })
  return file
}
