import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectPackStage,
  extractDevUrl,
  parseDevices,
  parseLaunchStatus,
  parseProjects,
} from '../../host/parser.js'

test('parseProjects reads the CLI list format', () => {
  const projects = parseProjects(['1 - uniapp-scs(UniApp_VUE)', '2 - 中文 项目(uni-app)'])
  assert.deepEqual(projects, [
    { index: 1, name: 'uniapp-scs', type: 'UniApp_VUE' },
    { index: 2, name: '中文 项目', type: 'uni-app' },
  ])
})

test('parseProjects ignores noise', () => {
  assert.deepEqual(parseProjects(['', 'no projects', '1 - ok(app)']), [{ index: 1, name: 'ok', type: 'app' }])
})

test('parseLaunchStatus strips the timestamp prefix', () => {
  const value = parseLaunchStatus(['15:49:07.346 {"success":true,"running":[]}'])
  assert.deepEqual(value, { success: true, running: [] })
})

test('parseLaunchStatus tolerates non-JSON output', () => {
  assert.equal(parseLaunchStatus(['项目 x 当前没有正在运行的平台']), null)
})

test('extractDevUrl prefers the Local line', () => {
  const url = extractDevUrl(['ready in 1234ms', '  Local:   http://localhost:5173/'])
  assert.equal(url, 'http://localhost:5173/')
})

test('extractDevUrl falls back to any URL and trims punctuation', () => {
  assert.equal(extractDevUrl(['open http://127.0.0.1:8080/index.html,']), 'http://127.0.0.1:8080/index.html')
})

test('detectPackStage maps phase text', () => {
  assert.equal(detectPackStage('开始编译'), 'compiling')
  assert.equal(detectPackStage('提交云端'), 'submitting')
  assert.equal(detectPackStage('无关'), '')
})

test('parseDevices drops blank lines', () => {
  assert.deepEqual(parseDevices(['', 'emulator-5554', '  ']), [{ id: 'emulator-5554', name: 'emulator-5554' }])
  assert.deepEqual(parseDevices(['abc123\tPixel 7']), [{ id: 'abc123', name: 'Pixel 7' }])
})

test('parseDevices attaches the queried platform', () => {
  assert.deepEqual(parseDevices(['abc123\tPixel 7'], 'ios-iPhone'), [
    { id: 'abc123', name: 'Pixel 7', platform: 'ios-iPhone' },
  ])
})
