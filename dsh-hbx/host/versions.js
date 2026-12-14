/**
 * Version helpers and parsing of the official Linux CLI download page.
 * The page lists one release and one alpha tarball; both point at
 * `download1.dcloud.net.cn/download/`.
 */

const ALPHA_RE = /HBuilderX\.(\d+\.\d+\.\d+-alpha)\.linux_x64\.full\.tar\.gz/
const RELEASE_RE = /HBuilderX\.(\d+\.\d+\.\d+)\.linux_x64\.full\.tar\.gz/

function numericParts(version) {
  return String(version)
    .replace(/-alpha$/, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
}

/** Compare two CLI versions; alpha sorts before the same release number. */
export function compareVersions(left, right) {
  const a = numericParts(left)
  const b = numericParts(right)
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] || 0) - (b[index] || 0)
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
  const leftAlpha = /-alpha$/.test(String(left))
  const rightAlpha = /-alpha$/.test(String(right))
  if (leftAlpha === rightAlpha) return 0
  return leftAlpha ? -1 : 1
}

export function isNewer(candidate, current) {
  return compareVersions(candidate, current) > 0
}

/**
 * Extract both download entries from the documentation page. Returns
 * `{ release: {version,file} | null, alpha: {version,file} | null }`.
 */
export function parseReleaseLinks(text) {
  const source = String(text)
  const pick = (regex) => {
    const match = source.match(regex)
    if (!match) return null
    return { version: match[1], file: `HBuilderX.${match[1]}.linux_x64.full.tar.gz` }
  }
  return { release: pick(RELEASE_RE), alpha: pick(ALPHA_RE) }
}

export function downloadUrl(base, file) {
  return `${String(base).replace(/\/+$/, '')}/${file}`
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const rounded = value >= 10 || unit === 0 ? Math.round(value) : Number(value.toFixed(1))
  return `${rounded} ${units[unit]}`
}
