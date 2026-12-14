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

test('boolean flags are always explicit', () => {
  const argv = buildArgv('launch app-android', { project: '/tmp/p', nativeLog: true, compile: false })
  assert.ok(argv.includes('--native-log'))
  assert.equal(argv[argv.indexOf('--native-log') + 1], 'true')
  assert.equal(argv[argv.indexOf('--compile') + 1], 'false')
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
