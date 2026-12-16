import { homedir } from 'node:os'
import { join } from 'node:path'

/** DSH home; the plugin keeps its own records under it. */
export function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

/** Directory holding the plugin's own registry and task logs. */
export function dataRoot() {
  return process.env.HBX_DATA_ROOT || join(dshHome(), 'hbx')
}

/** HBuilderX user data directory used when an install declares none. */
export function defaultDataDir() {
  return process.env.HBUILDERX_CLI_APPDATA_DIR || join(homedir(), '.local/share/HBuilder X')
}

/** Candidate install roots for first-run detection, most specific first. */
export function installCandidates() {
  return [
    process.env.HBX_INSTALL_ROOT,
    join(homedir(), 'dev/hbx-linux/HBuilderX'),
    join(homedir(), '.local/opt/hbx/HBuilderX'),
  ].filter((value) => typeof value === 'string' && value.length > 0)
}

/** Environment every CLI child needs: Qt display, bundled OpenSSL, and install/data identity. */
export function cliEnv(install, dataDir) {
  const env = {
    DISPLAY: process.env.DISPLAY || ':0',
    XAUTHORITY: process.env.XAUTHORITY || join(homedir(), '.Xauthority'),
  }
  if (install?.root) env.HBUILDERX_CLI_APP_DIR = install.root
  // Qt 5.12 loads OpenSSL 1.1 with dlopen, and $ORIGIN in RUNPATH does not apply
  // to dlopen. Without the bundled libs first, HTTPS handshakes use OpenSSL 3
  // and fail with QNetworkReply::SslHandshakeFailedError.
  const libraryPath = [install?.root, ...String(process.env.LD_LIBRARY_PATH || '').split(':')].filter(Boolean)
  if (libraryPath.length > 0) env.LD_LIBRARY_PATH = [...new Set(libraryPath)].join(':')
  if (dataDir) env.HBUILDERX_CLI_APPDATA_DIR = dataDir
  return env
}
