import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseCertAliases, parseJsonPayload, parsePackArtifact, parsePackStatus } from '../../host/pack.js'
import {
  installPluginZip,
  listInstalled,
  parsePluginPage,
  validPluginId,
  versionFromUrl,
} from '../../host/market.js'

const TMP = process.env.HBX_TEST_TMP || '/tmp'

function fakeCtx() {
  return {
    subprocess: {
      async resolveExecutable(command) {
        return command
      },
      spawn(spec) {
        const result = spawnSync(spec.argv[0], spec.argv.slice(1), {
          cwd: spec.cwd || '/',
          env: { ...process.env, ...(spec.env || {}) },
          encoding: 'utf8',
        })
        const stdout = result.stdout || ''
        const stderr = result.stderr || ''
        return {
          collected: {
            stdout: { readFrom: () => ({ text: stdout }) },
            stderr: { readFrom: () => ({ text: stderr }) },
          },
          done: Promise.resolve({ exitCode: result.status ?? 1 }),
        }
      },
    },
  }
}

function makeRoot(work, { npmExit = 0 } = {}) {
  const root = join(work, 'HBuilderX')
  mkdirSync(join(root, 'plugins', 'npm'), { recursive: true })
  const npm = join(root, 'plugins', 'npm', 'npm')
  writeFileSync(npm, `#!/bin/sh\nmkdir -p node_modules\necho ok > node_modules/.installed\nexit ${npmExit}\n`)
  chmodSync(npm, 0o755)
  return root
}

