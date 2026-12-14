import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export function ensureDir(dir, mode = 0o700) {
  try {
    mkdirSync(dir, { recursive: true, mode })
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
  }
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

/** Write through a sibling temp file so a crash never leaves half a registry. */
export function writeJsonAtomic(file, value, mode = 0o600) {
  ensureDir(dirname(file))
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode })
  try {
    chmodSync(temp, mode)
  } catch {
    /* best effort on filesystems without POSIX modes */
  }
  renameSync(temp, file)
}

export function fileExists(file) {
  return existsSync(file)
}
