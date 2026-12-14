import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs'
import { join } from 'node:path'

/** Read the last `maxBytes` of a file without loading the whole log. */
export function readTail(file, maxBytes = 200 * 1024) {
  if (!existsSync(file)) return ''
  let fd
  try {
    fd = openSync(file, 'r')
    const size = fstatSync(fd).size
    const start = Math.max(0, size - maxBytes)
    const length = size - start
    const buffer = Buffer.alloc(length)
    readSync(fd, buffer, 0, length, start)
    return buffer.toString('utf8')
  } catch {
    return ''
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

const STAMP = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3})/

/**
 * Recent service warnings/errors. The real failure reason often lives here
 * while the CLI only prints "查询打包状态失败".
 */
export function recentWarnings(dataDir, options = {}) {
  const withinMs = options.withinMs ?? 5 * 60 * 1000
  const limit = options.limit ?? 5
  const now = Date.now()
  const text = readTail(join(dataDir, '.log'))
  if (!text) return []
  const found = []
  for (const line of text.split('\n')) {
    if (!/\[(WARNING|ERROR):\]/.test(line)) continue
    const match = line.match(STAMP)
    const at = match ? Date.parse(match[1].replace(' ', 'T')) : 0
    if (now - at > withinMs || at > now + 60_000) continue
    found.push({ at, line: line.slice(0, 400) })
  }
  return found.slice(-limit)
}
