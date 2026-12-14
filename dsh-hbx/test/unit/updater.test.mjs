import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { applyUpdate, checkUpdate, installFromTarball, listBackups } from '../../host/updater.js'

function fakeCli(version) {
  return `#!/bin/sh
if [ "$1" = "version" ]; then echo "${version}"; exit 0; fi
exit 0
`
}

function makeInstall(base, name, version, marker) {
  const root = join(base, name, 'HBuilderX')
  mkdirSync(join(root, 'plugins', 'compile-typescript'), { recursive: true })
  writeFileSync(join(root, 'cli'), fakeCli(version))
  chmodSync(join(root, 'cli'), 0o755)
  writeFileSync(join(root, 'HBuilderX'), 'binary')
  writeFileSync(join(root, 'marker.txt'), marker)
  writeFileSync(join(root, 'plugins', 'compile-typescript', 'index.js'), 'module.exports = {}')
  return root
}

function makeTarball(work, version) {
  const staged = join(work, 'payload', 'HBuilderX')
  mkdirSync(join(staged, 'plugins'), { recursive: true })
  writeFileSync(join(staged, 'cli'), fakeCli(version))
  chmodSync(join(staged, 'cli'), 0o755)
  writeFileSync(join(staged, 'HBuilderX'), 'binary')
  writeFileSync(join(staged, 'marker.txt'), 'new')
  const tar = join(work, `pkg-${version}.tar.gz`)
  const result = spawnSync('tar', ['-czf', tar, '-C', join(work, 'payload'), 'HBuilderX'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return tar
}

function fakeCtx() {
  return {
    subprocess: {
      async resolveExecutable(command) {
        return command === 'tar' ? '/usr/bin/tar' : command
      },
      spawn(spec) {
        const result = spawnSync(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, encoding: 'utf8' })
        const stdout = result.stdout || ''
        const stderr = result.stderr || ''
        return {
          collected: {
            stdout: { readFrom: () => ({ text: stdout }) },
            stderr: { readFrom: () => ({ text: stderr }) },
          },
          done: Promise.resolve({ exitCode: result.status, signal: null }),
          terminate() {},
          waitForExit: async () => true,
        }
      },
    },
  }
}

test('checkUpdate compares the documented release with the installed one', async () => {
  const doc = '<a href="https://x/HBuilderX.5.40.2026123100.linux_x64.full.tar.gz">r</a>'
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => doc, headers: { get: () => null } })
  const info = await checkUpdate({ version: '5.39.2026120809' }, { fetchImpl })
  assert.equal(info.latest, '5.40.2026123100')
  assert.equal(info.upToDate, false)
  assert.match(info.url, /HBuilderX\.5\.40\.2026123100\.linux_x64\.full\.tar\.gz$/)
})

test('applyUpdate replaces the tree, restores plugins and prunes nothing it should keep', async () => {
  const work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'upd-'))
  const root = makeInstall(work, 'managed', '5.39.0', 'old')
  const tar = makeTarball(work, '5.40.0')
  const dataDir = join(work, 'data')
  mkdirSync(dataDir, { recursive: true })

  const result = await applyUpdate(fakeCtx(), {
    install: { id: 'i', root, version: '5.39.0' },
    dataDir,
    file: tar,
    version: '5.40.0',
  })

  assert.equal(result.ok, true)
  assert.equal(result.version, '5.40.0')
  assert.equal(readFileSync(join(root, 'marker.txt'), 'utf8'), 'new')
  assert.equal(existsSync(join(root, 'plugins', 'compile-typescript', 'index.js')), true)
  assert.deepEqual(result.restoredPlugins, ['compile-typescript'])
  assert.equal(existsSync(tar), false)
  assert.equal(listBackups(root).length, 1)
})

test('applyUpdate rolls back when the new version does not start', async () => {
  const work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'roll-'))
  const root = makeInstall(work, 'managed', '5.39.0', 'old')
  const tar = makeTarball(work, '5.39.0')
  const dataDir = join(work, 'data')
  mkdirSync(dataDir, { recursive: true })

  const result = await applyUpdate(fakeCtx(), {
    install: { id: 'i', root, version: '5.39.0' },
    dataDir,
    file: tar,
    version: '5.40.0',
  })

  assert.equal(result.ok, false)
  assert.equal(result.rolledBack, true)
  assert.equal(readFileSync(join(root, 'marker.txt'), 'utf8'), 'old')
  assert.equal(listBackups(root).length, 0)
})

test('installFromTarball installs into a fresh directory', async () => {
  const work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'fresh-'))
  const tar = makeTarball(work, '5.40.0')
  const target = join(work, 'opt', 'HBuilderX')
  const result = await installFromTarball(fakeCtx(), { targetRoot: target, file: tar, version: '5.40.0' })
  assert.equal(result.root, target)
  assert.equal(existsSync(join(target, 'cli')), true)
  assert.equal(readFileSync(join(target, 'marker.txt'), 'utf8'), 'new')
})

test('installFromTarball refuses a non-empty target', async () => {
  const work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'busy-'))
  const target = join(work, 'opt', 'HBuilderX')
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'keep.txt'), 'x')
  const tar = makeTarball(work, '5.40.0')
  await assert.rejects(
    () => installFromTarball(fakeCtx(), { targetRoot: target, file: tar, version: '5.40.0' }),
    /已存在且非空/,
  )
})
