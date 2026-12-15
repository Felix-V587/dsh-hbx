import assert from 'node:assert/strict'
import test, { after, beforeEach } from 'node:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  activateInstall,
  activeInstall,
  addInstall,
  findDetected,
  loadRegistry,
  readVersion,
  removeInstall,
} from '../../host/installs.js'
import { dataRoot } from '../../host/paths.js'

const TEST_BASE = process.env.HBX_TEST_TMP || tmpdir()
const TEST_ROOT = mkdtempSync(join(TEST_BASE, 'installs-'))
process.env.HBX_DATA_ROOT = join(TEST_ROOT, 'plugin')

after(() => {
  rmSync(TEST_ROOT, { recursive: true, force: true })
})

beforeEach(() => {
  rmSync(join(dataRoot(), 'installs.json'), { force: true })
})

function fixtureRoot(name) {
  const base = TEST_BASE
  const root = join(base, name, 'HBuilderX')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'cli'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(root, 'cli'), 0o755)
  writeFileSync(join(root, '..', '.inst'), '5.39.2026120809\n')
  return root
}

test('addInstall registers a real directory and activates it', () => {
  const root = fixtureRoot('a')
  const { record, created } = addInstall(root)
  assert.equal(created, true)
  assert.equal(record.root, root)
  assert.equal(loadRegistry().activeId, record.id)
  assert.equal(record.version, '5.39.2026120809')

  const again = addInstall(root)
  assert.equal(again.created, false)
  assert.equal(loadRegistry().installs.length, 1)
})

test('addInstall rejects a directory without cli', () => {
  const base = mkdtempSync(join(TEST_ROOT, 'empty-'))
  assert.throws(() => addInstall(base), /缺少 cli/)
})

test('addInstall rejects a relative path', () => {
  assert.throws(() => addInstall('relative/path'), /绝对路径/)
})

test('activate and remove keep the registry consistent', () => {
  const first = addInstall(fixtureRoot('b')).record
  const second = addInstall(fixtureRoot('c')).record
  assert.equal(activeInstall().id, second.id)
  activateInstall(first.id)
  assert.equal(activeInstall().id, first.id)
  removeInstall(first.id)
  assert.equal(activeInstall().id, second.id)
  assert.equal(loadRegistry().installs.length, 1)
})

test('removeInstall deletes only when asked and never deletes the active root', () => {
  const first = addInstall(fixtureRoot('delete-a')).record
  const second = addInstall(fixtureRoot('delete-b')).record
  assert.throws(() => removeInstall(second.id, { deleteFiles: true }), /不能删除当前在用安装/)
  removeInstall(first.id, { deleteFiles: true })
  assert.equal(existsSync(first.root), false)
  assert.equal(loadRegistry().installs.length, 1)
  assert.equal(loadRegistry().activeId, second.id)
})

test('readVersion prefers the data directory', () => {
  const root = fixtureRoot('d')
  const dataDir = mkdtempSync(join(TEST_ROOT, 'data-'))
  writeFileSync(join(dataDir, '.inst'), '5.38.2026112503-alpha\n')
  assert.equal(readVersion(root, dataDir), '5.38.2026112503-alpha')
})

test('findDetected skips already registered roots', () => {
  const root = fixtureRoot('e')
  const registry = { installs: [{ id: 'x', root, version: '1', activeId: '' }] }
  assert.equal(findDetected([root], registry), null)
  assert.equal(findDetected([root], { installs: [] }).root, root)
})
