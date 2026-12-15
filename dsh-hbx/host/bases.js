import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { detectUniAppProject, isCliProject } from './projects.js'

/** HBuilderX launcher plugins that ship a standard base under plugins/<id>/base. */
export const STANDARD_LAUNCHERS = [
  { plugin: 'launcher', appType: 'uni-app', vapor: false, label: 'uni-app' },
  { plugin: 'uniappx-launcher', appType: 'uni-app-x', vapor: false, label: 'uni-app x' },
  { plugin: 'uniappx-vapor-launcher', appType: 'uni-app-x', vapor: true, label: 'uni-app x 蒸汽' },
]

const ANDROID_BASE_FILES = {
  false: 'android_base.apk',
  true: 'android_base_vapor.apk',
}

function statSafe(path) {
  try {
    return statSync(path)
  } catch {
    return null
  }
}

function fileInfo(path) {
  const stat = statSafe(path)
  if (!stat) return null
  return { size: stat.size, mtimeMs: stat.mtimeMs, isDirectory: stat.isDirectory() }
}

function readVersionMap(baseDir) {
  const map = {}
  try {
    for (const line of readFileSync(join(baseDir, 'version.txt'), 'utf8').split(/\r?\n/)) {
      const index = line.indexOf('=')
      if (index <= 0) continue
      map[line.slice(0, index).trim()] = line.slice(index + 1).trim()
    }
  } catch {
    /* version.txt is optional */
  }
  return map
}

function listDir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

function platformOfName(name, isDirectory) {
  const lower = name.toLowerCase()
  if (lower.endsWith('.apk')) return { platform: 'android', target: 'device' }
  if (lower.endsWith('.ipa')) return { platform: 'ios', target: 'device' }
  if (isDirectory && lower.endsWith('.app')) return { platform: 'ios', target: 'simulator' }
  return null
}

function standardEntry(launcher, platform, target, files, baseDir, versionMap) {
  const names = files.map((file) => file.name)
  let name = ''
  let signed = true
  let ready = true
  let reason = ''
  let originalPath = ''
  if (platform === 'android') {
    const preferred = ANDROID_BASE_FILES[String(launcher.vapor)]
    name =
      names.find((item) => item === preferred) ||
      names.find((item) => item.toLowerCase().endsWith('.apk') && /vapor/i.test(item) === launcher.vapor) ||
      names.find((item) => item.toLowerCase().endsWith('.apk')) ||
      ''
  } else if (platform === 'ios' && target === 'device') {
    const signedName = names.find((item) => /_signed\.ipa$/i.test(item))
    const unsignedName = names.find((item) => item.toLowerCase().endsWith('.ipa'))
    name = signedName || unsignedName || ''
    signed = Boolean(signedName)
    originalPath = unsignedName ? join(baseDir, unsignedName) : ''
    if (unsignedName && !signedName) {
      ready = false
      reason = `iOS 标准基座尚未签名：缺少 ${join(baseDir, 'iPhone_base_signed.ipa')}`
    }
  } else if (platform === 'ios' && target === 'simulator') {
    name = names.find((item) => item.toLowerCase().endsWith('.app')) || ''
  }
  if (!name) return null
  const path = join(baseDir, name)
  const info = fileInfo(path)
  if (!info) return null
  const versionKey =
    platform === 'android' ? 'android_version' : target === 'simulator' ? 'iphone_version' : 'iphone_version'
  return {
    id: `standard:${launcher.plugin}:${platform}:${target}`,
    kind: 'standard',
    plugin: launcher.plugin,
    appType: launcher.appType,
    vapor: launcher.vapor,
    appTypeLabel: launcher.label,
    platform,
    target,
    label: `${launcher.label} 标准基座`,
    fileName: name,
    path,
    originalPath,
    exists: true,
    signed,
    ready,
    reason,
    size: info.size,
    mtimeMs: info.mtimeMs,
    version: versionMap[versionKey] || versionMap.hbuilderx_version || '',
  }
}

/** Scan plugins/<launcher>/base directories of an HBuilderX installation. */
export function scanStandardBases(installRoot) {
  const root = String(installRoot || '')
  if (!root) return []
  const results = []
  for (const launcher of STANDARD_LAUNCHERS) {
    const baseDir = join(root, 'plugins', launcher.plugin, 'base')
    const versions = readVersionMap(baseDir)
    const files = listDir(baseDir)
    for (const [platform, target] of [
      ['android', 'device'],
      ['ios', 'device'],
      ['ios', 'simulator'],
    ]) {
      const relevant = files.filter((file) => {
        const kind = platformOfName(file.name, file.isDirectory())
        return kind && kind.platform === platform && kind.target === target
      })
      const entry = standardEntry(launcher, platform, target, relevant, baseDir, versions)
      if (entry) results.push(entry)
    }
  }
  return results
}

export function projectUnpackageDir(projectPath, detection = {}) {
  const cliProject = detection.cliProject ?? isCliProject(projectPath, detection.manifestPath)
  return join(projectPath, cliProject ? 'dist' : 'unpackage')
}

