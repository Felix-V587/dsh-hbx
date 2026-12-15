import { isAbsolute } from 'node:path'

function absolute(value, field) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`缺少 ${field}`)
  if (!isAbsolute(value)) throw new Error(`${field} 必须是绝对路径`)
  return value
}

function bool(argv, name, value) {
  if (value === true) argv.push(`--${name}`, 'true')
  else if (value === false) argv.push(`--${name}`, 'false')
  return argv
}

function text(argv, name, value) {
  if (typeof value === 'string' && value.trim() !== '') argv.push(`--${name}`, value)
  return argv
}

function oneOf(value, allowed, field) {
  if (value === undefined || value === null || value === '') return undefined
  if (!allowed.includes(value)) throw new Error(`${field} 只支持 ${allowed.join(' / ')}`)
  return value
}

function nativeBaseOptions(argv, input, platform) {
  const playground = oneOf(input.playground, ['standard', 'custom'], 'playground')
  const customType = oneOf(input.customType, ['local', 'device'], 'customType')
  if (customType && playground !== 'custom') throw new Error('customType 仅在 playground=custom 时有效')
  if (playground === 'custom' && customType === 'device') {
    const required = platform === 'android' ? 'packageName' : 'ipaPath'
    if (typeof input[required] !== 'string' || input[required].trim() === '') throw new Error(`缺少 ${required}`)
  }
  text(argv, 'playground', playground)
  text(argv, 'customType', customType)
  return argv
}

export const DEVICE_PLATFORMS = ['android', 'ios-iPhone', 'ios-simulator', 'mp-harmony', 'app-harmony']
const PLATFORMS = new Set(DEVICE_PLATFORMS)

