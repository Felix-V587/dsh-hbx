import { join } from 'node:path'
import { readTail } from './serviceLog.js'

/**
 * Project paths HBuilderX remembers in its `prefs` file. The CLI's
 * `project list` only prints names, so this is how a name regains a path.
 */
export function readWorkspacePaths(dataDir) {
  const text = readTail(join(dataDir, 'prefs'), 200 * 1024)
  if (!text) return []
  const paths = []
  for (const line of text.split('\n')) {
    const match = line.match(/^projects\\\d+\\path=(.+)$/)
    if (match && match[1].trim()) paths.push(match[1].trim())
  }
  return paths
}
