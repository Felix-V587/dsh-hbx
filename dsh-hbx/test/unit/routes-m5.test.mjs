import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { apply } from '../../index.js'
import { addInstall } from '../../host/installs.js'
import { dataRoot } from '../../host/paths.js'

const FAKE_CLI = `#!/bin/sh
case "$1" in
  publish)
    echo "发行完成"
    exit 0 ;;
  pack)
    case "$2" in
      status) echo "正在编译资源"; exit 0 ;;
      artifact) echo '{"state":"ready","url":"https://example.com/a.apk","ticket":"t1"}'; exit 0 ;;
      cancel) echo "已取消"; exit 0 ;;
      certAlias) echo '["alias1","alias2"]'; exit 0 ;;
    esac
    for arg in "$@"; do
      if [ "$arg" = "--precheck" ]; then echo '{"ok":true}'; exit 0; fi
    done
    if [ -n "$FAKE_PACK_ARGV_LOG" ]; then printf '%s\n' "$@" > "$FAKE_PACK_ARGV_LOG"; fi
    if [ -n "$FAKE_PACK_CONFIG_LOG" ] && [ "$2" = "--config" ]; then cp "$3" "$FAKE_PACK_CONFIG_LOG"; fi
    echo "提交成功"
    exit 0 ;;
  reloadExtensions)
    echo "reload ok"
    exit 0 ;;
  version)
    echo "5.39.2026120809"
    exit 0 ;;
esac
exit 0
`

let work
let routes
let root

before(() => {
  work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'm5-'))
  process.env.HBX_DATA_ROOT = join(work, 'plugin')
  root = join(work, 'HBuilderX')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'cli'), FAKE_CLI)
  chmodSync(join(root, 'cli'), 0o755)
  const dataDir = join(work, 'data')
  mkdirSync(dataDir, { recursive: true })
  addInstall(root, { dataDir, activate: true })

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
        const result = spawnSync(spec.argv[0], spec.argv.slice(1), {
          cwd: spec.cwd,
          env: { ...process.env, ...(spec.env || {}) },
          encoding: 'utf8',
        })
        const stdout = result.stdout || ''
        const stderr = result.stderr || ''
        return {
          stdout: Readable.from([stdout]),
          stderr: Readable.from([stderr]),
          collected: {
            stdout: { readFrom: () => ({ text: stdout }) },
            stderr: { readFrom: () => ({ text: stderr }) },
          },
          done: Promise.resolve({ exitCode: result.status, signal: null }),
          terminate() {},
        }
      },
    },
  }
  apply(ctx)
})

after(() => {
  rmSync(work, { recursive: true, force: true })
})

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
  return { status: res.statusCode, headers: res.headers, body: res.body, json }
}

async function waitTask(id) {
  for (let i = 0; i < 200; i += 1) {
    const result = await call('GET', '/api/hbx-desktop/tasks')
    const task = result.json.tasks.find((entry) => entry.id === id)
    if (task && task.status !== 'running') return task
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`任务 ${id} 未结束`)
}

test('publish web runs as a background task', async () => {
  const result = await call('POST', '/api/hbx-desktop/publish/web', { project: work })
  assert.equal(result.status, 200)
  const task = await waitTask(result.json.result.task.id)
  assert.equal(task.status, 'succeeded')
  assert.equal(task.kind, 'publish')
})

test('pack start accepts an inline config and deletes it afterwards', async () => {
  const argvLog = join(work, 'pack-argv.log')
  const configLog = join(work, 'pack-config.json')
  process.env.FAKE_PACK_ARGV_LOG = argvLog
  process.env.FAKE_PACK_CONFIG_LOG = configLog
  const result = await call('POST', '/api/hbx-desktop/pack/start', {
    project: work,
    platform: 'android',
    safemode: true,
    config: { android: { packagename: 'com.example.app' } },
  })
  assert.equal(result.status, 200)
  assert.equal(result.json.result.inlineConfig, true)
  const task = await waitTask(result.json.result.task.id)
  assert.equal(task.status, 'succeeded')
  delete process.env.FAKE_PACK_ARGV_LOG
  delete process.env.FAKE_PACK_CONFIG_LOG
  const argvLines = readFileSync(argvLog, 'utf8').trim().split('\n')
  assert.equal(argvLines.length, 3)
  assert.deepEqual(argvLines.slice(0, 2), ['pack', '--config'])
  assert.match(argvLines[2], /pack-\d+\.json$/)
  const written = JSON.parse(readFileSync(configLog, 'utf8'))
  assert.equal(written.project, work)
  assert.equal(written.platform, 'android')
  assert.equal(written.safemode, true)
  assert.equal(written.android.packagename, 'com.example.app')
  const tmp = join(dataRoot(), 'tmp')
  const leftovers = existsSync(tmp) ? readdirSync(tmp).filter((name) => name.startsWith('pack-')) : []
  assert.deepEqual(leftovers, [])
})

