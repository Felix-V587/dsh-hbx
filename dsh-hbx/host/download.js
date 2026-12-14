import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, rmSync, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

export function fileMd5(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('md5')
    const stream = createReadStream(file)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

/** Read the server-side MD5 (Tencent COS puts it in `x-cos-meta-md5`). */
export async function remoteMd5(url, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(url, { method: 'HEAD' })
    if (!response.ok) return { md5: '', size: 0 }
    return {
      md5: (response.headers.get('x-cos-meta-md5') || '').toLowerCase(),
      size: Number.parseInt(response.headers.get('content-length') || '0', 10) || 0,
    }
  } catch {
    return { md5: '', size: 0 }
  }
}

/**
 * Download to `dest`, resuming from an existing partial file when the server
 * honours Range. The partial file is kept on network failure so a retry can
 * continue; it is removed when the checksum does not match.
 */
export async function downloadFile(url, dest, options = {}) {
  const {
    signal,
    onProgress = () => {},
    expectedMd5 = '',
    fetchImpl = fetch,
    allowResume = true,
  } = options

  let offset = 0
  if (allowResume && existsSync(dest)) {
    try {
      offset = statSync(dest).size
    } catch {
      offset = 0
    }
  }

  const headers = {}
  if (offset > 0) headers.range = `bytes=${offset}-`
  const response = await fetchImpl(url, { headers, signal })
  if (!response.ok && response.status !== 206) {
    throw new Error(`下载失败：HTTP ${response.status}`)
  }

  let start = offset
  if (offset > 0 && response.status !== 206) {
    // Server ignored the range: start over.
    start = 0
  }
  const contentLength = Number.parseInt(response.headers.get('content-length') || '0', 10) || 0
  const total = contentLength > 0 ? start + contentLength : 0

  if (!response.body) throw new Error('下载失败：响应没有内容')
  const source = Readable.fromWeb(response.body)
  const sink = createWriteStream(dest, { flags: start > 0 ? 'a' : 'w' })
  let received = start
  source.on('data', (chunk) => {
    received += chunk.length
    onProgress({ received, total })
  })
  await pipeline(source, sink, { signal })

  const size = existsSync(dest) ? statSync(dest).size : 0
  let md5 = ''
  if (expectedMd5) {
    md5 = await fileMd5(dest)
    if (md5.toLowerCase() !== expectedMd5.toLowerCase()) {
      // A corrupt partial file would poison the next resumed attempt.
      rmSync(dest, { force: true })
      throw new Error(`校验失败：MD5 不匹配（期望 ${expectedMd5}，实际 ${md5}）`)
    }
  }
  return { file: dest, size, md5, resumedFrom: start }
}