export function customBaseFileName(platform, target, vapor) {
  const suffix = vapor ? '_vapor' : ''
  if (platform === 'android') return `android_debug${suffix}.apk`
  if (target === 'simulator') return `Pandora_simulator_debug${suffix}.app`
  return `iOS_debug${suffix}.ipa`
}

export function defaultCustomBasePath(projectPath, platform, target, options = {}) {
  const detection = options.detection || detectUniAppProject(projectPath)
  const dir = options.unpackageDir || projectUnpackageDir(projectPath, detection)
  return join(dir, 'debug', customBaseFileName(platform, target, Boolean(options.vapor ?? detection.vapor)))
}

function walkBaseFiles(root, projectPath, depth, seen, add) {
  if (depth > 5 || seen.size > 4000) return
  for (const entry of listDir(root)) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'cache') continue
    const path = join(root, entry.name)
    seen.add(path)
    if (seen.size > 4000) return
    if (entry.isDirectory()) {
      if (entry.name.toLowerCase().endsWith('.app')) {
        add(path, true)
        continue
      }
      walkBaseFiles(path, projectPath, depth + 1, seen, add)
      continue
    }
    if (entry.isFile()) add(path, false)
  }
}

/** Scan project unpackage/dist for custom base artifacts. */
export function scanCustomBases(projectPath, options = {}) {
  const detection = options.detection || detectUniAppProject(projectPath)
  const effectiveDir = projectUnpackageDir(projectPath, detection)
  const roots = []
  for (const dir of [join(projectPath, 'unpackage'), effectiveDir]) {
    if (!roots.includes(dir) && existsSync(dir)) roots.push(dir)
  }
  const defaults = [
    { platform: 'android', target: 'device', name: 'Android 自定义基座' },
    { platform: 'ios', target: 'device', name: 'iOS 自定义基座' },
    { platform: 'ios', target: 'simulator', name: 'iOS 模拟器自定义基座' },
  ].map((item) => {
    const path = defaultCustomBasePath(projectPath, item.platform, item.target, {
      detection,
      unpackageDir: effectiveDir,
    })
    const info = fileInfo(path)
    return { ...item, path, exists: Boolean(info), size: info?.size || 0, mtimeMs: info?.mtimeMs || 0 }
  })
  const defaultSet = new Set(defaults.map((item) => resolve(item.path)))
  const files = []
  const seen = new Set()
  for (const root of roots) {
    walkBaseFiles(root, projectPath, 0, seen, (path, isDirectory) => {
      const name = basename(path)
      const kind = platformOfName(name, isDirectory)
      if (!kind) return
      // For iOS device both signed/unsigned ipa are valid custom bases; keep both.
      const info = fileInfo(path)
      if (!info) return
      const resolved = resolve(path)
      files.push({
        id: `custom:${resolved}`,
        kind: 'custom',
        platform: kind.platform,
        target: kind.target,
        name: name.replace(/\.(apk|ipa|app)$/i, ''),
        fileName: name,
        path: resolved,
        relativePath: relative(projectPath, resolved),
        source: basename(root),
        default: defaultSet.has(resolved),
        size: info.size,
        mtimeMs: info.mtimeMs,
      })
    })
  }
  files.sort((a, b) => Number(b.default) - Number(a.default) || b.mtimeMs - a.mtimeMs)
  return { roots, effectiveDir, defaults, files }
}

export function basesForProject(projectPath, installRoot) {
  const detection = detectUniAppProject(projectPath)
  return {
    installRoot: String(installRoot || ''),
    standardRoots: STANDARD_LAUNCHERS.map((launcher) =>
      join(String(installRoot || ''), 'plugins', launcher.plugin, 'base'),
    ),
    project: {
      path: detection.path,
      projectPath: detection.projectPath,
      appType: detection.appType,
      appTypeLabel: detection.appType === 'uni-app-x' ? 'uni-app x' : detection.appType === 'uni-app' ? 'uni-app' : '',
      vapor: Boolean(detection.vapor),
      cliProject: Boolean(detection.cliProject),
      reason: detection.reason,
      manifestPath: detection.manifestPath,
      androidPackageName: detection.androidPackageName,
      iosBundleId: detection.iosBundleId,
    },
    standard: scanStandardBases(installRoot),
    custom: scanCustomBases(projectPath, { detection }),
  }
}

function compatibleStandard(base, detection) {
  if (!detection.appType) return true
  if (base.appType !== detection.appType) return false
  return Boolean(base.vapor) === Boolean(detection.vapor)
}

