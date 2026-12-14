import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { downloadFile, remoteMd5 } from '../../host/download.js'

const CONTENT = Buffer.from('HBuilderX test payload '.repeat(64))
const MD5 = createHash('md5').update(CONTENT).digest('hex')

async function withServer(handler, run) {
  const server = createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    return await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

const handler = (req, res) => {
  const range = req.headers.range
  res.setHeader('x-cos-meta-md5', MD5)
  res.setHeader('content-type', 'application/octet-stream')
  if (range) {
    const start = Number.parseInt(range.replace(/bytes=(\d+)-/, '$1'), 10)
    const slice = CONTENT.subarray(start)
    res.statusCode = 206
    res.setHeader('content-length', String(slice.length))
    res.end(slice)
    return
  }
  res.statusCode = 200
  res.setHeader('content-length', String(CONTENT.length))
  res.end(CONTENT)
}

test('downloadFile fetches and verifies the checksum', async () => {
  await withServer(handler, async (base) => {
    const dir = mkdtempSync(join(process.env.HBX_TEST_TMP, 'dl-'))
    const dest = join(dir, 'pkg.tar.gz')
    const result = await downloadFile(`${base}/pkg.tar.gz`, dest, { expectedMd5: MD5 })
    assert.equal(result.size, CONTENT.length)
    assert.deepEqual(readFileSync(dest), CONTENT)
    assert.equal(result.resumedFrom, 0)
  })
})

test('downloadFile resumes from a partial file', async () => {
  const seen = []
  await withServer(
    (req, res) => {
      seen.push(req.headers.range || '')
      handler(req, res)
    },
    async (base) => {
      const dir = mkdtempSync(join(process.env.HBX_TEST_TMP, 'resume-'))
      const dest = join(dir, 'pkg.tar.gz')
      writeFileSync(dest, CONTENT.subarray(0, 10))
      const result = await downloadFile(`${base}/pkg.tar.gz`, dest, { expectedMd5: MD5 })
      assert.equal(result.resumedFrom, 10)
      assert.equal(seen[0], 'bytes=10-')
      assert.deepEqual(readFileSync(dest), CONTENT)
    },
  )
})

test('downloadFile removes a file whose checksum does not match', async () => {
  await withServer(handler, async (base) => {
    const dir = mkdtempSync(join(process.env.HBX_TEST_TMP, 'bad-'))
    const dest = join(dir, 'pkg.tar.gz')
    await assert.rejects(() => downloadFile(`${base}/pkg.tar.gz`, dest, { expectedMd5: 'deadbeef' }), /MD5 不匹配/)
    assert.equal(existsSync(dest), false)
  })
})

test('remoteMd5 reads the COS metadata header', async () => {
  await withServer(handler, async (base) => {
    const result = await remoteMd5(`${base}/pkg.tar.gz`)
    assert.equal(result.md5, MD5)
    assert.equal(result.size, CONTENT.length)
  })
})
