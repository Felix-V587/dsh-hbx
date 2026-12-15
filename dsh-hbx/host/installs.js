import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { dataRoot } from './paths.js'
import { ensureDir, readJson, writeJsonAtomic } from './store.js'

const registryFile = () => join(dataRoot(), 'installs.json')

function emptyRegistry() {
  return { version: 1, activeId: '', installs: [] }
}

function isValidRecord(record) {
  return (
    record &&
    typeof record.id === 'string' &&
    typeof record.root === 'string' &&
    isAbsolute(record.root) &&
    typeof record.version === 'string'
  )
}

export function loadRegistry() {
  const raw = readJson(registryFile(), null)
  if (!raw || !Array.isArray(raw.installs)) return emptyRegistry()
  return {
    version: 1,
    activeId: typeof raw.activeId === 'string' ? raw.activeId : '',
    installs: raw.installs.filter(isValidRecord),
  }
}

export function saveRegistry(registry) {
  ensureDir(dataRoot())
  writeJsonAtomic(registryFile(), registry)
  return registry
}

/** Resolve and validate a directory that is expected to contain `cli`. */
export function scanInstall(root) {
  if (typeof root !== 'string' || root.trim() === '') throw new Error('安装目录不能为空')
  if (!isAbsolute(root)) throw new Error('安装目录必须是绝对路径')
  let real
  try {
    real = realpathSync(root)
  } catch {
    throw new Error(`目录不存在：${root}`)
  }
  const cliPath = join(real, 'cli')
  if (!existsSync(cliPath)) throw new Error(`不是 HBuilderX 安装目录（缺少 cli）：${real}`)
  return {
    root: real,
    cliPath,
    appPath: join(real, 'HBuilderX'),
    appExists: existsSync(join(real, 'HBuilderX')),
  }
}

/** Version recorded by the CLI itself; the data directory wins over the root. */
export function readVersion(root, dataDir) {
  const candidates = [dataDir && join(dataDir, '.inst'), join(root, '..', '.inst')].filter(Boolean)
  for (const file of candidates) {
    try {
      const raw = readFileSync(file, 'utf8').trim()
      if (raw) return raw
    } catch {
      /* try the next candidate */
    }
  }
  return ''
}

export function addInstall(root, options = {}) {
  const scanned = scanInstall(root)
  const registry = loadRegistry()
  const dataDir = options.dataDir || null
  const existing = registry.installs.find((record) => record.root === scanned.root)
  if (existing) {
    if (options.activate !== false) registry.activeId = existing.id
    existing.lastUsedAt = Date.now()
    if (dataDir) existing.dataDir = dataDir
    saveRegistry(registry)
    return { record: existing, registry, created: false }
  }
  const record = {
    id: randomUUID(),
    root: scanned.root,
    cliPath: scanned.cliPath,
    source: options.source || 'existing',
    channel: options.channel || 'release',
    version: options.version || readVersion(scanned.root, dataDir || null),
    dataDir,
    addedAt: Date.now(),
    lastUsedAt: Date.now(),
  }
  registry.installs.push(record)
  if (options.activate !== false) registry.activeId = record.id
  saveRegistry(registry)
  return { record, registry, created: true }
}

export function activateInstall(id) {
  const registry = loadRegistry()
  const record = registry.installs.find((item) => item.id === id)
  if (!record) throw new Error('安装不存在')
  registry.activeId = record.id
  record.lastUsedAt = Date.now()
  saveRegistry(registry)
  return record
}

export function updateInstall(id, patch) {
  const registry = loadRegistry()
  const record = registry.installs.find((item) => item.id === id)
  if (!record) throw new Error('安装不存在')
  Object.assign(record, patch)
  saveRegistry(registry)
  return record
}

/**
 * Resolve a directory that is safe to delete as part of an explicit
 * "remove installation" action. The registry can only be populated through
 * scanInstall, but these checks also protect paths that were edited by hand.
 */
function safeRemovalRoot(root) {
  if (typeof root !== 'string' || !isAbsolute(root)) throw new Error('安装目录不是绝对路径，拒绝删除')
  let stat
  try {
    stat = lstatSync(root)
  } catch {
    throw new Error(`安装目录不存在，无法删除：${root}`)
  }
  if (stat.isSymbolicLink()) throw new Error('安装目录是符号链接，拒绝删除')
  if (!stat.isDirectory()) throw new Error('安装路径不是目录，拒绝删除')
  const real = realpathSync(root)
  const segments = real.split(sep).filter(Boolean)
  if (segments.length < 2) throw new Error('拒绝对根目录或过浅路径执行删除')
  const home = existsSync(homedir()) ? realpathSync(homedir()) : homedir()
  // Never remove a directory that contains the user's home or plugin data.
  for (const protectedPath of [home, dataRoot()]) {
    if (!protectedPath) continue
    const rel = relative(real, protectedPath)
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
      throw new Error(`拒绝删除包含受保护目录的路径：${real}`)
    }
  }
  return real
}

/** Move an installation aside first so a registry write failure can be rolled back. */
function moveInstallToTrash(root) {
  const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`
  const trashDir = join(dataRoot(), 'trash')
  ensureDir(trashDir)
  const destination = join(trashDir, `${basename(root)}-${stamp}`)
  try {
    renameSync(root, destination)
    return destination
  } catch (error) {
    if (error?.code !== 'EXDEV') throw new Error(`无法移除安装目录：${error?.message ?? error}`)
    // The install and the plugin data live on different filesystems: use a
    // sibling staging name, which is still atomic and on the same device.
    const sibling = join(dirname(root), `.${basename(root)}.removed-${stamp}`)
    renameSync(root, sibling)
    return sibling
  }
}

/**
 * Registry removal. Installation files are kept unless `options.deleteFiles`
 * is explicitly true; in that case they are moved to a temporary trash path,
 * the registry is updated, and the trash is then cleaned. The active install
 * is refused for file deletion.
 */
export function removeInstall(id, options = {}) {
  const registry = loadRegistry()
  const index = registry.installs.findIndex((item) => item.id === id)
  if (index < 0) throw new Error('安装不存在')
  const removed = registry.installs[index]
  let trash = ''
  if (options.deleteFiles === true) {
    if (registry.activeId === id) throw new Error('不能删除当前在用安装的目录，请先切换到其他安装')
    trash = moveInstallToTrash(safeRemovalRoot(removed.root))
  }
  registry.installs.splice(index, 1)
  if (registry.activeId === id) registry.activeId = registry.installs[0]?.id || ''
  try {
    saveRegistry(registry)
  } catch (error) {
    if (trash) {
      try {
        renameSync(trash, removed.root)
      } catch {
        /* the directory stays in the trash; the original error is still reported */
      }
    }
    throw error
  }
  if (trash) {
    try {
      rmSync(trash, { recursive: true, force: true })
    } catch (error) {
      removed.cleanupWarning = `目录已移到临时位置 ${trash}，但清理失败：${String(error?.message ?? error)}`
    }
  }
  removed.filesDeleted = options.deleteFiles === true
  return removed
}

export function activeInstall(registry = loadRegistry()) {
  return registry.installs.find((item) => item.id === registry.activeId) || registry.installs[0] || null
}

export function findDetected(candidates, registry) {
  for (const candidate of candidates) {
    try {
      const scanned = scanInstall(candidate)
      if (!registry.installs.some((record) => record.root === scanned.root)) {
        return { ...scanned, version: readVersion(scanned.root, null) }
      }
    } catch {
      /* not an install */
    }
  }
  return null
}
