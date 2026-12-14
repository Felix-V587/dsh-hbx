import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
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

/** Registry removal only; installation files are never deleted here. */
export function removeInstall(id) {
  const registry = loadRegistry()
  const index = registry.installs.findIndex((item) => item.id === id)
  if (index < 0) throw new Error('安装不存在')
  const [removed] = registry.installs.splice(index, 1)
  if (registry.activeId === id) registry.activeId = registry.installs[0]?.id || ''
  saveRegistry(registry)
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
