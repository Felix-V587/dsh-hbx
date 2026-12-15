import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { dataRoot } from './paths.js'

const MAX_ENTRIES = 1000

function pickerStateFile() {
  return join(dataRoot(), 'file-picker.json')
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function rememberedDir() {
  try {
    const raw = JSON.parse(readFileSync(pickerStateFile(), 'utf8'))
    const dir = typeof raw?.lastDir === 'string' ? raw.lastDir : ''
    if (dir && isDirectory(dir)) return dir
  } catch {
    /* missing or corrupt state: fall back to home */
  }
  return ''
}

function rememberDir(dir) {
  try {
    mkdirSync(dataRoot(), { recursive: true })
    writeFileSync(pickerStateFile(), JSON.stringify({ lastDir: dir }), { mode: 0o600 })
  } catch {
    /* remembering the directory is a convenience; never break listing */
  }
}

function expandPath(raw, base) {
  if (raw === '~') return homedir()
  if (raw.startsWith('~/') || raw.startsWith('~\\')) return join(homedir(), raw.slice(2))
  return isAbsolute(raw) ? resolve(raw) : resolve(base, raw)
}

function readDirectory(dir) {
  const entries = []
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name)
    let directory = item.isDirectory()
    if (item.isSymbolicLink()) {
      try {
        directory = statSync(path).isDirectory()
      } catch {
        directory = false
      }
    }
    entries.push({ name: item.name, path, isDir: directory })
  }
  entries.sort((left, right) => {
    if (left.isDir !== right.isDir) return left.isDir ? -1 : 1
    return left.name.localeCompare(right.name)
  })
  return {
    entries: entries.slice(0, MAX_ENTRIES),
    truncated: entries.length > MAX_ENTRIES,
  }
}

/**
 * List a directory for the plugin's file manager. A missing or invalid input
 * falls back to the last opened directory, then to the user's home directory.
 * Every successful listing remembers the directory for the next open.
 */
export function listPickerDirectory(input = '') {
  const home = homedir()
  const remembered = rememberedDir()
  const fallback = remembered || home
  const raw = String(input ?? '').trim()
  let wanted = ''
  let dir = ''
  let file = ''
  let notice = ''

  if (raw) {
    wanted = expandPath(raw, fallback)
    try {
      const stat = statSync(wanted)
      if (stat.isDirectory()) {
        dir = wanted
      } else {
        dir = dirname(wanted)
        file = wanted
      }
    } catch {
      const parent = dirname(wanted)
      if (isDirectory(parent)) {
        dir = parent
        notice = '路径不存在，已打开所在目录'
      } else {
        notice = '路径不存在，已打开上次目录'
      }
    }
  }

  if (!dir) dir = isDirectory(fallback) ? fallback : home

  let listing
  try {
    listing = readDirectory(dir)
  } catch (error) {
    const retry = isDirectory(fallback) ? fallback : home
    if (retry === dir) throw error
    dir = retry
    listing = readDirectory(dir)
    notice = '目录不可访问，已打开上次目录'
  }

  rememberDir(dir)
  return {
    ok: true,
    dir,
    parent: dirname(dir) === dir ? '' : dirname(dir),
    home,
    file,
    notice,
    entries: listing.entries,
    truncated: listing.truncated,
  }
}
