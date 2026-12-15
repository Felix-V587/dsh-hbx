import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { apply } from '../../index.js'
import { addInstall } from '../../host/installs.js'
import { dataRoot } from '../../host/paths.js'

const FAKE_CLI = `#!/bin/sh
case "$1" in
  devices)
    printf 'abc123\\tPixel 7\\ndef456\\tXiaomi 13\\n'
    exit 0 ;;
  project)
    echo "1 - demo(UniApp_VUE)"
    exit 0 ;;
  restart)
    echo "restart ok"
    exit 0 ;;
  logcat)
    echo "D/line one"
    echo "D/line two"
    exit 0 ;;
  screencap)
    prev=""
    out=""
    for arg in "$@"; do
      if [ "$prev" = "--saveFile" ]; then out="$arg"; fi
      prev="$arg"
    done
    printf '\\211PNG\\r\\n\\032\\n' > "$out"
    echo "saved"
    exit 0 ;;
  version)
    echo "5.39.2026120809"
    exit 0 ;;
  user)
    case "$2" in
      login)
        prev=""
        user=""
        pass=""
        for arg in "$@"; do
          case "$prev" in
            --username) user="$arg" ;;
            --password) pass="$arg" ;;
          esac
          prev="$arg"
        done
        if [ "$pass" = "wrong-password" ]; then
          echo "登录失败：密码 $pass 错误"
          exit 0
        fi
        mkdir -p "$HBUILDERX_CLI_APPDATA_DIR"
        printf '{"%s":{"token":"test"}}' "$user" > "$HBUILDERX_CLI_APPDATA_DIR/.user.json"
        echo "登录成功"
        exit 0 ;;
      logout)
        if [ -f "$HBUILDERX_CLI_APPDATA_DIR/.logout-fail" ]; then
          echo "退出失败"
          exit 0
        fi
        rm -f "$HBUILDERX_CLI_APPDATA_DIR/.user.json"
        echo "退出成功"
        exit 0 ;;
    esac
    exit 0 ;;
esac
exit 0
`

let work
let routes

before(() => {
  work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'm3-'))
  // Keep this file's registry away from other test files running in parallel.
  process.env.HBX_DATA_ROOT = join(work, 'plugin')
  const root = join(work, 'HBuilderX')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'cli'), FAKE_CLI)
  chmodSync(join(root, 'cli'), 0o755)
  writeFileSync(join(root, 'HBuilderX'), 'binary')
  const dataDir = join(work, 'data')
  mkdirSync(dataDir, { recursive: true })
  addInstall(root, { dataDir, activate: true })
  mkdirSync(join(work, 'demo'), { recursive: true })
  writeFileSync(
    join(dataDir, 'HBuilder X.ini'),
    `[workspace]\nprojects\\1\\path=${join(work, 'demo')}\n`,
  )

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

test('devices route parses the CLI listing', async () => {
  const result = await call('GET', '/api/hbx-desktop/devices?platform=android')
  assert.equal(result.status, 200)
  assert.equal(result.json.devices.length, 2)
  assert.equal(result.json.devices[0].id, 'abc123')
  assert.equal(result.json.devices[0].name, 'Pixel 7')
})

test('projects route resolves paths from HBuilder X.ini', async () => {
  const result = await call('GET', '/api/hbx-desktop/projects')
  assert.equal(result.status, 200)
  assert.equal(result.json.projects.length, 1)
  assert.equal(result.json.projects[0].name, 'demo')
  assert.equal(result.json.projects[0].path, join(work, 'demo'))
})

test('devices route queries several platforms and tags each device', async () => {
  const result = await call('GET', '/api/hbx-desktop/devices?platforms=android,ios-iPhone')
  assert.equal(result.status, 200)
  assert.equal(result.json.devices.length, 4)
  assert.deepEqual(
    [...new Set(result.json.devices.map((device) => device.platform))].sort(),
    ['android', 'ios-iPhone'],
  )
})

test('devices route rejects an unsupported platform', async () => {
  const result = await call('GET', '/api/hbx-desktop/devices?platform=windows')
  assert.ok(result.status >= 400)
  assert.match(result.json?.error || '', /不支持的平台/)
})

test('screenshot writes a file and serves it back', async () => {
  const result = await call('POST', '/api/hbx-desktop/devices/screenshot', {
    project: work,
    platform: 'app-android',
    deviceId: 'abc123',
    fullPage: true,
  })
  assert.equal(result.status, 200)
  assert.equal(result.json.result.ok, true)
  const name = result.json.result.name
  assert.match(name, /\.png$/)

  const image = await call('GET', `/api/hbx-desktop/screenshot?name=${name}`)
  assert.equal(image.status, 200)
  assert.equal(image.headers['content-type'], 'image/png')
  assert.equal(image.body[0], 0x89)
  assert.equal(image.body[1], 0x50)
})

