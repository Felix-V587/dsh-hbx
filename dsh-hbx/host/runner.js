import { createInterface } from 'node:readline'
import { classify } from './cli.js'
import { cliEnv } from './paths.js'
import { recentWarnings } from './serviceLog.js'

function pipeLines(stream, onLine) {
  if (!stream) return Promise.resolve()
  return new Promise((resolve) => {
    const reader = createInterface({ input: stream, crlfDelay: Infinity })
    reader.on('line', (line) => onLine(line))
    reader.on('close', resolve)
    stream.on('error', resolve)
  })
}

/**
 * Execute one registered command into a Task: stream lines, classify the
 * outcome, attach recent service warnings when it fails, then finish the task.
 */
export async function executeTask(ctx, options) {
  const { task, install, dataDir, argv, timeoutMs = 1_800_000 } = options
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(new Error('timeout'))
  }, timeoutMs)
  const collected = []
  const record = (line) => {
    collected.push(line)
    task.addLine(line)
  }
  let handle
  try {
    handle = ctx.subprocess.spawn({
      argv: [install.cliPath, ...argv],
      cwd: install.root,
      env: cliEnv(install, dataDir),
      stdio: {
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
      },
      graceMs: 5000,
      signal: controller.signal,
    })
    task.handle = handle
    await Promise.all([pipeLines(handle.stdout, record), pipeLines(handle.stderr, record)])
    const outcome = await handle.done
    const receipt = classify(argv.join(' '), {
      exitCode: outcome.exitCode,
      stdout: collected.join('\n'),
    })
    const status = task.cancelRequested ? 'cancelled' : timedOut ? 'timeout' : receipt.ok ? 'succeeded' : 'failed'
    const warnings = status === 'failed' ? recentWarnings(dataDir) : []
    task.finish(status, {
      exitCode: outcome.exitCode,
      receipt,
      warnings,
      error: status === 'failed' ? receipt.reason : '',
    })
    return task.snapshot()
  } catch (error) {
    const aborted = controller.signal.aborted || task.cancelRequested
    const status = aborted ? 'cancelled' : 'failed'
    task.finish(status, {
      error: status === 'failed' ? String(error?.message ?? error) : '',
      receipt: status === 'failed' ? { ok: false, kind: 'error', reason: String(error?.message ?? error) } : null,
      warnings: status === 'failed' ? recentWarnings(dataDir) : [],
    })
    return task.snapshot()
  } finally {
    clearTimeout(timer)
    task.handle = null
  }
}
