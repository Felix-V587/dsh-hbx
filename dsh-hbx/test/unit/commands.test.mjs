import assert from 'node:assert/strict'
import test from 'node:test'
import { buildArgv, isLongCommand } from '../../host/commands.js'

test('project open requires an absolute path', () => {
  assert.deepEqual(buildArgv('project open', { path: '/tmp/p' }), ['project', 'open', '--path', '/tmp/p'])
  assert.throws(() => buildArgv('project open', { path: 'relative' }), /绝对路径/)
  assert.throws(() => buildArgv('project open', {}), /缺少 path/)
})

test('launch web defaults to Chrome and omits unset flags', () => {
  const argv = buildArgv('launch web', { project: '/tmp/p' })
  assert.deepEqual(argv, ['launch', 'web', '--project', '/tmp/p', '--browser', 'Chrome'])
})

test('pack with a config file passes only --config', () => {
  const argv = buildArgv('pack', {
    project: '/tmp/p',
    platform: 'android,ios',
    config: '/tmp/pack.json',
    safemode: true,
    iscustom: false,
    sourceMap: true,
    dsyms: true,
  })
  assert.deepEqual(argv, ['pack', '--config', '/tmp/pack.json'])
})

test('pack without a config passes platform and generation flags', () => {
  const argv = buildArgv('pack', {
    project: '/tmp/p',
    platform: 'android,ios',
    safemode: true,
    iscustom: false,
    sourceMap: true,
    dsyms: true,
  })
  assert.deepEqual(argv, [
    'pack',
    '--project',
    '/tmp/p',
    '--platform',
    'android,ios',
    '--safemode',
    'true',
    '--iscustom',
    'false',
    '--sourceMap',
    'true',
    '--dsyms',
    'true',
  ])
})

test('boolean flags are always explicit', () => {
  const argv = buildArgv('launch app-android', { project: '/tmp/p', nativeLog: true, compile: false })
  assert.ok(argv.includes('--native-log'))
  assert.equal(argv[argv.indexOf('--native-log') + 1], 'true')
  assert.equal(argv[argv.indexOf('--compile') + 1], 'false')
})

test('launch app-android passes the selected base and custom base options', () => {
  const standard = buildArgv('launch app-android', { project: '/tmp/p', playground: 'standard' })
  assert.deepEqual(standard, ['launch', 'app-android', '--project', '/tmp/p', '--playground', 'standard'])

  const custom = buildArgv('launch app-android', {
    project: '/tmp/p',
    deviceId: 'abc123',
    playground: 'custom',
    customType: 'device',
    packageName: 'com.example.app',
    localRepoPath: '/tmp/repo',
  })
  assert.deepEqual(custom, [
    'launch',
    'app-android',
    '--project',
    '/tmp/p',
    '--deviceId',
    'abc123',
    '--playground',
    'custom',
    '--customType',
    'device',
    '--packageName',
    'com.example.app',
    '--localRepoPath',
    '/tmp/repo',
  ])
})

test('launch app-ios supports standard and custom bases', () => {
  const standard = buildArgv('launch app-ios', { project: '/tmp/p', playground: 'standard' })
  assert.deepEqual(standard, ['launch', 'app-ios', '--project', '/tmp/p', '--playground', 'standard'])

  const custom = buildArgv('launch app-ios', {
    project: '/tmp/p',
    deviceId: 'ios-1',
    playground: 'custom',
    customType: 'device',
    ipaPath: '/tmp/app.ipa',
  })
  assert.deepEqual(custom, [
    'launch',
    'app-ios',
    '--project',
    '/tmp/p',
    '--deviceId',
    'ios-1',
    '--playground',
    'custom',
    '--customType',
    'device',
    '--ipaPath',
    '/tmp/app.ipa',
  ])
})

test('custom base options are validated', () => {
  assert.throws(
    () => buildArgv('launch app-android', { project: '/tmp/p', playground: 'custom', customType: 'device' }),
    /缺少 packageName/,
  )
  assert.throws(
    () => buildArgv('launch app-ios', { project: '/tmp/p', playground: 'custom', customType: 'device' }),
    /缺少 ipaPath/,
  )
  assert.throws(() => buildArgv('launch app-ios', { project: '/tmp/p', playground: 'nope' }), /playground/)
  assert.throws(() => buildArgv('launch app-android', { project: '/tmp/p', customType: 'local' }), /customType/)
})

test('device and platform validation', () => {
  assert.deepEqual(buildArgv('devices list', { platform: 'ios-iPhone' }), ['devices', 'list', '--platform', 'ios-iPhone'])
  assert.throws(() => buildArgv('devices list', { platform: 'windows' }), /不支持的平台/)
})

test('launch status always asks for JSON', () => {
  assert.deepEqual(buildArgv('launch status', { project: '/tmp/p' }), [
    'launch',
    'status',
    '--project',
    '/tmp/p',
    '--json',
    'true',
  ])
})

test('long commands are marked', () => {
  assert.equal(isLongCommand('launch web'), true)
  assert.equal(isLongCommand('project list'), false)
  assert.throws(() => buildArgv('rm -rf', {}), /未知命令/)
})

test('restart app requires a device id', () => {
  assert.throws(() => buildArgv('restart app', { project: '/tmp/p' }), /deviceId/)
  const argv = buildArgv('restart app', { project: '/tmp/p', deviceId: 'abc', debug: true })
  assert.deepEqual(argv, ['restart', 'app', '--project', '/tmp/p', '--deviceId', 'abc', '--debug', 'true'])
})

test('screencap forces an absolute save path and a known platform', () => {
  const argv = buildArgv('screencap', {
    platform: 'nope',
    project: '/tmp/p',
    saveFile: '/tmp/shot.png',
    deviceId: 'abc',
    fullPage: false,
  })
  assert.deepEqual(argv, [
    'screencap',
    'app-android',
    '--project',
    '/tmp/p',
    '--saveFile',
    '/tmp/shot.png',
    '--deviceId',
    'abc',
    '--fullPage',
    'false',
  ])
  assert.throws(() => buildArgv('screencap', { project: '/tmp/p' }), /saveFile/)
})