/** Command registry: only these shapes can be executed. */
export const COMMANDS = {
  version: { long: false, argv: () => ['version'] },
  'user info': { long: false, argv: () => ['user', 'info'] },
  'app quit': { long: false, argv: () => ['app', 'quit'] },
  'project list': { long: false, argv: () => ['project', 'list'] },
  'project open': { long: false, argv: (input) => ['project', 'open', '--path', absolute(input.path, 'path')] },
  'project close': { long: false, argv: (input) => ['project', 'close', '--path', absolute(input.path, 'path')] },
  'devices list': {
    long: false,
    argv: (input) => {
      const platform = input.platform || 'android'
      if (!PLATFORMS.has(platform)) throw new Error(`不支持的平台：${platform}`)
      return ['devices', 'list', '--platform', platform]
    },
  },
  'launch status': {
    long: false,
    argv: (input) => ['launch', 'status', '--project', absolute(input.project, 'project'), '--json', 'true'],
  },
  'launch web': {
    long: true,
    argv: (input) => {
      const argv = ['launch', 'web', '--project', absolute(input.project, 'project')]
      text(argv, 'browser', input.browser || 'Chrome')
      bool(argv, 'compile', input.compile)
      text(argv, 'pagePath', input.pagePath)
      return argv
    },
  },
  'launch app-android': {
    long: true,
    argv: (input) => {
      const argv = ['launch', 'app-android', '--project', absolute(input.project, 'project')]
      text(argv, 'deviceId', input.deviceId)
      nativeBaseOptions(argv, input, 'android')
      text(argv, 'packageName', input.packageName)
      text(argv, 'localRepoPath', input.localRepoPath)
      bool(argv, 'native-log', input.nativeLog)
      bool(argv, 'cleanCache', input.cleanCache)
      bool(argv, 'compile', input.compile)
      text(argv, 'pagePath', input.pagePath)
      return argv
    },
  },
  'launch app-ios': {
    long: true,
    argv: (input) => {
      const argv = ['launch', 'app-ios', '--project', absolute(input.project, 'project')]
      text(argv, 'deviceId', input.deviceId)
      text(argv, 'iosTarget', oneOf(input.iosTarget, ['device', 'simulator'], 'iosTarget'))
      nativeBaseOptions(argv, input, 'ios')
      text(argv, 'ipaPath', input.ipaPath)
      bool(argv, 'native-log', input.nativeLog)
      bool(argv, 'cleanCache', input.cleanCache)
      bool(argv, 'compile', input.compile)
      text(argv, 'pagePath', input.pagePath)
      return argv
    },
  },
  'config get': { long: false, argv: (input) => ['config', 'get', '--key', String(input.key || '')] },
  'config set': {
    long: false,
    argv: (input) => {
      const argv = ['config', 'set', '--key', String(input.key || ''), '--value', String(input.value ?? '')]
      if (input.type === 'number' || input.type === 'boolean' || input.type === 'string') argv.push('--type', input.type)
      return argv
    },
  },
  logcat: {
    long: true,
    argv: (input) => {
      const platform = input.platform || 'app-android'
      const argv = ['logcat', platform]
      text(argv, 'project', input.project ? absolute(input.project, 'project') : '')
      text(argv, 'deviceId', input.deviceId)
      text(argv, 'mode', input.mode || 'prevBuild')
      return argv
    },
  },
  'restart app': {
    long: false,
    argv: (input) => {
      if (!input.deviceId) throw new Error('缺少 deviceId')
      const argv = [
        'restart',
        'app',
        '--project',
        absolute(input.project, 'project'),
        '--deviceId',
        String(input.deviceId),
      ]
      bool(argv, 'debug', input.debug)
      return argv
    },
  },
  screencap: {
    long: false,
    argv: (input) => {
      const allowed = new Set(['app-android', 'app-ios', 'app-harmony', 'web'])
      const platform = allowed.has(input.platform) ? input.platform : 'app-android'
      const argv = [
        'screencap',
        platform,
        '--project',
        absolute(input.project, 'project'),
        '--saveFile',
        absolute(input.saveFile, 'saveFile'),
      ]
      text(argv, 'deviceId', input.deviceId)
      text(argv, 'browser', input.browser)
      if (input.fullPage !== undefined) bool(argv, 'fullPage', input.fullPage)
      return argv
    },
  },
  'publish web': {
    long: true,
    argv: (input) => {
      const argv = ['publish', 'web', '--project', absolute(input.project, 'project')]
      text(argv, 'webTitle', input.webTitle)
      text(argv, 'webDomain', input.webDomain)
      bool(argv, 'ssr', input.ssr)
      bool(argv, 'webHosting', input.webHosting)
      text(argv, 'provider', input.provider)
      text(argv, 'spaceId', input.spaceId)
      return argv
    },
  },
  pack: {
    long: true,
    argv: (input) => {
      // The CLI rejects mixing --config with --project/--platform/flags.
      if (input.config) return ['pack', '--config', absolute(input.config, 'config')]
      const argv = ['pack', '--project', absolute(input.project, 'project')]
      text(argv, 'platform', input.platform)
      bool(argv, 'safemode', input.safemode)
      bool(argv, 'iscustom', input.iscustom)
      bool(argv, 'sourceMap', input.sourceMap)
      bool(argv, 'dsyms', input.dsyms)
      if (input.async === true) bool(argv, 'async', true)
      return argv
    },
  },
  'pack precheck': {
    long: false,
    argv: (input) => [
      'pack',
      '--project',
      absolute(input.project, 'project'),
      '--precheck',
      'true',
      '--json',
      'true',
    ],
  },
  'pack status': {
    long: false,
    argv: (input) => ['pack', 'status', '--project', absolute(input.project, 'project')],
  },
  'pack artifact': {
    long: false,
    argv: (input) => {
      const argv = ['pack', 'artifact', '--project', absolute(input.project, 'project'), '--json', 'true']
      text(argv, 'ticket', input.ticket)
      return argv
    },
  },
  'pack cancel': {
    long: false,
    argv: (input) => {
      const argv = ['pack', 'cancel', '--project', absolute(input.project, 'project')]
      if (input.platform === 'app-android' || input.platform === 'app-ios') {
        argv.push('--platform', input.platform)
      }
      return argv
    },
  },
  'pack certAlias': {
    long: false,
    argv: (input) => {
      if (typeof input.storepassword !== 'string' || input.storepassword === '') {
        throw new Error('缺少 storepassword')
      }
      return [
        'pack',
        'certAlias',
        '--certfile',
        absolute(input.certfile, 'certfile'),
        '--storepassword',
        input.storepassword,
        '--json',
        'true',
      ]
    },
  },
  reloadExtensions: { long: false, argv: () => ['reloadExtensions'] },
}

export function buildArgv(name, input = {}) {
  const spec = COMMANDS[name]
  if (!spec) throw new Error(`未知命令：${name}`)
  return spec.argv(input || {})
}

export function isLongCommand(name) {
  return Boolean(COMMANDS[name]?.long)
}
