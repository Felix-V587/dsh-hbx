import assert from 'node:assert/strict'
import test from 'node:test'
import { createHbxTools } from '../../host/tools.js'

const ALLOWED = new Set([
  'type',
  'oneOf',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
  'description',
  'title',
  'default',
  'examples',
])

function assertSchema(schema, path) {
  assert.equal(typeof schema, 'object', `${path} must be an object`)
  for (const key of Object.keys(schema)) {
    assert.ok(ALLOWED.has(key), `${path} uses unsupported keyword ${key}`)
  }
  if (schema.type) assert.ok(['object', 'array', 'string', 'number', 'integer', 'boolean'].includes(schema.type), `${path}.type invalid`)
  if (schema.properties) {
    assert.equal(schema.type, 'object', `${path} has properties but is not an object`)
    for (const [name, child] of Object.entries(schema.properties)) assertSchema(child, `${path}.${name}`)
  }
  if (schema.items) assertSchema(schema.items, `${path}[]`)
  if (schema.required) {
    assert.ok(Array.isArray(schema.required))
    for (const name of schema.required) assert.ok(schema.properties && name in schema.properties, `${path}.required names ${name}`)
  }
  if (Object.hasOwn(schema, 'additionalProperties')) assert.equal(typeof schema.additionalProperties, 'boolean')
}

function fakeTask(lines = [], status = 'succeeded') {
  const task = {
    id: 't1',
    kind: 'run',
    status,
    phase: 'running',
    exitCode: 0,
    error: '',
    receipt: { ok: true },
    cancelled: false,
    lines: lines.map((line, index) => ({ seq: index + 1, line })),
    snapshot() {
      return { id: task.id, kind: task.kind, status: task.status, phase: task.phase, exitCode: task.exitCode, error: task.error }
    },
    cancel() {
      task.cancelled = true
    },
  }
  return task
}

const calls = []

function deps(overrides = {}) {
  const runShort = async (name, input) => {
    calls.push({ name, input })
    if (name === 'project list') return fakeTask(['1 - my-app(uni-app)'])
    if (name === 'devices list') return fakeTask(['abc123\tPixel 7'])
    if (name === 'pack status') return fakeTask(['12:00:00.000 正在编译'])
    if (name === 'pack artifact') return fakeTask(['12:00:00.000 {"state":"ready","url":"https://x/app.apk"}'])
    return fakeTask(['ok'])
  }
  const base = {
    state: async () => ({
      installs: [{ id: 'i1', root: '/opt/hbx', version: '5.39', channel: 'release', active: true }],
      activeId: 'i1',
      service: { running: true },
      account: { loggedIn: true, account: 'u' },
      runTaskId: null,
      logTaskId: null,
      packTaskId: null,
      publishTaskId: null,
      pluginTaskId: null,
      tasks: [],
    }),
    selectInstall: () => ({ id: 'i1', root: '/opt/hbx', version: '5.39', channel: 'release' }),
    addInstall: (root) => ({ created: true, record: { id: 'i2', root } }),
    checkUpdate: async () => ({ hasUpdate: true, current: '5.39', latest: '5.40' }),
    startUpdate: () => calls.push({ name: 'update:start' }),
    runShort,
    startTask: (kind, name, input) => {
      calls.push({ kind, name, input })
      return fakeTask(['12:00:00.000 正在编译'], 'running')
    },
    task: (id) => (id === 't1' ? fakeTask([], 'running') : undefined),
    cancelTask: (id) => calls.push({ name: 'cancel', id }),
    runningLong: () => fakeTask([], 'running'),
    startPluginInstall: (id, url) => {
      calls.push({ name: 'plugin:install', id, url })
      return fakeTask([], 'running')
    },
    removePlugin: (id) => {
      calls.push({ name: 'plugin:remove', id })
      return { removed: id }
    },
    listPlugins: () => [{ id: 'compile-typescript', version: '1.0.6' }],
    screenshotPath: () => '/data/screenshots/agent-1.png',
    workspacePaths: () => ['/work/my-app'],
  }
  return { ...base, ...overrides }
}

function toolbox(overrides) {
  calls.length = 0
  return Object.fromEntries(createHbxTools(deps(overrides)).map((tool) => [tool.name, tool]))
}

test('registers twelve tools with schema-compatible parameters and output', () => {
  const tools = createHbxTools(deps())
  const names = tools.map((tool) => tool.name)
  assert.deepEqual(names, [
    'hbx_status',
    'hbx_install',
    'hbx_update',
    'hbx_project',
    'hbx_run',
    'hbx_stop',
    'hbx_devices',
    'hbx_screenshot',
    'hbx_pack',
    'hbx_pack_query',
    'hbx_publish_web',
    'hbx_plugin',
  ])
  for (const tool of tools) {
    assert.equal(tool.parameters.type, 'object')
    assert.equal(tool.parameters.additionalProperties, false)
    assertSchema(tool.parameters, `${tool.name}.parameters`)
    assertSchema(tool.output.schema, `${tool.name}.output`)
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(typeof tool.execute, 'function')
  }
})

test('hbx_status summarizes install, service and account', async () => {
  const box = toolbox()
  const result = await box.hbx_status.execute({}, {})
  assert.equal(result.ok, true)
  assert.match(result.receipt, /5\.39/)
  assert.equal(result.data.installed, true)
  assert.equal(result.data.service.running, true)
  assert.equal(result.data.account.loggedIn, true)
})

