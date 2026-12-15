import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { detectUniAppProject, parseJsonc } from '../../host/projects.js'

let work

before(() => {
  work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'projects-'))
})

after(() => {
  rmSync(work, { recursive: true, force: true })
})

function makeProject(name, files) {
  const root = join(work, name)
  mkdirSync(root, { recursive: true })
  for (const [relative, content] of Object.entries(files)) {
    const target = join(root, relative)
    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, content)
  }
  return root
}

function classicManifest(extra = '') {
  return `{
    // HBuilderX writes comments into manifest.json
    "name": "demo",
    "appid": "__UNI__DEMO",
    "app-plus": { "compilerVersion": 3 },
    "h5": {},
    ${extra}
  }`
}

test('parseJsonc ignores comments and trailing commas inside strings', () => {
  const parsed = parseJsonc(`{
    // comment
    "url": "https://example.test/a//b",
    /* block comment */
    "items": [1, 2,],
    "label": "a, } still a string",
  }`)
  assert.deepEqual(parsed, {
    url: 'https://example.test/a//b',
    items: [1, 2],
    label: 'a, } still a string',
  })
})

test('detects an HBuilderX classic uni-app project with commented manifest', () => {
  const root = makeProject('classic', {
    'manifest.json': classicManifest(),
    'pages.json': '{"pages":[]}',
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appType, 'uni-app')
  assert.equal(result.projectPath, root)
  assert.equal(result.manifestPath, join(root, 'manifest.json'))
})

test('returns manifest defaults for the pack form', () => {
  const root = makeProject('defaults', {
    'manifest.json': `{
      "name": "维观",
      "versionName": "2.4.17",
      "versionCode": 548,
      "app-plus": {
        "compilerVersion": 3,
        "distribute": {
          "android": { "packagename": "com.work.scs.appname" },
          "ios": { "bundle": "com.work.scs.appname" }
        }
      }
    }`,
    'pages.json': '{"pages":[]}',
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appName, '维观')
  assert.equal(result.versionName, '2.4.17')
  assert.equal(result.versionCode, '548')
  assert.equal(result.androidPackageName, 'com.work.scs.appname')
  assert.equal(result.iosBundleId, 'com.work.scs.appname')
})

test('detects a uni-app x project from the uni-app-x marker', () => {
  const root = makeProject('x', {
    'manifest.json': '{"uni-app-x": {}, "app-plus": {}}',
    'pages.json': '{"pages": []}',
  })
  assert.equal(detectUniAppProject(root).appType, 'uni-app-x')
})

test('detects a CLI uni-app project whose manifest lives under src', () => {
  const root = makeProject('cli', {
    'package.json': '{"name":"cli-app"}',
    'src/manifest.json': classicManifest(),
    'src/pages.json': '{"pages": []}',
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appType, 'uni-app')
  assert.equal(result.manifestPath, join(root, 'src', 'manifest.json'))
})

test('does not accept a generic PWA manifest as a uni-app project', () => {
  const root = makeProject('pwa', {
    'manifest.json': '{"name":"web app","start_url":"/","display":"standalone"}',
    'pages.json': '{"pages": []}',
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appType, null)
  assert.equal(result.reason, 'not-uniapp')
})

test('requires pages.json next to the manifest', () => {
  const root = makeProject('no-pages', {
    'manifest.json': classicManifest(),
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appType, null)
  assert.equal(result.reason, 'missing-pages')
})

test('reports malformed manifest JSON without throwing', () => {
  const root = makeProject('broken', {
    'manifest.json': '{"name": ',
    'pages.json': '{"pages": []}',
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appType, null)
  assert.equal(result.reason, 'invalid-manifest')
})

test('falls back to src when the root manifest is not a uni-app manifest', () => {
  const root = makeProject('fallback', {
    'manifest.json': '{"name":"not-uni"}',
    'pages.json': '{"pages": []}',
    'src/manifest.json': classicManifest(),
    'src/pages.json': '{"pages": []}',
  })
  assert.equal(detectUniAppProject(root).appType, 'uni-app')
})

test('accepts the DCloud appid marker even without a platform key', () => {
  const root = makeProject('appid', {
    'manifest.json': '{"appid":"__UNI__ABC"}',
    'pages.json': '{"pages": []}',
  })
  assert.equal(detectUniAppProject(root).appType, 'uni-app')
})

test('rejects a uni-app manifest when pages.json has no pages array', () => {
  const root = makeProject('bad-pages', {
    'manifest.json': classicManifest(),
    'pages.json': '{"globalStyle": {}}',
  })
  const result = detectUniAppProject(root)
  assert.equal(result.appType, null)
  assert.equal(result.reason, 'invalid-pages')
})

test('returns a null app type for missing paths and non-projects', () => {
  assert.equal(detectUniAppProject(join(work, 'missing')).reason, 'not-found')
  const plain = makeProject('plain', { 'readme.md': 'not a project' })
  assert.equal(detectUniAppProject(plain).reason, 'missing-manifest')
})
