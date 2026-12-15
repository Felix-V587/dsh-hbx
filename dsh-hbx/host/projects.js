import { readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const UNI_APP_PLATFORM_KEYS = [
  'app-plus',
  'app-harmony',
  'h5',
  'quickapp',
  'mp-weixin',
  'mp-alipay',
  'mp-baidu',
  'mp-toutiao',
  'mp-lark',
  'mp-qq',
  'mp-kuaishou',
  'mp-harmony',
]

function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Remove // and block comments without touching quoted strings. */
export function stripJsonComments(source) {
  let output = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    const next = source[index + 1]
    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      output += char
      continue
    }
    if (char === '/' && next === '/') {
      index += 2
      while (index < source.length && source[index] !== '\n' && source[index] !== '\r') index += 1
      if (index < source.length) output += source[index]
      continue
    }
    if (char === '/' && next === '*') {
      index += 2
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        if (source[index] === '\n') output += '\n'
        index += 1
      }
      index += 1
      continue
    }
    output += char
  }
  return output
}

function stripTrailingCommas(source) {
  let output = ''
  let inString = false
  let escaped = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      output += char
      continue
    }
    if (char === ',') {
      let nextIndex = index + 1
      while (nextIndex < source.length && /\s/.test(source[nextIndex])) nextIndex += 1
      if (source[nextIndex] === '}' || source[nextIndex] === ']') continue
    }
    output += char
  }
  return output
}

export function parseJsonc(source) {
  const withoutBom = String(source || '').replace(/^\uFEFF/, '')
  return JSON.parse(stripTrailingCommas(stripJsonComments(withoutBom)))
}

function isClassicUniApp(manifest) {
  if (typeof manifest.appid === 'string' && manifest.appid.startsWith('__UNI__')) return true
  return UNI_APP_PLATFORM_KEYS.some((key) => Object.prototype.hasOwnProperty.call(manifest, key))
}

function emptyResult(projectPath, reason) {
  return {
    path: projectPath,
    projectPath,
    appType: null,
    manifestPath: '',
    reason,
  }
}

/**
 * Detect a real uni-app or uni-app x project at an exact workspace root.
 * HBuilderX projects keep manifest.json at the root; CLI projects keep it in src/.
 */
export function detectUniAppProject(input) {
  const raw = String(input || '').trim()
  if (!raw) return emptyResult('', 'empty-path')
  const projectPath = resolve(raw)
  try {
    if (!statSync(projectPath).isDirectory()) return emptyResult(projectPath, 'not-directory')
  } catch {
    return emptyResult(projectPath, 'not-found')
  }

  let sawManifest = false
  let sawPages = false
  let invalidManifest = false
  let invalidPages = false
  for (const directory of [projectPath, join(projectPath, 'src')]) {
    const manifestPath = join(directory, 'manifest.json')
    const pagesPath = join(directory, 'pages.json')
    const hasManifest = isFile(manifestPath)
    const hasPages = isFile(pagesPath)
    sawManifest ||= hasManifest
    sawPages ||= hasPages
    if (!hasManifest || !hasPages) continue

    let manifest
    try {
      manifest = parseJsonc(readFileSync(manifestPath, 'utf8'))
    } catch {
      invalidManifest = true
      continue
    }
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      invalidManifest = true
      continue
    }
    let pages
    try {
      pages = parseJsonc(readFileSync(pagesPath, 'utf8'))
    } catch {
      invalidPages = true
      continue
    }
    if (!pages || typeof pages !== 'object' || Array.isArray(pages) || !Array.isArray(pages.pages)) {
      invalidPages = true
      continue
    }
    if (Object.prototype.hasOwnProperty.call(manifest, 'uni-app-x')) {
      return {
        path: projectPath,
        projectPath,
        appType: 'uni-app-x',
        manifestPath,
        reason: '',
      }
    }
    if (isClassicUniApp(manifest)) {
      return {
        path: projectPath,
        projectPath,
        appType: 'uni-app',
        manifestPath,
        reason: '',
      }
    }
  }

  if (invalidManifest) return emptyResult(projectPath, 'invalid-manifest')
  if (invalidPages) return emptyResult(projectPath, 'invalid-pages')
  if (sawManifest && !sawPages) return emptyResult(projectPath, 'missing-pages')
  if (!sawManifest) return emptyResult(projectPath, 'missing-manifest')
  return emptyResult(projectPath, 'not-uniapp')
}
