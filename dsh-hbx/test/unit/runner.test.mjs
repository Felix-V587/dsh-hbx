import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { TaskManager } from '../../host/tasks.js'
import { executeTask } from '../../host/runner.js'

function fakeCtx() {
  return {
    subprocess: {
      spawn(spec) {
        const result = spawnSync(spec.argv[0], spec.argv.slice(1), { encoding: 'utf8' })
        return {
          stdout: Readable.from([result.stdout || '']),
          stderr: Readable.from([result.stderr || '']),
          collected: {},
          done: Promise.resolve({ exitCode: result.status, signal: null }),
          terminate() {},
          waitForExit: async () => true,
        }
      },
    },
  }
}

function makeCli(work, body) {
  const file = join(work, 'cli')
  writeFileSync(file, `#!/bin/sh\n${body}\n`)
  chmodSync(file, 0o755)
  return file
}

test('executeTask records a successful receipt', async () => {
  const work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'run-'))
  const dir = join(work, 'data')
  mkdirSync(dir, { recursive: true })
  const cliPath = makeCli(work, 'echo "项目导入成功"')
  const manager = new TaskManager()
  const task = manager.create('command', { name: 'project open' })
  const snapshot = await executeTask(fakeCtx(), {
    task,
    install: { root: work, cliPath },
    dataDir: dir,
    argv: ['project', 'open'],
  })
  assert.equal(snapshot.status, 'succeeded')
  assert.equal(snapshot.receipt.ok, true)
  assert.equal(snapshot.lineCount, 1)
})

test('executeTask classifies a failure message even with exit code 0', async () => {
  const work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'fail-'))
  const dir = join(work, 'data')
  mkdirSync(dir, { recursive: true })
  const cliPath = makeCli(work, 'echo "查询打包状态失败"')
  const manager = new TaskManager()
  const task = manager.create('command', { name: 'pack status' })
  const snapshot = await executeTask(fakeCtx(), {
    task,
    install: { root: work, cliPath },
    dataDir: dir,
    argv: ['pack', 'status'],
  })
  assert.equal(snapshot.status, 'failed')
  assert.equal(snapshot.receipt.ok, false)
  assert.match(snapshot.error, /失败/)
})
