import { join } from 'node:path'
import { readTail } from './serviceLog.js'

/**
 * Workspace paths HBuilderX remembers. Current releases keep them in
 * `HBuilder X.ini` under `[workspace]`; older data used the flat `prefs` file.
 * The CLI's `project list` only prints names, so this is how a name regains a
 * path.
 */
const INI_NAMES = ['HBuilder X.ini', 'HBuilderX.ini']
const PROJECT_KEY = /^projects\\\d+\\path$/

function collectIniPaths(text, output) {
  let section = ''
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith(';') || line.startsWith('#')) continue
    const header = line.match(/^\[([^\]]+)\]$/)
    if (header) {
      section = header[1].trim()
      continue
    }
    if (section !== 'workspace') continue
    const equals = line.indexOf('=')
    if (equals < 0 || !PROJECT_KEY.test(line.slice(0, equals).trim())) continue
    const value = line
      .slice(equals + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1')
      .trim()
    if (value) output.push(value)
  }
}

export function readWorkspacePaths(dataDir) {
  const paths = []
  for (const name of INI_NAMES) {
    collectIniPaths(readTail(join(dataDir, name), 400 * 1024), paths)
  }
  const legacy = readTail(join(dataDir, 'prefs'), 200 * 1024)
  for (const line of legacy.split('\n')) {
    const match = line.match(/^projects\\\d+\\path=(.+)$/)
    if (match && match[1].trim()) paths.push(match[1].trim())
  }
  return [...new Set(paths)]
}
