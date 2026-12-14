import { stripTimestamp } from './cli.js'
import { detectPackStage } from './parser.js'

/**
 * Parse a CLI JSON payload that is printed after a log timestamp, possibly
 * surrounded by extra text lines.
 */
export function parseJsonPayload(lines) {
  const text = (lines || []).map((line) => stripTimestamp(line)).join('\n')
  for (const [open, close] of [
    ['{', '}'],
    ['[', ']'],
  ]) {
    const start = text.indexOf(open)
    const end = text.lastIndexOf(close)
    if (start < 0 || end <= start) continue
    try {
      return JSON.parse(text.slice(start, end + 1))
    } catch {
      /* try the next shape */
    }
  }
  return null
}

const FAILURE = /失败|错误|\berror\b|\bfailed\b|denied/i
const DONE = /打包成功|打包完成|已提交|提交成功|Cloud Packing|队列中|构建完成|成功/i

/**
 * Normalize `pack status` output into a small structured status object.
 */
export function parsePackStatus(lines) {
  const text = (lines || []).join('\n')
  const failure = (lines || []).find((line) => FAILURE.test(line) && line.trim() !== '') || ''
  const doneLine = (lines || []).filter((line) => DONE.test(line)).pop() || ''
  return {
    stage: detectPackStage(text),
    failed: failure !== '',
    done: !failure && doneLine !== '',
    message: failure || doneLine,
  }
}

/** Normalize `pack artifact --json true` output. */
export function parsePackArtifact(lines) {
  const payload = parseJsonPayload(lines)
  if (!payload || typeof payload !== 'object') return null
  const url = payload.url || payload.downloadUrl || payload.download_url || ''
  return {
    state: String(payload.state ?? payload.status ?? ''),
    url: typeof url === 'string' ? url : '',
    path: typeof payload.path === 'string' ? payload.path : '',
    ticket: String(payload.ticket ?? ''),
    raw: payload,
  }
}

/** Normalize `pack certAlias --json true` output. */
export function parseCertAliases(lines) {
  const payload = parseJsonPayload(lines)
  if (Array.isArray(payload)) {
    return payload
      .map((item) => (typeof item === 'string' ? item : String(item?.alias || item?.name || '')))
      .filter(Boolean)
  }
  return (lines || []).map((line) => stripTimestamp(line).trim()).filter(Boolean)
}

/** Build the platform argument accepted by `pack cancel`. */
export function cancelPlatform(platform) {
  if (platform === 'app-android' || platform === 'app-ios') return platform
  if (platform === 'android') return 'app-android'
  if (platform === 'ios') return 'app-ios'
  return ''
}
