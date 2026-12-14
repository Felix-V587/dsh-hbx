import assert from 'node:assert/strict'
import test from 'node:test'
import { compareVersions, downloadUrl, formatBytes, isNewer, parseReleaseLinks } from '../../host/versions.js'

const DOC = `
<a id="download_alpha" href="https://download1.dcloud.net.cn/download/HBuilderX.5.38.2026112503-alpha.linux_x64.full.tar.gz">v5.38 alpha</a>
<a id="download_release" href="https://download1.dcloud.net.cn/download/HBuilderX.5.39.2026120809.linux_x64.full.tar.gz">v5.39</a>
`

test('parseReleaseLinks reads both channels', () => {
  const links = parseReleaseLinks(DOC)
  assert.equal(links.release.version, '5.39.2026120809')
  assert.equal(links.release.file, 'HBuilderX.5.39.2026120809.linux_x64.full.tar.gz')
  assert.equal(links.alpha.version, '5.38.2026112503-alpha')
})

test('parseReleaseLinks returns null for a missing channel', () => {
  const links = parseReleaseLinks('<a href="HBuilderX.5.39.2026120809.linux_x64.full.tar.gz">x</a>')
  assert.equal(links.alpha, null)
  assert.equal(links.release.version, '5.39.2026120809')
})

test('compareVersions orders releases and alpha builds', () => {
  assert.equal(compareVersions('5.39.2026120809', '5.38.2026112503'), 1)
  assert.equal(compareVersions('5.39.2026120809', '5.39.2026120809'), 0)
  assert.equal(compareVersions('5.40.0', '5.39.9999'), 1)
  assert.equal(compareVersions('5.39.0-alpha', '5.39.0'), -1)
  assert.equal(compareVersions('5.39.0', '5.39.0-alpha'), 1)
})

test('isNewer reflects compareVersions', () => {
  assert.equal(isNewer('5.39.2026120809', '5.38.2026112503'), true)
  assert.equal(isNewer('5.38.0', '5.39.0'), false)
})

test('downloadUrl joins without duplicate slashes', () => {
  assert.equal(downloadUrl('https://example.test/download/', 'a.tar.gz'), 'https://example.test/download/a.tar.gz')
})

test('formatBytes uses binary units', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(1024 * 1024 * 1024), '1 GB')
})
