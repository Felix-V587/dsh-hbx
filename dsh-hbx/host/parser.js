import { basename } from 'node:path'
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

/**
 * `project list` only gives names. HBuilderX's workspace settings give paths;
 * join them by directory name so both the page and the agent tools can offer a
 * usable absolute path. When a name is duplicated, the first recorded path wins.
 */
export function attachProjectPaths(projects, paths) {
  const byName = new Map()
  for (const candidate of paths || []) {
    if (typeof candidate !== 'string') continue
    const path = candidate.trim()
    if (!path) continue
    const name = basename(path)
    if (name && !byName.has(name)) byName.set(name, path)
  }
  return (projects || []).map((project) => ({
    ...project,
    path: byName.get(project.name) || '',
  }))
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