test('hbx_install registers and hbx_update applies', async () => {
  const box = toolbox()
  const installed = await box.hbx_install.execute({ path: '/opt/new', channel: 'alpha' }, {})
  assert.equal(installed.ok, true)
  assert.match(installed.receipt, /已登记/)

  const update = await box.hbx_update.execute({ apply: true }, {})
  assert.equal(update.ok, true)
  assert.match(update.receipt, /开始更新/)
  assert.ok(calls.some((call) => call.name === 'update:start'))
})

test('hbx_update without apply only checks', async () => {
  const box = toolbox()
  const result = await box.hbx_update.execute({}, {})
  assert.match(result.receipt, /发现新版本 5\.40/)
  assert.ok(!calls.some((call) => call.name === 'update:start'))
})

test('hbx_project lists projects via the same parser as the page', async () => {
  const box = toolbox()
  const result = await box.hbx_project.execute({ action: 'list' }, {})
  assert.equal(result.ok, true)
  assert.deepEqual(result.data.projects[0].name, 'my-app')
  assert.equal(result.data.projects[0].type, 'uni-app')
  assert.equal(result.data.projects[0].path, '/work/my-app')
})

test('hbx_project list still works without a workspacePaths dependency', async () => {
  const box = toolbox({ workspacePaths: undefined })
  const result = await box.hbx_project.execute({ action: 'list' }, {})
  assert.equal(result.ok, true)
  assert.equal(result.data.projects[0].path, '')
})

test('hbx_devices parses tab separated device rows', async () => {
  const box = toolbox()
  const result = await box.hbx_devices.execute({ platform: 'android' }, {})
  assert.equal(result.data.devices[0].id, 'abc123')
  assert.equal(result.data.devices[0].name, 'Pixel 7')
  assert.equal(result.data.devices[0].platform, 'android')
})

test('hbx_run starts a run task and hbx_stop cancels by id', async () => {
  const box = toolbox()
  const run = await box.hbx_run.execute({ project: '/p', platform: 'web', options: { browser: 'Firefox' } }, {})
  assert.equal(run.ok, true)
  assert.match(run.receipt, /已启动运行任务/)
  const started = calls.find((call) => call.name === 'launch web')
  assert.equal(started.input.project, '/p')
  assert.equal(started.input.browser, 'Firefox')

  await box.hbx_run.execute(
    {
      project: '/p',
      platform: 'app-ios',
      options: { playground: 'custom', customType: 'device', ipaPath: '/tmp/app.ipa' },
    },
    {},
  )
  const startedIos = calls.find((call) => call.name === 'launch app-ios')
  assert.equal(startedIos.input.playground, 'custom')
  assert.equal(startedIos.input.customType, 'device')
  assert.equal(startedIos.input.ipaPath, '/tmp/app.ipa')

  const stop = await box.hbx_stop.execute({ taskId: 't1' }, {})
  assert.equal(stop.ok, true)
  assert.ok(calls.some((call) => call.name === 'cancel' && call.id === 't1'))
})

test('hbx_screenshot saves to the agent path', async () => {
  const box = toolbox()
  const result = await box.hbx_screenshot.execute({ project: '/p', platform: 'web' }, {})
  assert.equal(result.ok, true)
  assert.equal(result.data.path, '/data/screenshots/agent-1.png')
})

test('hbx_pack reports stage and hbx_pack_query reads status/artifact', async () => {
  const box = toolbox()
  const pack = await box.hbx_pack.execute({ project: '/p', platform: 'android' }, {})
  assert.equal(pack.ok, true)
  assert.equal(pack.data.status.stage, 'compiling')

  const status = await box.hbx_pack_query.execute({ project: '/p', action: 'status' }, {})
  assert.equal(status.data.status.stage, 'compiling')

  const artifact = await box.hbx_pack_query.execute({ project: '/p', action: 'artifact', ticket: 'tk' }, {})
  assert.equal(artifact.data.artifact.state, 'ready')
  assert.match(artifact.data.artifact.url, /app\.apk$/)
})

test('hbx_publish_web starts a publish task', async () => {
  const box = toolbox()
  const result = await box.hbx_publish_web.execute({ project: '/p', ssr: true }, {})
  assert.equal(result.ok, true)
  const started = calls.find((call) => call.kind === 'publish')
  assert.equal(started.name, 'publish web')
  assert.equal(started.input.ssr, true)
})

test('hbx_plugin lists, installs and removes', async () => {
  const box = toolbox()
  const list = await box.hbx_plugin.execute({ action: 'list' }, {})
  assert.equal(list.data.plugins[0].id, 'compile-typescript')

  const install = await box.hbx_plugin.execute({ action: 'install', name: 'compile-typescript' }, {})
  assert.equal(install.ok, true)
  assert.ok(calls.some((call) => call.name === 'plugin:install' && call.id === 'compile-typescript'))

  const removed = await box.hbx_plugin.execute({ action: 'remove', name: 'compile-typescript' }, {})
  assert.equal(removed.ok, true)
  assert.ok(calls.some((call) => call.name === 'plugin:remove'))
})

test('tool failures return ok:false with the real reason', async () => {
  const box = toolbox({
    runShort: async () => {
      throw new Error('服务未运行')
    },
  })
  const result = await box.hbx_devices.execute({}, {})
  assert.equal(result.ok, false)
  assert.match(result.error, /服务未运行/)
})
