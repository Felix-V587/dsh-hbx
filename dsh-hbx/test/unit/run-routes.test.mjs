import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { PassThrough, Readable } from 'node:stream'
import { join } from 'node:path'
import { apply } from '../../index.js'
import { addInstall } from '../../host/installs.js'
import { dataRoot } from '../../host/paths.js'

let work
let routes
let project
let spawned = []

before(() => {
  work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'run-routes-'))
  process.env.HBX_DATA_ROOT = join(work, 'plugin')
  const root = join(work, 'HBuilderX')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'cli'), '#!/bin/sh\nexit 0\n')
  chmodSync(join(root, 'cli'), 0o755)
  writeFileSync(join(root, 'HBuilderX'), 'binary')
  mkdirSync(join(root, 'plugins', 'launcher', 'base'), { recursive: true })
  writeFileSync(join(root, 'plugins', 'launcher', 'base', 'android_base.apk'), 'base')
  writeFileSync(join(root, 'plugins', 'launcher', 'base', 'iPhone_base_signed.ipa'), 'signed')
  writeFileSync(join(root, 'plugins', 'launcher', 'base', 'version.txt'), 'android_version=4.5.0\n')
  const dataDir = join(work, 'data')
  mkdirSync(dataDir, { recursive: true })
  addInstall(root, { dataDir, activate: true })

  project = join(work, 'demo')
  mkdirSync(project, { recursive: true })
  writeFileSync(join(project, 'manifest.json'), JSON.stringify({ name: 'demo', 'app-plus': {} }))
  writeFileSync(join(project, 'pages.json'), JSON.stringify({ pages: [{ path: 'pages/index/index' }] }))
  mkdirSync(join(project, 'unpackage', 'debug'), { recursive: true })
  writeFileSync(join(project, 'unpackage', 'debug', 'iOS_debug.ipa'), 'ipa')

  routes = []
  const ctx = {
    effect(run) {
      run()
      return () => {}
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
    },
    subprocess: {
      async resolveExecutable(command) {
        return command
      },
      spawn(spec) {
        spawned.push(spec.argv)
        if (spec.argv[1] !== 'launch') {
          return immediate('')
        }
        const stdout = new PassThrough()
        const stderr = new PassThrough()
        let resolveDone
        const done = new Promise((resolve) => {
          resolveDone = resolve
        })
        return {
          stdout,
          stderr,
          collected: {
            stdout: { readFrom: () => ({ text: '' }) },
            stderr: { readFrom: () => ({ text: '' }) },
          },
          done,
          terminate() {
            stdout.end()
            stderr.end()
            resolveDone({ exitCode: 0, signal: null })
          },
          waitForExit: async () => true,
        }
      },
    },
  }
  apply(ctx)
})

after(() => {
  rmSync(work, { recursive: true, force: true })
  rmSync(join(dataRoot(), 'installs.json'), { force: true })
})

function immediate(text) {
  return {
    stdout: Readable.from([text]),
    stderr: Readable.from([]),
    collected: {
      stdout: { readFrom: () => ({ text }) },
      stderr: { readFrom: () => ({ text: '' }) },
    },
    done: Promise.resolve({ exitCode: 0, signal: null }),
    terminate() {},
    waitForExit: async () => true,
  }
}

function makeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value
    },
    writeHead(status, headers) {
      this.statusCode = status
      Object.assign(this.headers, headers)
    },
    end(data) {
      this.body = data
    },
  }
}

async function call(method, path, body) {
  const route = routes.find((entry) => entry.path === path.split('?')[0])
  assert.ok(route, `route ${path}`)
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = path
  req.headers = {}
  const res = makeRes()
  await route.handler(req, res)
  let json = null
  if (typeof res.body === 'string') {
    try {
      json = JSON.parse(res.body)
    } catch {
      json = null
    }
  }
  return { status: res.statusCode, json }
}

async function waitForIds(expected) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const state = await call('GET', '/api/hbx-desktop/state')
    if (JSON.stringify([...state.json.runTaskIds].sort()) === JSON.stringify([...expected].sort())) return state.json
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`runTaskIds did not become ${JSON.stringify(expected)}`)
}

test('bases route scans standard plugin bases and project custom bases', async () => {
  const result = await call('GET', `/api/hbx-desktop/bases?project=${encodeURIComponent(project)}`)
  assert.equal(result.status, 200)
  assert.ok(result.json.standard.some((base) => base.platform === 'android' && base.ready))
  assert.ok(result.json.standard.some((base) => base.platform === 'ios' && base.signed))
  assert.ok(result.json.custom.files.some((file) => file.fileName === 'iOS_debug.ipa' && file.default))
})

test('android and iOS run tasks coexist and stop independently', async () => {
  const android = await call('POST', '/api/hbx-desktop/run/start', {
    project,
    platform: 'app-android',
    options: { playground: 'standard' },
  })
  assert.equal(android.status, 200)
  assert.equal(android.json.result.task.meta.platform, 'app-android')
  assert.equal(android.json.result.task.meta.playground, 'standard')
  const androidArgv = spawned.find((argv) => argv[1] === 'launch' && argv[2] === 'app-android')
  assert.ok(androidArgv)
  assert.equal(androidArgv[androidArgv.indexOf('--playground') + 1], 'standard')
  const androidId = android.json.result.task.id

  const ios = await call('POST', '/api/hbx-desktop/run/start', {
    project,
    platform: 'app-ios',
    options: { playground: 'custom', iosTarget: 'device' },
  })
  assert.equal(ios.status, 200)
  assert.equal(ios.json.result.task.meta.platform, 'app-ios')
  assert.equal(ios.json.result.task.meta.baseType, 'custom')
  const iosArgv = spawned.find((argv) => argv[1] === 'launch' && argv[2] === 'app-ios')
  assert.ok(iosArgv)
  assert.equal(iosArgv[iosArgv.indexOf('--playground') + 1], 'custom')
  assert.equal(iosArgv[iosArgv.indexOf('--customType') + 1], 'local')
  assert.equal(iosArgv[iosArgv.indexOf('--iosTarget') + 1], 'device')
  const iosId = ios.json.result.task.id

  const state = await call('GET', '/api/hbx-desktop/state')
  assert.deepEqual(state.json.runTaskIds.sort(), [androidId, iosId].sort())

  const duplicate = await call('POST', '/api/hbx-desktop/run/start', {
    project,
    platform: 'app-android',
    options: { playground: 'standard' },
  })
  assert.equal(duplicate.status, 400)
  assert.match(duplicate.json.error, /Android 运行任务/)

  const stopped = await call('POST', '/api/hbx-desktop/run/stop', { taskId: androidId })
  assert.equal(stopped.status, 200)
  assert.deepEqual(stopped.json.result.cancelledIds, [androidId])
  const remaining = await waitForIds([iosId])
  assert.deepEqual(remaining.runTaskIds, [iosId])

  const stoppedAll = await call('POST', '/api/hbx-desktop/run/stop', {})
  assert.equal(stoppedAll.status, 200, JSON.stringify(stoppedAll.json))
  assert.deepEqual(stoppedAll.json.result.cancelledIds, [iosId])
  await waitForIds([])
})