function makeZip(work, { name, version, dependencies = {}, wrapper = '' }) {
  const src = join(work, `src-${name}`)
  rmSync(src, { recursive: true, force: true })
  const base = wrapper ? join(src, wrapper) : src
  mkdirSync(base, { recursive: true })
  writeFileSync(join(base, 'package.json'), JSON.stringify({ name, version, dependencies }))
  writeFileSync(join(base, 'index.js'), 'module.exports = {}\n')
  const file = join(work, `${name}.zip`)
  rmSync(file, { force: true })
  const result = spawnSync('zip', ['-q', '-r', file, '.'], { cwd: src, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return file
}

test('plugin page parsing prefers the matching id and reads the version', () => {
  const html = `<script>window.__data={"extension":{"downloadUrl":"https://download1.dcloud.net.cn/hbuilderx/patch/uni-ui-admin.1.2.3.zip","other":"https://download1.dcloud.net.cn/hbuilderx/patch/compiler-unity.9.9.zip"}}</script>`
  const meta = parsePluginPage(html, 'uni-ui-admin')
  assert.equal(meta.url.endsWith('uni-ui-admin.1.2.3.zip'), true)
  assert.equal(meta.version, '1.2.3')
  assert.equal(meta.pluginId, '')
  assert.match(meta.page, /plugin\?name=uni-ui-admin/)
  assert.equal(parsePluginPage('<html></html>', 'x').url, '')
  // Slash-escaped JSON from the bootstrap script is normalized too.
  const escaped = parsePluginPage('{"u":"https:\\/\\/download1.dcloud.net.cn\\/hbuilderx\\/patch\\/demo.3.0.1.zip"}', 'demo')
  assert.equal(escaped.version, '3.0.1')
  // HBuilderX plugin pages carry the numeric market id in window.Config.
  const configured = parsePluginPage("window.Config = { 'plugin': { 'id': 2002 } }", 'compile-typescript')
  assert.equal(configured.pluginId, '2002')
})

test('zip version is read from the file name', () => {
  assert.equal(versionFromUrl('https://x/patch/demo.1.2.3.zip'), '1.2.3')
  assert.equal(versionFromUrl('https://x/demo.zip'), '')
  assert.equal(versionFromUrl(''), '')
})

test('plugin ids reject traversal and whitespace', () => {
  assert.equal(validPluginId('compile-typescript'), true)
  assert.equal(validPluginId('../etc'), false)
  assert.equal(validPluginId('a b'), false)
  assert.equal(validPluginId(''), false)
})

test('json payload is recovered from timestamped CLI output', () => {
  assert.deepEqual(parseJsonPayload(['16:36:12.123 [INFO] 解析 {"a":1}']), { a: 1 })
  assert.equal(parseJsonPayload(['no json here']), null)
  assert.equal(parseJsonPayload([]), null)
})

test('pack status recognizes stage, failure and success', () => {
  const failed = parsePackStatus(['15:00:00 [INFO] 正在编译资源', '15:00:09 [ERROR] 打包失败：证书不存在'])
  assert.equal(failed.stage, 'compiling')
  assert.equal(failed.failed, true)
  assert.equal(failed.done, false)
  const done = parsePackStatus(['15:00:00 [INFO] 正在压缩资源', '15:00:03 [INFO] 打包成功'])
  assert.equal(done.failed, false)
  assert.equal(done.done, true)
})

test('pack artifact is normalized', () => {
  const artifact = parsePackArtifact([
    '16:37:01 [INFO] {"state":"ready","url":"https://download1.dcloud.net.cn/a.apk","ticket":"t1"}',
  ])
  assert.equal(artifact.state, 'ready')
  assert.equal(artifact.url, 'https://download1.dcloud.net.cn/a.apk')
  assert.equal(artifact.ticket, 't1')
  assert.equal(parsePackArtifact(['garbage']), null)
})

test('cert aliases accept both JSON array shapes', () => {
  assert.deepEqual(parseCertAliases(['["one","two"]']), ['one', 'two'])
  assert.deepEqual(parseCertAliases(['[{"alias":"one"},{"name":"two"}]']), ['one', 'two'])
  assert.deepEqual(parseCertAliases(['one', 'two']), ['one', 'two'])
})

test('installPluginZip replaces the plugin and installs dependencies', async () => {
  const work = mkdtempSync(join(TMP, 'market-'))
  try {
    const root = makeRoot(work)
    const file = makeZip(work, { name: 'demo', version: '1.0.0', dependencies: { left: '1.0.0' } })
    const result = await installPluginZip(fakeCtx(), { root, id: 'demo', file })
    assert.equal(result.version, '1.0.0')
    assert.equal(existsSync(join(root, 'plugins', 'demo', 'node_modules', '.installed')), true)
    assert.equal(existsSync(join(root, 'plugins', 'demo', 'package.json')), true)
    const listing = listInstalled(root)
    assert.deepEqual(listing.map((item) => `${item.id}@${item.version}`), ['demo@1.0.0'])
    // No staging/backup debris is left behind.
    const leftovers = spawnSync('ls', ['-a', join(root, 'plugins')], { encoding: 'utf8' }).stdout
    assert.equal(/\.(staging|backup)-/.test(leftovers), false)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
})

test('installPluginZip unwraps a single top-level directory', async () => {
  const work = mkdtempSync(join(TMP, 'market-wrap-'))
  try {
    const root = makeRoot(work)
    const file = makeZip(work, { name: 'wrapped', version: '2.0.0', wrapper: 'wrapped-root' })
    await installPluginZip(fakeCtx(), { root, id: 'wrapped', file })
    const pkg = JSON.parse(readFileSync(join(root, 'plugins', 'wrapped', 'package.json'), 'utf8'))
    assert.equal(pkg.version, '2.0.0')
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
})

test('installPluginZip rolls back when dependency install fails', async () => {
  const work = mkdtempSync(join(TMP, 'market-rollback-'))
  try {
    const root = makeRoot(work, { npmExit: 1 })
    mkdirSync(join(root, 'plugins', 'demo'), { recursive: true })
    writeFileSync(join(root, 'plugins', 'demo', 'package.json'), JSON.stringify({ name: 'old', version: '0.1.0' }))
    const file = makeZip(work, { name: 'new', version: '9.9.9', dependencies: { left: '1.0.0' } })
    await assert.rejects(() => installPluginZip(fakeCtx(), { root, id: 'demo', file }), /依赖安装失败/)
    const pkg = JSON.parse(readFileSync(join(root, 'plugins', 'demo', 'package.json'), 'utf8'))
    assert.equal(pkg.version, '0.1.0')
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
})
