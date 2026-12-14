import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseVersion, runCli } from './cli.js'

function iniValue(file, key) {
  try {
    const text = readFileSync(file, 'utf8')
    const match = text.match(new RegExp(`^${key}\\s*=\\s*(.*)$`, 'm'))
    return match ? match[1].trim() : ''
  } catch {
    return ''
  }
}

export function readProcessInfo(dataDir) {
  const file = join(dataDir, '.processinfo')
  return {
    present: existsSync(file),
    pid: Number.parseInt(iniValue(file, 'id'), 10) || null,
    ctl: iniValue(file, 'ctl'),
  }
}

export function serviceStatus(dataDir) {
  const info = readProcessInfo(dataDir)
  const lockPresent = existsSync(join(dataDir, '.lock'))
  let running = false
  if (info.pid) {
    try {
      process.kill(info.pid, 0)
      running = true
    } catch (error) {
      running = error?.code === 'EPERM'
    }
  }
  return {
    running,
    stale: !running && Boolean(info.pid || lockPresent),
    pid: info.pid,
    ctl: info.ctl,
    lockPresent,
  }
}

export async function readCliVersion(ctx, install, dataDir) {
  const result = await runCli(ctx, install, dataDir, ['version'], { timeoutMs: 30_000 })
  return { version: parseVersion(`${result.stdout}\n${result.stderr}`), result }
}

/** Poll `cli version` until the service answers or the deadline passes. */
export async function waitForService(ctx, install, dataDir, options = {}) {
  const timeoutMs = options.timeoutMs ?? 45_000
  const intervalMs = options.intervalMs ?? 1000
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    const probe = await readCliVersion(ctx, install, dataDir)
    last = probe
    if (probe.version) return { ready: true, version: probe.version, probe }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  return { ready: false, version: '', probe: last }
}

export async function startService(ctx, install, dataDir, options = {}) {
  if (!install?.cliPath) throw new Error('没有可用的安装')
  const status = serviceStatus(dataDir)
  if (status.running) {
    const probe = await readCliVersion(ctx, install, dataDir)
    return { alreadyRunning: true, ...probe, status }
  }
  const open = await runCli(ctx, install, dataDir, ['open'], { timeoutMs: 60_000 })
  const ready = await waitForService(ctx, install, dataDir, options)
  return { alreadyRunning: false, open, ...ready, status: serviceStatus(dataDir) }
}

export async function stopService(ctx, install, dataDir) {
  if (!install?.cliPath) throw new Error('没有可用的安装')
  const quit = await runCli(ctx, install, dataDir, ['app', 'quit'], { timeoutMs: 20_000 })
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (!serviceStatus(dataDir).running) return { stopped: true, quit }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return { stopped: false, quit, status: serviceStatus(dataDir) }
}
