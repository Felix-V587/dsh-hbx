import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  basesForProject,
  defaultCustomBasePath,
  prepareRunInput,
  scanCustomBases,
  scanStandardBases,
} from '../../host/bases.js'
import { detectUniAppProject } from '../../host/projects.js'
import { buildArgv } from '../../host/commands.js'

let work

before(() => {
  work = mkdtempSync(join(process.env.HBX_TEST_TMP, 'bases-'))
})

after(() => {
  rmSync(work, { recursive: true, force: true })
})

function makeFile(path, content = 'x') {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

function writeManifest(project, manifest) {
  writeFileSync(join(project, 'manifest.json'), JSON.stringify(manifest))
  writeFileSync(join(project, 'pages.json'), JSON.stringify({ pages: [{ path: 'pages/index/index' }] }))
}

function makeClassicProject(name) {
  const root = join(work, name)
  mkdirSync(root, { recursive: true })
  writeManifest(root, { name, 'app-plus': {} })
  return root
}

function makeInstall(name) {
  const root = join(work, name)
  makeFile(join(root, 'plugins', 'launcher', 'base', 'android_base.apk'))
  makeFile(join(root, 'plugins', 'launcher', 'base', 'iPhone_base.ipa'))
  makeFile(join(root, 'plugins', 'launcher', 'base', 'version.txt'), 'android_version=4.5.0\niphone_version=4.5.0\n')
  makeFile(join(root, 'plugins', 'uniappx-launcher', 'base', 'android_base.apk'))
  makeFile(join(root, 'plugins', 'uniappx-launcher', 'base', 'iPhone_base_signed.ipa'))
  return root
}

test('scanStandardBases reads all launcher plugin base directories', () => {
  const install = makeInstall('install-standard')
  const bases = scanStandardBases(install)
  const labels = bases.map((base) => `${base.plugin}:${base.platform}:${base.target}:${base.ready}`)
  assert.deepEqual(labels, [
    'launcher:android:device:true',
    'launcher:ios:device:false',
    'uniappx-launcher:android:device:true',
    'uniappx-launcher:ios:device:true',
  ])
  const android = bases.find((base) => base.plugin === 'launcher' && base.platform === 'android')
  assert.equal(android.version, '4.5.0')
  assert.equal(android.fileName, 'android_base.apk')
  const ios = bases.find((base) => base.plugin === 'launcher' && base.platform === 'ios')
  assert.equal(ios.signed, false)
  assert.match(ios.reason, /iPhone_base_signed\.ipa/)
  const signed = bases.find((base) => base.plugin === 'uniappx-launcher' && base.platform === 'ios')
  assert.equal(signed.signed, true)
  assert.equal(signed.fileName, 'iPhone_base_signed.ipa')
})

test('scanCustomBases scans project unpackage and keeps default paths', () => {
  const project = makeClassicProject('project-custom')
  const expected = defaultCustomBasePath(project, 'android', 'device')
  assert.equal(expected, join(project, 'unpackage', 'debug', 'android_debug.apk'))
  makeFile(join(project, 'unpackage', 'debug', 'android_debug.apk'), 'apk')
  makeFile(join(project, 'unpackage', 'debug', 'other.ipa'), 'ipa')
  makeFile(join(project, 'unpackage', 'debug', 'Pandora_simulator_debug.app', 'Info.plist'), 'plist')
  const custom = scanCustomBases(project)
  assert.ok(custom.files.some((file) => file.default && file.fileName === 'android_debug.apk'))
  assert.ok(custom.files.some((file) => file.platform === 'ios' && file.fileName === 'other.ipa'))
  assert.ok(custom.files.some((file) => file.target === 'simulator' && file.fileName === 'Pandora_simulator_debug.app'))
  const androidDefault = custom.defaults.find((item) => item.platform === 'android')
  assert.equal(androidDefault.exists, true)
  assert.equal(androidDefault.path, expected)
})

test('basesForProject returns compatible metadata for CLI projects using dist', () => {
  const project = join(work, 'project-cli')
  for (const [relative, content] of Object.entries({
    'package.json': '{}',
    'src/manifest.json': JSON.stringify({ 'uni-app-x': { vapor: true } }),
    'src/pages.json': JSON.stringify({ pages: [] }),
    'src/App.uvue': '<template />',
    'src/main.uts': '',
  })) {
    makeFile(join(project, relative), content)
  }
  const detection = detectUniAppProject(project)
  assert.equal(detection.vapor, true)
  assert.equal(detection.cliProject, true)
  assert.equal(defaultCustomBasePath(project, 'android', 'device', { detection }), join(project, 'dist', 'debug', 'android_debug_vapor.apk'))
  const info = basesForProject(project, makeInstall('install-cli'))
  assert.equal(info.project.cliProject, true)
  assert.equal(info.project.vapor, true)
  assert.ok(info.standardRoots[0].endsWith(join('plugins', 'launcher', 'base')))
})

test('prepareRunInput validates and prepares standard bases', () => {
  const project = makeClassicProject('project-standard')
  const install = makeInstall('install-standard-run')
  const standard = prepareRunInput(
    { project, playground: 'standard', standardBase: 'standard:launcher:android:device' },
    { platform: 'app-android', installRoot: install },
  )
  assert.equal(standard.input.playground, 'standard')
  assert.equal(standard.meta.basePath, join(install, 'plugins', 'launcher', 'base', 'android_base.apk'))
  assert.equal(buildArgv('launch app-android', standard.input).includes('--playground'), true)

  assert.throws(
    () => prepareRunInput({ project, playground: 'standard', standardBase: 'standard:uniappx-launcher:android:device' }, { platform: 'app-android', installRoot: install }),
    /与项目类型不匹配/,
  )
  assert.throws(
    () => prepareRunInput({ project, playground: 'standard' }, { platform: 'app-ios', installRoot: install }),
    /尚未签名/,
  )
})

test('prepareRunInput maps custom bases to HBuilderX local/device arguments', () => {
  const project = makeClassicProject('project-custom-run')
  const install = makeInstall('install-custom-run')
  const externalApk = join(work, 'external', 'my.apk')
  const externalIpa = join(work, 'external', 'my.ipa')
  makeFile(externalApk, 'apk-bytes')
  makeFile(externalIpa, 'ipa-bytes')

  const android = prepareRunInput(
    { project, playground: 'custom', customBasePath: externalApk },
    { platform: 'app-android', installRoot: install },
  )
  const expectedAndroid = defaultCustomBasePath(project, 'android', 'device')
  assert.equal(android.input.customType, 'local')
  assert.equal(android.meta.stagedFrom, externalApk)
  assert.equal(readFileSync(expectedAndroid, 'utf8'), 'apk-bytes')
  assert.equal(android.input.customBasePath, undefined)

  const ios = prepareRunInput(
    { project, playground: 'custom', customBasePath: externalIpa },
    { platform: 'app-ios', installRoot: install },
  )
  assert.equal(ios.input.playground, 'custom')
  assert.equal(ios.input.customType, 'device')
  assert.equal(ios.input.ipaPath, externalIpa)
  const iosArgv = buildArgv('launch app-ios', ios.input)
  assert.ok(iosArgv.includes('--ipaPath'))
  assert.equal(iosArgv[iosArgv.indexOf('--ipaPath') + 1], externalIpa)

  const defaultIpa = defaultCustomBasePath(project, 'ios', 'device')
  makeFile(defaultIpa, 'default-ipa')
  const iosDefault = prepareRunInput(
    { project, playground: 'custom' },
    { platform: 'app-ios', installRoot: install },
  )
  assert.equal(iosDefault.input.customType, 'local')
  assert.equal(iosDefault.input.ipaPath, undefined)

  const installed = prepareRunInput(
    { project, playground: 'custom', customType: 'device', packageName: 'com.example.app' },
    { platform: 'app-android', installRoot: install },
  )
  assert.equal(installed.input.customType, 'device')
  assert.equal(installed.input.packageName, 'com.example.app')
  assert.equal(installed.meta.customType, 'device')
})

test('prepareRunInput allows a signed iOS standard base for uni-app x', () => {
  const project = join(work, 'project-x')
  mkdirSync(project, { recursive: true })
  writeManifest(project, { name: 'x', 'uni-app-x': {} })
  const install = makeInstall('install-x')
  const result = prepareRunInput(
    { project, playground: 'standard' },
    { platform: 'app-ios', installRoot: install },
  )
  assert.equal(result.input.playground, 'standard')
  assert.match(result.meta.basePath, /iPhone_base_signed\.ipa$/)
})
