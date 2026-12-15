import { stripTimestamp } from './cli.js'

/** `1 - uniapp-scs(UniApp_VUE)` → `{ index, name, type }`. */
export function parseProjects(lines) {
  const projects = []
  for (const raw of lines || []) {
    const match = String(raw).match(/^(\d+)\s*-\s*(.+)\(([^()]+)\)\s*$/)
    if (match) {
      projects.push({ index: Number.parseInt(match[1], 10), name: match[2].trim(), type: match[3].trim() })
    }
  }
  return projects
}

/** `launch status --json true` prints a timestamped JSON object. */
export function parseLaunchStatus(lines) {
  for (const raw of lines || []) {
    const line = stripTimestamp(raw).trim()
    if (!line.startsWith('{')) continue
    try {
      const value = JSON.parse(line)
      if (value && typeof value === 'object') return value
    } catch {
      /* keep looking */
    }
  }
  return null
}

/** Extract the dev server URL from `launch web` output. */
export function extractDevUrl(lines) {
  const text = (lines || []).join('\n')
  const preferred = text.match(/(?:Local|Network|Local:)\s*[:：]?\s*(https?:\/\/[^\s]+)/i)
  if (preferred) return preferred[1].replace(/[),.;]+$/, '')
  const any = text.match(/https?:\/\/[^\s]+/)
  return any ? any[0].replace(/[),.;]+$/, '') : ''
}

/** Detect the cloud-pack stage printed by `pack`. */
const STAGES = [
  ['检查状态', 'checking-status'],
  ['检查资源', 'checking-resources'],
  ['编译', 'compiling'],
  ['压缩', 'compressing'],
  ['提交', 'submitting'],
  ['队列', 'queued'],
  ['完成', 'completed'],
]

export function detectPackStage(line) {
  const text = String(line)
  for (const [needle, stage] of STAGES) {
    if (text.includes(needle)) return stage
  }
  return ''
}

/**
 * Device rows: `<id>` alone, or `<id>\t<name>` / `<id>  <name>`. The CLI has
 * printed both shapes across versions, so accept either.
 */
export function parseDevices(lines, platform = '') {
  return (lines || [])
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t+|\s{2,}/)
      const base = parts.length >= 2 ? { id: parts[0], name: parts.slice(1).join(' ') } : { id: line, name: line }
      return platform ? { ...base, platform } : base
    })
}
