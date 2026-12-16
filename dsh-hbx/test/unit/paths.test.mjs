import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { cliEnv } from '../../host/paths.js'

let inherited

beforeEach(() => {
  inherited = process.env.LD_LIBRARY_PATH
  delete process.env.LD_LIBRARY_PATH
})

afterEach(() => {
  if (inherited === undefined) delete process.env.LD_LIBRARY_PATH
  else process.env.LD_LIBRARY_PATH = inherited
})

test('cliEnv puts the install root on the library path for bundled OpenSSL 1.1', () => {
  const env = cliEnv({ root: '/opt/hbx' }, '/data')
  assert.equal(env.HBUILDERX_CLI_APP_DIR, '/opt/hbx')
  assert.equal(env.HBUILDERX_CLI_APPDATA_DIR, '/data')
  assert.equal(env.LD_LIBRARY_PATH, '/opt/hbx')
})

test('cliEnv keeps inherited paths and de-duplicates the install root', () => {
  process.env.LD_LIBRARY_PATH = '/usr/local/lib:/opt/hbx'
  const env = cliEnv({ root: '/opt/hbx' })
  assert.equal(env.LD_LIBRARY_PATH, '/opt/hbx:/usr/local/lib')
})

test('cliEnv preserves an inherited library path without a known install root', () => {
  process.env.LD_LIBRARY_PATH = '/custom/libs'
  const env = cliEnv(null)
  assert.equal(env.LD_LIBRARY_PATH, '/custom/libs')
  assert.equal(env.HBUILDERX_CLI_APP_DIR, undefined)
})