test('screenshot route rejects traversal and missing files', async () => {
  const traversal = await call('GET', '/api/hbx-desktop/screenshot?name=..%2Fsecret.png')
  assert.equal(traversal.status, 400)
  const missing = await call('GET', '/api/hbx-desktop/screenshot?name=none.png')
  assert.equal(missing.status, 404)
})

test('restart route reports the CLI receipt', async () => {
  const result = await call('POST', '/api/hbx-desktop/devices/restart', { project: work, deviceId: 'abc123' })
  assert.equal(result.status, 200)
  assert.equal(result.json.result.receipt.ok, true)
})

test('log/start creates a follow task', async () => {
  const result = await call('POST', '/api/hbx-desktop/log/start', {
    project: work,
    platform: 'app-android',
    deviceId: 'abc123',
  })
  assert.equal(result.status, 200)
  assert.ok(result.json.result.task.id)
})

test('projects/detect recognizes a uni-app x workspace', async () => {
  const project = join(work, 'quick-import-x')
  mkdirSync(project, { recursive: true })
  writeFileSync(join(project, 'manifest.json'), '{"uni-app-x": {}}')
  writeFileSync(join(project, 'pages.json'), '{"pages": []}')
  const result = await call(
    'GET',
    `/api/hbx-desktop/projects/detect?path=${encodeURIComponent(project)}`,
  )
  assert.equal(result.status, 200)
  assert.equal(result.json.appType, 'uni-app-x')
  assert.equal(result.json.projectPath, project)
})

test('projects/detect rejects a workspace that is not a uni-app project', async () => {
  const project = join(work, 'quick-import-plain')
  mkdirSync(project, { recursive: true })
  writeFileSync(join(project, 'manifest.json'), '{"name":"web app"}')
  writeFileSync(join(project, 'pages.json'), '{"pages": []}')
  const result = await call(
    'GET',
    `/api/hbx-desktop/projects/detect?path=${encodeURIComponent(project)}`,
  )
  assert.equal(result.status, 200)
  assert.equal(result.json.appType, null)
  assert.equal(result.json.reason, 'not-uniapp')
})

test('account login route reports the signed-in state', async () => {
  rmSync(join(work, 'data', '.user.json'), { force: true })
  const result = await call('POST', '/api/hbx-desktop/account/login', {
    username: ' demo@example.com ',
    password: 'secret',
    global: true,
  })
  assert.equal(result.status, 200)
  assert.equal(result.json.ok, true)
  assert.equal(result.json.state.account.loggedIn, true)
  assert.equal(result.json.state.account.account, 'demo@example.com')
  assert.equal(result.json.result.account.account, 'demo@example.com')
})

test('account login failure hides the submitted password', async () => {
  rmSync(join(work, 'data', '.user.json'), { force: true })
  const result = await call('POST', '/api/hbx-desktop/account/login', {
    username: 'demo@example.com',
    password: 'wrong-password',
  })
  assert.equal(result.status, 400)
  assert.equal(result.json.ok, false)
  assert.match(result.json.error, /\*\*\*/)
  assert.equal(result.json.error.includes('wrong-password'), false)
  const state = await call('GET', '/api/hbx-desktop/state')
  assert.equal(state.json.account.loggedIn, false)
})

test('account login validates credentials before calling the CLI', async () => {
  const result = await call('POST', '/api/hbx-desktop/account/login', {
    username: '   ',
    password: 'secret',
  })
  assert.equal(result.status, 400)
  assert.match(result.json.error, /请输入 DCloud 账号/)
})

test('account logout route clears and preserves the account on failure', async () => {
  await call('POST', '/api/hbx-desktop/account/login', {
    username: 'demo@example.com',
    password: 'secret',
  })
  const marker = join(work, 'data', '.logout-fail')
  writeFileSync(marker, '')
  const failed = await call('POST', '/api/hbx-desktop/account/logout')
  assert.equal(failed.status, 400)
  assert.equal(failed.json.ok, false)
  assert.match(failed.json.error, /退出失败/)
  const still = await call('GET', '/api/hbx-desktop/state')
  assert.equal(still.json.account.loggedIn, true)
  rmSync(marker, { force: true })
  const result = await call('POST', '/api/hbx-desktop/account/logout')
  assert.equal(result.status, 200)
  assert.equal(result.json.state.account.loggedIn, false)
  assert.equal(result.json.result.account.loggedIn, false)
})
