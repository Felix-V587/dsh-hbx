import { cliEnv } from './paths.js'

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g

export function stripAnsi(text) {
  return String(text).replace(ANSI, '').replace(/\r/g, '')
}

/** Split CLI output into lines, tolerating the missing final newline. */
export function normalizeOutput(text) {
  const lines = stripAnsi(text).split('\n').map((line) => line.replace(/\s+$/, ''))
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** Drop the `HH:MM:SS.mmm ` prefix some commands print. */
export function stripTimestamp(line) {
  return String(line).replace(/^\d{2}:\d{2}:\d{2}\.\d{3}\s+/, '')
}

const ERROR_WORDS = /不存在|失败|未登录|未检测到|无法|错误|Error|error|denied/

/**
 * Classify one CLI result. Exit codes are advisory only: the Linux CLI returns
 * 0 for several failure messages, so text and empty-output semantics decide.
 */
export function classify(command, result) {
  const text = normalizeOutput(`${result.stdout || ''}\n${result.stderr || ''}`).join('\n')
  const empty = text.trim() === ''
  const hint = empty ? emptyHint(command) : ''
  if (result.error) return { ok: false, kind: 'error', reason: result.error, hint: '' }
  if (empty) return { ok: false, kind: 'empty', reason: hint || '无输出', hint }
  if (ERROR_WORDS.test(text)) return { ok: false, kind: 'failed', reason: firstErrorLine(text), hint: '' }
  return { ok: true, kind: 'succeeded', reason: '', hint: '' }
}

function firstErrorLine(text) {
  const line = text.split('\n').find((item) => ERROR_WORDS.test(item))
  return (line || text.split('\n')[0] || '').trim()
}

const EMPTY_HINTS = [
  [/^user info/, '未登录'],
  [/^devices list/, '当前没有可用设备（检查 adb / usbmux 桥）'],
  [/^config get/, '该配置项为空或未设置'],
  [/^logcat/, '暂无日志'],
  [/^project list/, '还没有导入项目'],
  [/^pack status/, '没有可查询的打包任务'],
]

export function emptyHint(command) {
  const joined = Array.isArray(command) ? command.join(' ') : String(command)
  for (const [pattern, hint] of EMPTY_HINTS) {
    if (pattern.test(joined)) return hint
  }
  return '无输出（通常是未登录 / 无设备 / 配置为空）'
}

/**
 * Run one CLI command through the subprocess service and collect its output.
 * `timeoutMs` aborts the managed range; the caller gets a timeout result
 * instead of a hanging promise.
 */
export async function runCli(ctx, install, dataDir, args, options = {}) {
  const timeoutMs = options.timeoutMs ?? 60_000
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(new Error('timeout'))
  }, timeoutMs)
  let handle
  try {
    handle = ctx.subprocess.spawn({
      argv: [install.cliPath, ...args],
      cwd: install.root,
      env: cliEnv(install, dataDir),
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: 4 * 1024 * 1024 },
        stderr: { maxBytes: 1024 * 1024 },
      },
      graceMs: 5000,
      signal: controller.signal,
    })
    const outcome = await handle.done
    return {
      command: args.join(' '),
      exitCode: outcome.exitCode,
      signal: outcome.signal,
      stdout: handle.collected.stdout?.readFrom(0)?.text ?? '',
      stderr: handle.collected.stderr?.readFrom(0)?.text ?? '',
      timedOut: false,
    }
  } catch (error) {
    try {
      handle?.terminate()
    } catch {
      /* already gone */
    }
    return {
      command: args.join(' '),
      exitCode: null,
      signal: null,
      stdout: handle?.collected.stdout?.readFrom(0)?.text ?? '',
      stderr: handle?.collected.stderr?.readFrom(0)?.text ?? '',
      timedOut,
      error: String(error?.message ?? error),
    }
  } finally {
    clearTimeout(timer)
  }
}

export function parseVersion(text) {
  const match = stripAnsi(text).match(/\d+\.\d+\.\d+(?:-alpha)?/)
  return match ? match[0] : ''
}
