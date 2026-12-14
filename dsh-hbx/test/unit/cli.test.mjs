import assert from 'node:assert/strict'
import test from 'node:test'
import {
  classify,
  emptyHint,
  normalizeOutput,
  parseVersion,
  stripAnsi,
  stripTimestamp,
} from '../../host/cli.js'

test('stripAnsi removes colour codes and carriage returns', () => {
  assert.equal(stripAnsi('\u001b[1;32m5.39.2026120809\u001b[0m\r'), '5.39.2026120809')
})

test('normalizeOutput tolerates a missing final newline', () => {
  assert.deepEqual(normalizeOutput('a\nb'), ['a', 'b'])
  assert.deepEqual(normalizeOutput('a\nb\n'), ['a', 'b'])
  assert.deepEqual(normalizeOutput(''), [])
  assert.deepEqual(normalizeOutput('a\r\n\r\nb\r\n'), ['a', '', 'b'])
})

test('stripTimestamp drops the hh:mm:ss.mmm prefix', () => {
  assert.equal(stripTimestamp('15:49:07.346 {"success":true}'), '{"success":true}')
  assert.equal(stripTimestamp('no timestamp'), 'no timestamp')
})

test('classify treats failures as failures even with exit code 0', () => {
  const failed = classify(['pack', 'status'], { exitCode: 0, stdout: '15:48:47.324 查询打包状态失败' })
  assert.equal(failed.ok, false)
  assert.equal(failed.kind, 'failed')
  assert.match(failed.reason, /查询打包状态失败/)
})

test('classify explains empty output per command', () => {
  const user = classify(['user', 'info'], { exitCode: 0, stdout: '' })
  assert.equal(user.ok, false)
  assert.equal(user.kind, 'empty')
  assert.match(user.hint, /未登录/)

  const devices = classify(['devices', 'list'], { exitCode: 0, stdout: '\n' })
  assert.match(devices.hint, /没有可用设备/)
})

test('classify accepts a normal result', () => {
  const ok = classify(['project', 'open'], { exitCode: 0, stdout: '项目导入成功\n' })
  assert.equal(ok.ok, true)
  assert.equal(ok.kind, 'succeeded')
})

test('classify marks timeouts', () => {
  const timeout = classify(['pack'], { exitCode: null, stdout: '', error: 'timeout' })
  assert.equal(timeout.ok, false)
  assert.equal(timeout.kind, 'error')
  assert.equal(timeout.reason, 'timeout')
})

test('emptyHint falls back for unknown commands', () => {
  assert.match(emptyHint(['unknown', 'cmd']), /无输出/)
})

test('parseVersion extracts release and alpha versions', () => {
  assert.equal(parseVersion('\u001b[1;32m5.39.2026120809\u001b[0m'), '5.39.2026120809')
  assert.equal(parseVersion('HBuilderX 5.38.2026112503-alpha ready'), '5.38.2026112503-alpha')
  assert.equal(parseVersion('not detected'), '')
})