test('pack start accepts android and ios together', async () => {
  const result = await call('POST', '/api/hbx-desktop/pack/start', {
    project: work,
    platform: 'android,ios',
    config: {
      android: { packagename: 'com.example.app', androidpacktype: 1 },
      ios: { bundle: 'com.example.app', supporteddevice: 'iPhone,iPad' },
    },
  })
  assert.equal(result.status, 200)
  const task = await waitTask(result.json.result.task.id)
  assert.equal(task.status, 'succeeded')
  assert.equal(task.meta.platform, 'android,ios')
})

test('pack status normalizes the stage', async () => {
  const result = await call('GET', `/api/hbx-desktop/pack/status?project=${encodeURIComponent(work)}`)
  assert.equal(result.status, 200)
  assert.equal(result.json.status.stage, 'compiling')
  assert.equal(result.json.status.failed, false)
  assert.deepEqual(result.json.lines, ['正在编译资源'])
  assert.equal(typeof result.json.at, 'number')
})

test('pack artifact returns the parsed JSON', async () => {
  const result = await call('POST', '/api/hbx-desktop/pack/artifact', { project: work, ticket: 't1' })
  assert.equal(result.status, 200)
  assert.equal(result.json.artifact.state, 'ready')
  assert.equal(result.json.artifact.url, 'https://example.com/a.apk')
})

test('pack cert aliases come back as an array', async () => {
  const result = await call('POST', '/api/hbx-desktop/pack/cert-alias', {
    certfile: join(work, 'cert.p12'),
    storepassword: 'secret',
  })
  assert.equal(result.status, 200)
  assert.deepEqual(result.json.aliases, ['alias1', 'alias2'])
  assert.equal(JSON.stringify(result.json).includes('secret'), false)
})

test('fs list remembers the last directory and sorts directories first', async () => {
  const pick = join(work, 'pick')
  mkdirSync(join(pick, 'folder'), { recursive: true })
  writeFileSync(join(pick, 'a.p12'), 'cert')

  const listing = await call('GET', `/api/hbx-desktop/fs/list?path=${encodeURIComponent(pick)}`)
  assert.equal(listing.status, 200)
  assert.equal(listing.json.ok, true)
  assert.equal(listing.json.dir, pick)
  assert.deepEqual(
    listing.json.entries.map((entry) => `${entry.isDir ? 'd' : 'f'}:${entry.name}`),
    ['d:folder', 'f:a.p12'],
  )

  const remembered = await call('GET', '/api/hbx-desktop/fs/list')
  assert.equal(remembered.status, 200)
  assert.equal(remembered.json.dir, pick)
})

test('market lists and uninstalls installed plugins', async () => {
  const dir = join(root, 'plugins', 'demo')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', version: '1.2.0' }))

  const listing = await call('GET', '/api/hbx-desktop/market/plugins')
  assert.equal(listing.status, 200)
  assert.deepEqual(
    listing.json.plugins.map((item) => `${item.id}@${item.version}`),
    ['demo@1.2.0'],
  )

  const removed = await call('POST', '/api/hbx-desktop/market/uninstall', { id: 'demo' })
  assert.equal(removed.status, 200)
  assert.equal(existsSync(join(root, 'plugins', 'demo')), false)
  assert.equal(readdirSync(join(root, 'plugins')).some((name) => name.startsWith('.removed-demo-')), true)
})

test('market rejects traversal ids', async () => {
  const result = await call('POST', '/api/hbx-desktop/market/install', { id: '../evil' })
  assert.equal(result.status, 400)
})

test('market install only accepts https zip URLs', async () => {
  const pkgDir = join(work, 'pkg')
  mkdirSync(pkgDir, { recursive: true })
  writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ name: 'zipdemo', version: '2.1.0' }))
  const zipFile = join(work, 'zipdemo.zip')
  const zipped = spawnSync('zip', ['-q', '-r', zipFile, '.'], { cwd: pkgDir, encoding: 'utf8' })
  assert.equal(zipped.status, 0, zipped.stderr)

  const server = createServer((req, res) => {
    const data = readFileSync(zipFile)
    res.writeHead(200, { 'content-type': 'application/zip', 'content-length': String(data.length) })
    res.end(data)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const result = await call('POST', '/api/hbx-desktop/market/install', {
      id: 'zipdemo',
      url: `http://127.0.0.1:${port}/zipdemo.2.1.0.zip`,
    })
    // Plain http is refused before any download starts.
    assert.equal(result.status, 400)
    assert.match(result.json.error, /https/)
  } finally {
    server.close()
  }
})
