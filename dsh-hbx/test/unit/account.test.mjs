import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { accountArgv, detectAccount } from '../../host/account.js'

function tempDir(t) {
  const dir = mkdtempSync(join(process.env.HBX_TEST_TMP || tmpdir(), 'account-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('accountArgv trims the username and preserves the password', () => {
  assert.deepEqual(
    accountArgv('login', { username: ' user@example.com ', password: ' p a ss ', global: true }),
    [
      'user',
      'login',
      '--username',
      'user@example.com',
      '--password',
      ' p a ss ',
      '--global',
      'true',
    ],
  )
})

test('accountArgv builds logout and non-global login arguments', () => {
  assert.deepEqual(accountArgv('logout'), ['user', 'logout'])
  assert.deepEqual(
    accountArgv('login', { username: 'u', password: 'p' }),
    ['user', 'login', '--username', 'u', '--password', 'p'],
  )
  assert.deepEqual(
    accountArgv('login', { username: 'u', password: 'p', global: false }),
    ['user', 'login', '--username', 'u', '--password', 'p'],
  )
})

test('accountArgv rejects invalid login input and actions', () => {
  assert.throws(() => accountArgv('login', { username: ' ', password: 'p' }), /请输入 DCloud 账号/)
  assert.throws(() => accountArgv('login', { username: 'u', password: '' }), /请输入密码/)
  assert.throws(() => accountArgv('remove'), /未知账号操作/)
})

test('detectAccount reads only the account key from .user.json', (t) => {
  const dir = tempDir(t)
  assert.deepEqual(detectAccount(dir), { loggedIn: false, account: '' })
  writeFileSync(
    join(dir, '.user.json'),
    JSON.stringify({ 'demo@example.com': { token: 'secret' } }),
  )
  assert.deepEqual(detectAccount(dir), { loggedIn: true, account: 'demo@example.com' })
})

test('detectAccount treats malformed and empty account files as logged out', (t) => {
  const dir = tempDir(t)
  writeFileSync(join(dir, '.user.json'), 'not json')
  assert.deepEqual(detectAccount(dir), { loggedIn: false, account: '' })
  writeFileSync(join(dir, '.user.json'), '{}')
  assert.deepEqual(detectAccount(dir), { loggedIn: false, account: '' })
})
