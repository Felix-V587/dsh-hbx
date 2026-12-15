import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classify, runCli } from './cli.js'

/** Only key names are read from `.user.json`; values are account tokens. */
export function detectAccount(dataDir) {
  try {
    const raw = readFileSync(join(dataDir, '.user.json'), 'utf8')
    const keys = Object.keys(JSON.parse(raw))
    if (keys.length === 0) return { loggedIn: false, account: '' }
    return { loggedIn: true, account: keys[0] }
  } catch {
    return { loggedIn: false, account: '' }
  }
}

export function accountArgv(action, input = {}) {
  if (action === 'logout') return ['user', 'logout']
  if (action !== 'login') throw new Error('未知账号操作')
  const username = typeof input.username === 'string' ? input.username.trim() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  if (!username) throw new Error('请输入 DCloud 账号')
  if (!password) throw new Error('请输入密码')
  const argv = ['user', 'login', '--username', username, '--password', password]
  if (input.global === true) argv.push('--global', 'true')
  return argv
}

function redact(text, secret) {
  const value = String(text ?? '')
  return secret ? value.split(secret).join('***') : value
}

async function waitForAccount(dataDir, expectedLoggedIn, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs
  let account = detectAccount(dataDir)
  while (account.loggedIn !== expectedLoggedIn && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 75))
    account = detectAccount(dataDir)
  }
  return account
}

/**
 * Run `user login` / `user logout` through the CLI without TaskManager, so a
 * password never enters task metadata or logs. The account file is the source
 * of truth because the Linux CLI can print errors while exiting 0.
 */
export async function runAccountAction(ctx, install, dataDir, action, input = {}, options = {}) {
  const argv = accountArgv(action, input)
  const password = typeof input.password === 'string' ? input.password : ''
  const result = await runCli(ctx, install, dataDir, argv, { timeoutMs: options.timeoutMs ?? 60_000 })
  const receipt = classify(`user ${action}`, result)
  const error = (message) => {
    throw new Error(redact(message, password))
  }

  if (!receipt.ok && receipt.kind !== 'empty') error(receipt.reason || '账号操作失败')
  if (receipt.kind === 'empty' && result.exitCode !== 0) {
    error(result.error || `账号命令失败（退出码 ${result.exitCode}）`)
  }

  const expectedLoggedIn = action === 'login'
  const account = await waitForAccount(dataDir, expectedLoggedIn)
  if (account.loggedIn !== expectedLoggedIn) {
    error(action === 'login'
      ? '登录命令已执行，但未检测到已登录账号'
      : '退出登录命令已执行，但账号仍处于登录状态')
  }
  return { account, exitCode: result.exitCode }
}
