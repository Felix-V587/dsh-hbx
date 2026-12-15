import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { listPickerDirectory } from '../../host/files.js'

let work
let root

before(() => {
  work = mkdtempSync(join(process.env.HBX_TEST_TMP || tmpdir(), 'files-'))
  process.env.HBX_DATA_ROOT = join(work, 'plugin')
  root = join(work, 'root')
  mkdirSync(join(root, 'zeta'), { recursive: true })
  mkdirSync(join(root, 'alpha'), { recursive: true })
  writeFileSync(join(root, 'beta.p12'), 'cert')
})

after(() => {
  delete process.env.HBX_DATA_ROOT
  rmSync(work, { recursive: true, force: true })
})

test('lists directories first and remembers the last opened directory', () => {
  const first = listPickerDirectory(root)
  assert.equal(first.ok, true)
  assert.equal(first.dir, root)
  assert.deepEqual(
    first.entries.map((entry) => `${entry.isDir ? 'd' : 'f'}:${entry.name}`),
    ['d:alpha', 'd:zeta', 'f:beta.p12'],
  )

  const remembered = listPickerDirectory('')
  assert.equal(remembered.dir, root)

  const missingFile = listPickerDirectory(join(root, 'missing.p12'))
  assert.equal(missingFile.dir, root)
  assert.match(missingFile.notice, /路径不存在/)

  const missingDirectory = listPickerDirectory(join(root, 'no-such-dir'))
  assert.equal(missingDirectory.dir, root)
  assert.match(missingDirectory.notice, /路径不存在/)
})

test('opening an existing file starts in its parent directory', () => {
  const result = listPickerDirectory(join(root, 'beta.p12'))
  assert.equal(result.dir, root)
  assert.equal(result.file, join(root, 'beta.p12'))
})

test('navigating into a child directory updates the remembered directory', () => {
  const childDir = join(root, 'alpha')
  const child = listPickerDirectory(childDir)
  assert.equal(child.dir, childDir)
  assert.equal(listPickerDirectory('').dir, childDir)
})

test('falls back to home when nothing has been remembered yet', () => {
  const previous = process.env.HBX_DATA_ROOT
  process.env.HBX_DATA_ROOT = join(work, 'fresh')
  try {
    const result = listPickerDirectory('')
    assert.equal(result.dir, homedir())
    assert.equal(result.home, homedir())
  } finally {
    process.env.HBX_DATA_ROOT = previous
  }
})