function standardForRun(projectPath, detection, platform, target, installRoot, requested) {
  const all = scanStandardBases(installRoot).filter(
    (base) => base.platform === platform && base.target === target,
  )
  if (requested) {
    const picked = all.find((base) => base.id === requested || base.path === requested)
    if (!picked) throw new Error(`未找到所选标准基座：${requested}`)
    if (!compatibleStandard(picked, detection)) {
      throw new Error(`所选标准基座（${picked.label}）与项目类型不匹配`)
    }
    if (!picked.ready) throw new Error(picked.reason || '所选标准基座不可用')
    return picked
  }
  const compatible = all.filter((base) => compatibleStandard(base, detection))
  const ready = compatible.find((base) => base.ready)
  if (ready) return ready
  const first = compatible[0] || all[0]
  if (first && !first.ready) throw new Error(first.reason || '标准基座不可用')
  const label = platform === 'android' ? 'Android' : target === 'simulator' ? 'iOS 模拟器' : 'iOS'
  throw new Error(`没有可用的 ${label} 标准基座，请检查 HBuilderX 插件目录`)
}

function backupThenCopy(source, target) {
  const dir = dirname(target)
  mkdirSync(dir, { recursive: true })
  const backup = `${target}.dsh-backup`
  if (existsSync(target) && !existsSync(backup) && resolve(source) !== resolve(target)) {
    copyFileSync(target, backup)
  }
  copyFileSync(source, target)
}

/**
 * Normalize run options for Android/iOS: validate the selected base and map a
 * custom path onto the arguments supported by HBuilderX CLI.
 */
export function prepareRunInput(input, options = {}) {
  const projectPath = String(input.project || '').trim()
  if (!projectPath) throw new Error('缺少 project')
  const platform = options.platform === 'app-ios' ? 'app-ios' : 'app-android'
  const detection = detectUniAppProject(projectPath)
  const kind = platform === 'app-android' ? 'android' : 'ios'
  const target = platform === 'app-ios' && input.iosTarget === 'simulator' ? 'simulator' : 'device'
  const next = { ...input }
  const baseType = next.playground === 'custom' ? 'custom' : 'standard'
  const meta = { baseType, target }

  if (baseType === 'standard') {
    const base = standardForRun(
      projectPath,
      detection,
      kind,
      target,
      options.installRoot || '',
      next.standardBase || '',
    )
    next.playground = 'standard'
    delete next.customType
    delete next.ipaPath
    delete next.packageName
    delete next.localRepoPath
    delete next.customBasePath
    delete next.standardBase
    meta.basePath = base.path
    meta.baseFileName = base.fileName
    meta.standardBaseId = base.id
    meta.standardBaseLabel = base.label
    return { input: next, meta }
  }

  // HBuilderX can also run an already-installed custom base by package name
  // (customType=device + packageName) without touching project files.
  if (
    kind === 'android' &&
    next.customType === 'device' &&
    typeof next.packageName === 'string' &&
    next.packageName.trim() !== ''
  ) {
    next.playground = 'custom'
    next.customType = 'device'
    next.packageName = next.packageName.trim()
    delete next.standardBase
    delete next.customBasePath
    delete next.ipaPath
    meta.basePath = ''
    meta.customType = 'device'
    meta.packageName = next.packageName
    return { input: next, meta }
  }

  const vapor = Boolean(detection.vapor)
  const expected = defaultCustomBasePath(projectPath, kind, target, { detection, vapor })
  const requested = String(next.customBasePath || next.ipaPath || '').trim()
  const sourcePath = requested ? resolve(requested) : expected
  if (requested && !isAbsolute(requested)) {
    throw new Error('自定义基座路径必须是绝对路径')
  }
  const stat = statSafe(sourcePath)
  const suffix = sourcePath.toLowerCase()
  if (kind === 'android') {
    if (!stat || !stat.isFile() || !suffix.endsWith('.apk')) {
      throw new Error(`Android 自定义基座必须是存在的 .apk 文件：${sourcePath}`)
    }
  } else if (target === 'simulator') {
    if (!stat || !stat.isDirectory() || !suffix.endsWith('.app')) {
      throw new Error(`iOS 模拟器自定义基座必须是存在的 .app 目录：${sourcePath}`)
    }
  } else if (!stat || !stat.isFile() || !suffix.endsWith('.ipa')) {
    throw new Error(`iOS 自定义基座必须是存在的 .ipa 文件：${sourcePath}`)
  }

  next.playground = 'custom'
  delete next.standardBase
  delete next.customBasePath
  delete next.packageName
  delete next.localRepoPath
  delete next.ipaPath
  if (kind === 'android') {
    if (resolve(sourcePath) !== resolve(expected)) {
      try {
        backupThenCopy(sourcePath, expected)
      } catch (error) {
        throw new Error(`无法将自定义基座复制到 ${expected}：${error.message}`)
      }
      meta.stagedFrom = sourcePath
    }
    next.customType = 'local'
    meta.basePath = expected
    meta.baseFileName = basename(expected)
  } else {
    if (resolve(sourcePath) === resolve(expected)) {
      next.customType = 'local'
    } else {
      next.customType = 'device'
      next.ipaPath = sourcePath
    }
    meta.basePath = sourcePath
    meta.baseFileName = basename(sourcePath)
  }
  delete next.customBasePath
  return { input: next, meta }
}
