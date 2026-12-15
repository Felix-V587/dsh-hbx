/**
 * Client half of the dsh-hbx bundle.
 *
 * Registers a sidebar entry and a main panel. All data comes from the host's
 * `api/hbx-desktop/*` routes; the paths stay document-relative so the panel
 * also works when the harness is served from a sub-path.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-hbx',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const API = 'api/hbx-desktop'

    const colors = {
      bg: 'var(--dsw-alias-bg-base, #ffffff)',
      layer: 'var(--dsw-alias-bg-layer-1, #f6f7f9)',
      layer2: 'var(--dsw-alias-bg-layer-2, #eceef2)',
      border: 'var(--dsw-alias-border-l1, #d8dbe0)',
      text: 'var(--dsw-alias-label-primary, #1f2328)',
      muted: 'var(--dsw-alias-label-secondary, #5b636d)',
      brand: 'var(--dsw-alias-brand-primary, #1f6feb)',
      ok: 'var(--dsw-alias-state-success-primary, #1a7f37)',
      warn: 'var(--dsw-alias-state-warn-primary, #9a6700)',
      error: 'var(--dsw-alias-state-error-primary, #cf222e)',
      idle: 'var(--dsw-alias-state-idle-primary, #8c959f)',
    }

    const mono = 'ui-monospace, SFMono-Regular, Menlo, monospace'

    function HbxIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, style: { display: 'block' } },
        h('path', {
          d: 'M3.2 2.4h2.6v4.5h4.4V2.4h2.6v11.2h-2.6V9.4H5.8v4.2H3.2z',
          fill: 'currentColor',
        }),
      )
    }

    function Dot({ color }) {
      return h('span', {
        'aria-hidden': true,
        style: { display: 'inline-block', width: 8, height: 8, borderRadius: 999, background: color, marginRight: 8, flex: '0 0 auto' },
      })
    }

    function Button({ children, onClick, disabled, tone }) {
      const accent = tone === 'primary' ? colors.brand : tone === 'danger' ? colors.error : colors.border
      return h(
        'button',
        {
          type: 'button',
          onClick,
          disabled,
          style: {
            flex: '0 0 auto',
            padding: '5px 11px',
            borderRadius: 7,
            border: `1px solid ${accent}`,
            background: 'transparent',
            color: tone === 'primary' ? colors.brand : tone === 'danger' ? colors.error : colors.text,
            fontSize: 12,
            cursor: disabled ? 'default' : 'pointer',
            opacity: disabled ? 0.5 : 1,
          },
        },
        children,
      )
    }

    function Card({ title, children, wide, action }) {
      return h(
        'section',
        {
          style: {
            background: colors.layer,
            border: `1px solid ${colors.border}`,
            borderRadius: 12,
            padding: '16px 18px',
            minWidth: 0,
            gridColumn: wide ? '1 / -1' : 'auto',
          },
        },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 } },
          h('h2', { style: { margin: 0, fontSize: 13, fontWeight: 600, color: colors.muted, letterSpacing: 0.2 } }, title),
          action,
        ),
        children,
      )
    }

    function Row({ label, value, color, monoFont }) {
      return h(
        'div',
        { style: { display: 'flex', gap: 12, alignItems: 'baseline', padding: '3px 0', minWidth: 0 } },
        h('span', { style: { width: 84, flex: '0 0 auto', color: colors.muted, fontSize: 12 } }, label),
        h(
          'span',
          {
            title: typeof value === 'string' ? value : undefined,
            style: {
              color: color || colors.text,
              fontSize: 13,
              fontFamily: monoFont ? mono : 'inherit',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            },
          },
          value,
        ),
      )
    }

    function Empty({ title, detail }) {
      return h(
        'div',
        { style: { padding: '14px 2px', color: colors.muted } },
        h('div', { style: { fontSize: 13, color: colors.text, marginBottom: 4 } }, title),
        h('div', { style: { fontSize: 12, lineHeight: 1.6 } }, detail),
      )
    }

    const PHASES = {
      checking: '检查更新',
      downloading: '下载中',
      extracting: '解压中',
      stopping: '停止服务',
      swapping: '替换文件',
      'restoring-plugins': '恢复插件',
      starting: '启动校验',
      pruning: '清理备份',
      'rolling-back': '回滚中',
    }

    function ProgressBar({ received, total }) {
      const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : null
      const bytes = (value) => {
        if (!Number.isFinite(value) || value <= 0) return '0 B'
        const units = ['B', 'KB', 'MB', 'GB']
        let size = value
        let unit = 0
        while (size >= 1024 && unit < units.length - 1) {
          size /= 1024
          unit += 1
        }
        return `${size >= 10 || unit === 0 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`
      }
      return h(
        'div',
        { style: { marginTop: 10 } },
        h(
          'div',
          { style: { height: 6, borderRadius: 999, background: colors.layer2, overflow: 'hidden' } },
          h('div', {
            style: {
              height: '100%',
              width: percent === null ? '35%' : `${percent}%`,
              background: colors.brand,
              transition: 'width 300ms ease',
            },
          }),
        ),
        h(
          'div',
          { style: { marginTop: 5, fontSize: 11, color: colors.muted } },
          percent === null ? '进行中…' : `${percent}% · ${bytes(received)} / ${bytes(total)}`,
        ),
      )
    }

    function InstallRow({ install, busy, onActivate, onRefresh }) {
      return h(
        'div',
        {
          style: {
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            padding: '10px 12px',
            borderRadius: 10,
            border: `1px solid ${install.active ? colors.brand : colors.border}`,
            background: install.active ? 'color-mix(in srgb, ' + colors.brand + ' 7%, transparent)' : 'transparent',
            marginBottom: 8,
          },
        },
        h(
          'div',
          { style: { flex: '1 1 auto', minWidth: 0 } },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 } },
            h('span', { style: { fontSize: 13, fontWeight: 600, color: colors.text } }, install.version || '版本未知'),
            install.active && h('span', { style: { fontSize: 11, color: colors.brand, border: `1px solid ${colors.brand}`, borderRadius: 999, padding: '0 6px' } }, '在用'),
            h('span', { style: { fontSize: 11, color: colors.muted } }, install.channel || 'release'),
          ),
          h(
            'div',
            { title: install.root, style: { fontSize: 12, color: colors.muted, fontFamily: mono, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
            install.root,
          ),
        ),
        h(
          'div',
          { style: { display: 'flex', gap: 6 } },
          !install.active && h(Button, { onClick: () => onActivate(install), disabled: busy }, '启用'),
          h(Button, { onClick: () => onRefresh(install), disabled: busy }, busy === 'refresh' ? '刷新中…' : '刷新版本'),
        ),
      )
    }

    function Overview() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState('')
      const [draftPath, setDraftPath] = useState('')
      const [projects, setProjects] = useState([])
      const [projectPath, setProjectPath] = useState('')
      const [runTaskId, setRunTaskId] = useState('')
      const [runLog, setRunLog] = useState([])
      const [devices, setDevices] = useState([])
      const [devicesError, setDevicesError] = useState('')
      const [devLogId, setDevLogId] = useState('')
      const [devLog, setDevLog] = useState([])
      const [shot, setShot] = useState('')
      const [packTaskId, setPackTaskId] = useState('')
      const [packLog, setPackLog] = useState([])
      const [packStatus, setPackStatus] = useState(null)
      const [packPlatform, setPackPlatform] = useState('android')
      const [marketId, setMarketId] = useState('')
      const [marketUrl, setMarketUrl] = useState('')
      const [marketPlugins, setMarketPlugins] = useState([])
      const [marketInfo, setMarketInfo] = useState(null)
      const logRef = useRef(null)
      const devLogRef = useRef(null)
      const packLogRef = useRef(null)

      const applyState = (body) => {
        if (body && body.state) setState(body.state)
      }

      const load = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const response = await fetch(`${API}/state`, { headers: { accept: 'application/json' }, credentials: 'same-origin' })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const body = await response.json()
          if (!body.ok) throw new Error(body.error || '状态不可用')
          setState(body)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setLoading(false)
        }
      }, [])

      const post = useCallback(
        async (path, body, label) => {
          setBusy(label)
          setError('')
          try {
            const response = await fetch(`${API}/${path}`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body || {}),
            })
            const payload = await response.json().catch(() => ({}))
            if (!response.ok || !payload.ok) throw new Error(payload.error || `HTTP ${response.status}`)
            applyState(payload)
            if (payload.state?.runTaskId !== undefined) setRunTaskId(payload.state.runTaskId || '')
            if (!payload.state) await load()
            return payload
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
            return null
          } finally {
            setBusy('')
          }
        },
        [load],
      )

      useEffect(() => {
        load()
      }, [load])

      const fetchProjects = useCallback(async () => {
        try {
          const response = await fetch(`${API}/projects`, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          const payload = await response.json().catch(() => ({}))
          if (response.ok && payload.ok) setProjects(payload.projects || [])
        } catch {
          /* the panel still works without the project list */
        }
      }, [])

      useEffect(() => {
        if (state?.activeResolvedId) fetchProjects()
      }, [state?.activeResolvedId, fetchProjects])

      const fetchDevices = useCallback(async () => {
        setDevicesError('')
        try {
          const response = await fetch(`${API}/devices?platform=android`, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => ({}))
          if (!response.ok || !payload.ok) throw new Error(payload.error || `HTTP ${response.status}`)
          setDevices(payload.devices || [])
        } catch (cause) {
          setDevices([])
          setDevicesError(cause instanceof Error ? cause.message : String(cause))
        }
      }, [])

      useEffect(() => {
        if (state?.activeResolvedId) fetchDevices()
      }, [state?.activeResolvedId, fetchDevices])

      const fetchPlugins = useCallback(async () => {
        try {
          const response = await fetch(`${API}/market/plugins`, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => ({}))
          if (response.ok && payload.ok) setMarketPlugins(payload.plugins || [])
        } catch {
          /* the market card still works without the listing */
        }
      }, [])

      useEffect(() => {
        if (state?.activeResolvedId) fetchPlugins()
      }, [state?.activeResolvedId, fetchPlugins])

      useEffect(() => {
        if (!runTaskId) return undefined
        setRunLog([])
        const source = new EventSource(`${API}/stream?taskId=${encodeURIComponent(runTaskId)}`)
        source.addEventListener('line', (event) => {
          try {
            const entry = JSON.parse(event.data)
            setRunLog((previous) => [...previous.slice(-999), entry.line])
          } catch {
            /* ignore malformed frames */
          }
        })
        source.addEventListener('end', () => {
          source.close()
          load()
        })
        return () => source.close()
      }, [runTaskId, load])

      useEffect(() => {
        if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
      }, [runLog])

      useEffect(() => {
        if (!devLogId) return undefined
        const source = new EventSource(`${API}/stream?taskId=${encodeURIComponent(devLogId)}`)
        source.addEventListener('line', (event) => {
          try {
            const entry = JSON.parse(event.data)
            setDevLog((previous) => [...previous.slice(-1999), entry.line])
          } catch {
            /* ignore malformed frames */
          }
        })
        source.addEventListener('end', () => {
          source.close()
          load()
        })
        return () => source.close()
      }, [devLogId, load])

      useEffect(() => {
        if (devLogRef.current) devLogRef.current.scrollTop = devLogRef.current.scrollHeight
      }, [devLog])

      useEffect(() => {
        const running = state?.update?.status === 'running' || state?.installTask?.status === 'running'
        if (!running) return undefined
        const timer = setInterval(load, 1500)
        return () => clearInterval(timer)
      }, [state?.update?.status, state?.installTask?.status, load])

      const installs = state?.installs ?? []
      const detected = state?.detected
      const service = state?.service
      const account = state?.account
      const update = state?.update
      const installTask = state?.installTask
      const check = state?.lastCheck
      const activeInstall = installs.find((item) => item.active)
      const runTask = (state?.tasks || []).find((item) => item.id === runTaskId) || null
      const runActive = runTask?.status === 'running'
      const devLogTask = (state?.tasks || []).find((item) => item.id === devLogId) || null
      const selectedProject = projectPath.trim() || projects.find((project) => project.path)?.path || ''

      useEffect(() => {
        if (!packTaskId) return undefined
        setPackLog([])
        const source = new EventSource(`${API}/stream?taskId=${encodeURIComponent(packTaskId)}`)
        source.addEventListener('line', (event) => {
          try {
            const entry = JSON.parse(event.data)
            setPackLog((previous) => [...previous.slice(-1999), entry.line])
          } catch {
            /* ignore malformed frames */
          }
        })
        source.addEventListener('end', () => {
          source.close()
          load()
          fetchPlugins()
        })
        return () => source.close()
      }, [packTaskId, load, fetchPlugins])

      useEffect(() => {
        if (packLogRef.current) packLogRef.current.scrollTop = packLogRef.current.scrollHeight
      }, [packLog])

      useEffect(() => {
        if (!state?.packTaskId || !selectedProject) return undefined
        const timer = setInterval(async () => {
          try {
            const response = await fetch(`${API}/pack/status?project=${encodeURIComponent(selectedProject)}`, {
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            })
            const payload = await response.json().catch(() => ({}))
            if (response.ok && payload.ok) setPackStatus(payload.status)
          } catch {
            /* a transient status failure must not break the page */
          }
        }, 3000)
        return () => clearInterval(timer)
      }, [state?.packTaskId, selectedProject])

      const addPath = () => {
        const root = draftPath.trim() || detected?.root || ''
        if (!root) {
          setError('请输入安装目录的绝对路径')
          return
        }
        post('installs/add', { root }, 'add').then(() => setDraftPath(''))
      }

      const runProject = (path, platform) => {
        const project = (path || projectPath).trim()
        if (!project) {
          setError('请先选择项目，或在输入框填写项目绝对路径')
          return
        }
        setRunLog([])
        post('run/start', { project, platform }, 'run')
      }

      const publishWeb = () => {
        if (!selectedProject) {
          setError('请先选择项目，或在输入框填写项目绝对路径')
          return
        }
        setPackLog([])
        setPackStatus(null)
        post('publish/web', { project: selectedProject }, 'publish').then((payload) =>
          setPackTaskId(payload?.result?.task?.id || ''),
        )
      }

      const startPack = () => {
        if (!selectedProject) {
          setError('请先选择项目，或在输入框填写项目绝对路径')
          return
        }
        setPackLog([])
        setPackStatus(null)
        post('pack/start', { project: selectedProject, platform: packPlatform.trim() || 'android' }, 'pack').then(
          (payload) => setPackTaskId(payload?.result?.task?.id || ''),
        )
      }

      const cancelPack = () => {
        if (!selectedProject) return
        const platform = /ios/i.test(packPlatform) ? 'app-ios' : 'app-android'
        post('pack/cancel', { project: selectedProject, platform }, 'packcancel')
      }

      const installMarketPlugin = () => {
        const id = marketId.trim()
        if (!id) {
          setError('请输入插件 id')
          return
        }
        setPackLog([])
        post('market/install', { id, url: marketUrl.trim() }, 'marketinstall').then((payload) => {
          setPackTaskId(payload?.result?.task?.id || '')
          setMarketInfo(null)
        })
      }

      const uninstallMarketPlugin = (id) => {
        post('market/uninstall', { id }, 'uninstall').then((payload) => {
          if (payload) fetchPlugins()
        })
      }

      return h(
        'div',
        {
          style: {
            height: '100%',
            overflow: 'auto',
            background: colors.bg,
            color: colors.text,
            padding: '24px 28px 40px',
            boxSizing: 'border-box',
          },
        },
        h(
          'header',
          { style: { display: 'flex', alignItems: 'flex-start', gap: 16, marginBottom: 20 } },
          h(
            'div',
            { style: { flex: '1 1 auto', minWidth: 0 } },
            h('h1', { style: { margin: 0, fontSize: 20, fontWeight: 650, letterSpacing: 0.2 } }, 'HBuilderX'),
            h('p', { style: { margin: '4px 0 0', fontSize: 13, color: colors.muted } }, 'Linux CLI 工作台 · M2（命令台 + 运行）'),
          ),
          h(Button, { onClick: load, disabled: loading || Boolean(busy), tone: 'primary' }, loading ? '检测中…' : '重新检测'),
        ),
        error &&
          h(
            'div',
            {
              role: 'alert',
              style: { marginBottom: 16, padding: '10px 14px', borderRadius: 10, border: `1px solid ${colors.error}`, color: colors.error, fontSize: 13 },
            },
            error,
          ),
        !state && !error
          ? h('div', { style: { color: colors.muted, fontSize: 13 } }, '正在读取…')
          : state &&
              h(
                'div',
                { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 } },
                h(
                  Card,
                  { title: '安装', wide: true },
                  installs.length === 0
                    ? h(Empty, {
                        title: '还没有登记安装',
                        detail: detected ? `检测到 ${detected.root}，可直接登记。` : '把 HBuilderX 放到 ~/.local/opt/hbx/HBuilderX，或用下方输入框指定任意绝对路径。',
                      })
                    : installs.map((install) =>
                        h(InstallRow, {
                          key: install.id,
                          install,
                          busy,
                          onActivate: (item) => post('installs/activate', { id: item.id }, 'activate'),
                          onRefresh: (item) => post('installs/refresh', { id: item.id }, 'refresh'),
                        }),
                      ),
                  detected &&
                    !installs.some((item) => item.root === detected.root) &&
                    h(
                      'div',
                      { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, fontSize: 12, color: colors.muted } },
                      h('span', { style: { flex: '1 1 auto' } }, `未登记：${detected.root}（${detected.version || '版本未知'}）`),
                      h(Button, { onClick: () => post('installs/add', { root: detected.root }, 'add'), disabled: Boolean(busy), tone: 'primary' }, '登记'),
                    ),
                  h(
                    'div',
                    { style: { display: 'flex', gap: 8, marginTop: 12 } },
                    h('input', {
                      value: draftPath,
                      onChange: (event) => setDraftPath(event.target.value),
                      placeholder: '安装目录绝对路径，例如 /home/you/.local/opt/hbx/HBuilderX',
                      'aria-label': '安装目录',
                      style: {
                        flex: '1 1 auto',
                        minWidth: 0,
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: `1px solid ${colors.border}`,
                        background: colors.bg,
                        color: colors.text,
                        fontSize: 12,
                        fontFamily: mono,
                      },
                    }),
                    h(Button, { onClick: addPath, disabled: Boolean(busy) }, busy === 'add' ? '添加中…' : '添加目录'),
                    h(
                      Button,
                      {
                        onClick: () => {
                          const root = draftPath.trim()
                          if (!root) {
                            setError('请输入目标安装目录的绝对路径')
                            return
                          }
                          post('installs/create', { root }, 'install')
                        },
                        disabled: Boolean(busy) || installTask?.status === 'running',
                        tone: 'primary',
                      },
                      installTask?.status === 'running' ? '安装中…' : '下载安装到此目录',
                    ),
                  ),
                  installTask &&
                    h(
                      'div',
                      {
                        style: {
                          marginTop: 10,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: colors.layer2,
                          fontSize: 12,
                          color: installTask.status === 'failed' ? colors.error : colors.muted,
                        },
                      },
                      installTask.status === 'running'
                        ? `正在${PHASES[installTask.phase] || installTask.phase} → ${installTask.root}`
                        : installTask.status === 'succeeded'
                          ? `安装完成：${installTask.version}（${installTask.root}）`
                          : installTask.status === 'cancelled'
                            ? '已取消安装'
                            : `安装失败：${installTask.error || '原因未知'}`,
                      installTask.status === 'running' && h(ProgressBar, { received: installTask.received, total: installTask.total }),
                    ),
                ),
                h(
                  Card,
                  { title: '更新' },
                  !state.activeResolvedId
                    ? h(Empty, { title: '未选择安装', detail: '启用一个安装后即可检查与执行更新。' })
                    : h(
                        React.Fragment,
                        null,
                        h(Row, { label: '当前', value: activeInstall?.version || '未知' }),
                        check
                          ? h(Row, {
                              label: '远端',
                              value: `${check.latest}（${check.channel === 'alpha' ? 'alpha' : '正式版'}）`,
                              color: check.upToDate ? colors.ok : colors.warn,
                            })
                          : h(Row, { label: '远端', value: '尚未检查' }),
                        check?.upToDate &&
                          h(
                            'div',
                            { style: { display: 'flex', alignItems: 'center', marginTop: 6, fontSize: 12, color: colors.ok } },
                            h(Dot, { color: colors.ok }),
                            '已是最新版本',
                          ),
                        update &&
                          h(
                            'div',
                            { style: { marginTop: 8, fontSize: 12, color: update.status === 'failed' ? colors.error : colors.muted } },
                            update.status === 'running'
                              ? `正在${PHASES[update.phase] || update.phase}${update.version ? ` → ${update.version}` : ''}`
                              : update.status === 'succeeded'
                                ? `更新完成：${update.from || '?'} → ${update.version}`
                                : update.status === 'up-to-date'
                                  ? '已是最新版本'
                                  : update.status === 'cancelled'
                                    ? '已取消更新'
                                    : `更新失败：${update.error || '原因未知'}`,
                          ),
                        update?.status === 'running' && h(ProgressBar, { received: update.received, total: update.total }),
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' } },
                          h(
                            Button,
                            {
                              onClick: () => post('update/check', { channel: check?.channel || 'release' }, 'check'),
                              disabled: Boolean(busy) || update?.status === 'running',
                              tone: 'primary',
                            },
                            busy === 'check' ? '检查中…' : '检查更新',
                          ),
                          check &&
                            !check.upToDate &&
                            h(
                              Button,
                              {
                                onClick: () => post('update/start', { channel: check.channel || 'release' }, 'update'),
                                disabled: Boolean(busy) || update?.status === 'running',
                                tone: 'primary',
                              },
                              `更新到 ${check.latest}`,
                            ),
                          update?.status === 'running' &&
                            h(
                              Button,
                              { onClick: () => post('update/cancel', {}, 'cancel'), disabled: busy === 'cancel', tone: 'danger' },
                              '取消更新',
                            ),
                        ),
                      ),
                ),
                h(
                  Card,
                  { title: '项目与运行', wide: true },
                  h(
                    'div',
                    { style: { display: 'flex', gap: 8, marginBottom: 12 } },
                    h('input', {
                      value: projectPath,
                      onChange: (event) => setProjectPath(event.target.value),
                      placeholder: '项目绝对路径，例如 /home/you/projects/my-app',
                      'aria-label': '项目路径',
                      style: {
                        flex: '1 1 auto',
                        minWidth: 0,
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: `1px solid ${colors.border}`,
                        background: colors.bg,
                        color: colors.text,
                        fontSize: 12,
                        fontFamily: mono,
                      },
                    }),
                    h(
                      Button,
                      {
                        onClick: () => post('projects/open', { path: projectPath.trim() }, 'open').then(fetchProjects),
                        disabled: Boolean(busy) || !projectPath.trim(),
                      },
                      busy === 'open' ? '导入中…' : '导入项目',
                    ),
                  ),
                  projects.length === 0
                    ? h(Empty, {
                        title: '还没有可显示的项目',
                        detail: '在 HBuilderX 中导入过项目后点「重新检测」，或直接输入绝对路径后点「导入项目」。',
                      })
                    : projects.map((project) =>
                        h(
                          'div',
                          {
                            key: `${project.index}-${project.name}`,
                            style: {
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              padding: '8px 10px',
                              border: `1px solid ${colors.border}`,
                              borderRadius: 9,
                              marginBottom: 6,
                            },
                          },
                          h(
                            'div',
                            { style: { flex: '1 1 auto', minWidth: 0 } },
                            h('div', { style: { fontSize: 13, fontWeight: 600 } }, `${project.name} · ${project.type}`),
                            h(
                              'div',
                              {
                                title: project.path,
                                style: {
                                  fontSize: 11,
                                  color: colors.muted,
                                  fontFamily: mono,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                },
                              },
                              project.path || '路径未知，请在下方输入绝对路径',
                            ),
                          ),
                          h(
                            Button,
                            { onClick: () => runProject(project.path, 'web'), disabled: !project.path || Boolean(busy) || runActive },
                            '运行 Web',
                          ),
                          h(
                            Button,
                            { onClick: () => runProject(project.path, 'app-android'), disabled: !project.path || Boolean(busy) || runActive },
                            '运行 Android',
                          ),
                        ),
                      ),
                  (runTask || runLog.length > 0) &&
                    h(
                      'div',
                      { style: { marginTop: 12 } },
                      h(
                        'div',
                        { style: { fontSize: 12, marginBottom: 6, color: runTask?.status === 'failed' ? colors.error : colors.muted } },
                        runTask
                          ? `${runTask.meta?.platform === 'app-android' ? 'Android' : 'Web'} · ${runTask.status}${runTask.receipt?.reason ? ` · ${runTask.receipt.reason}` : ''}`
                          : '运行日志',
                      ),
                      h(
                        'pre',
                        {
                          ref: logRef,
                          style: {
                            margin: 0,
                            maxHeight: 220,
                            overflow: 'auto',
                            background: colors.layer2,
                            borderRadius: 8,
                            padding: '10px 12px',
                            fontSize: 11,
                            fontFamily: mono,
                            whiteSpace: 'pre-wrap',
                            color: colors.text,
                          },
                        },
                        runLog.join('\n') || '等待输出…',
                      ),
                      h(
                        'div',
                        { style: { display: 'flex', gap: 8, marginTop: 8 } },
                        runActive &&
                          h(
                            Button,
                            { onClick: () => post('run/stop', {}, 'stoprun'), disabled: busy === 'stoprun', tone: 'danger' },
                            '停止运行',
                          ),
                        h(Button, { onClick: () => setRunLog([]), disabled: runActive }, '清空日志'),
                      ),
                    ),
                ),
                h(
                  Card,
                  { title: '设备与调试', wide: true },
                  !state.activeResolvedId
                    ? h(Empty, { title: '未选择安装', detail: '启用安装后才能调用设备调试。' })
                    : h(
                        React.Fragment,
                        null,
                        h(
                          'div',
                          { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 } },
                          h(Button, { onClick: fetchDevices, disabled: Boolean(busy) }, '刷新 Android 设备'),
                          devices.length > 0 && h('span', { style: { fontSize: 12, color: colors.muted } }, `${devices.length} 台`),
                        ),
                        devicesError && h('div', { style: { color: colors.error, fontSize: 12, marginBottom: 8 } }, devicesError),
                        devices.length === 0
                          ? h(Empty, {
                              title: '未检测到设备',
                              detail: 'USB 连接 Android 设备并开启 USB 调试后点刷新；未连接时仍可在 HBuilderX 标准真机运行中调试。',
                            })
                          : devices.map((device) =>
                              h(
                                'div',
                                {
                                  key: device.id || device.name,
                                  style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '8px 10px',
                                    border: `1px solid ${colors.border}`,
                                    borderRadius: 9,
                                    marginBottom: 6,
                                  },
                                },
                                h(
                                  'div',
                                  { style: { flex: '1 1 auto', minWidth: 0 } },
                                  h('div', { style: { fontSize: 13, fontWeight: 600 } }, device.name || device.id),
                                  h(
                                    'div',
                                    { style: { fontSize: 11, color: colors.muted, fontFamily: mono, overflow: 'hidden', textOverflow: 'ellipsis' } },
                                    device.id || '',
                                  ),
                                ),
                                h(
                                  Button,
                                  {
                                    onClick: () =>
                                      post(
                                        'devices/screenshot',
                                        { project: selectedProject, platform: 'app-android', deviceId: device.id, fullPage: true },
                                        'shot',
                                      ).then((payload) => {
                                        const info = payload?.result
                                        if (info?.ok && info.name) setShot(info.name)
                                        else if (info && !info.ok) setError(info.receipt?.reason || '截图失败')
                                      }),
                                    disabled: Boolean(busy) || !selectedProject,
                                    tone: 'primary',
                                  },
                                  busy === 'shot' ? '截图中…' : '截图',
                                ),
                                h(
                                  Button,
                                  {
                                    onClick: () =>
                                      post(
                                        'devices/restart',
                                        { project: selectedProject, deviceId: device.id },
                                        'restart',
                                      ),
                                    disabled: Boolean(busy) || !selectedProject,
                                  },
                                  busy === 'restart' ? '重启中…' : '重启 App',
                                ),
                              ),
                            ),
                        shot &&
                          h(
                            'div',
                            { style: { marginTop: 12 } },
                            h('div', { style: { fontSize: 12, color: colors.muted, marginBottom: 6 } }, '最近截图'),
                            h('img', {
                              src: `${API}/screenshot?name=${encodeURIComponent(shot)}`,
                              alt: '设备截图',
                              style: { maxWidth: '100%', borderRadius: 8, border: `1px solid ${colors.border}` },
                            }),
                          ),
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' } },
                          h(
                            Button,
                            {
                              onClick: () => {
                                if (!selectedProject) {
                                  setError('请先在项目区输入项目绝对路径')
                                  return
                                }
                                post(
                                  'log/start',
                                  { project: selectedProject, platform: 'app-android', deviceId: devices[0]?.id },
                                  'devlog',
                                ).then((payload) => {
                                  const id = payload?.result?.task?.id
                                  if (id) {
                                    setDevLog([])
                                    setDevLogId(id)
                                  }
                                })
                              },
                              disabled: Boolean(busy) || !selectedProject || devLogTask?.status === 'running',
                              tone: 'primary',
                            },
                            '跟随 Android 日志',
                          ),
                          devLogTask?.status === 'running' &&
                            h(
                              Button,
                              {
                                onClick: () => post('log/stop', {}, 'devlogstop').then(() => setDevLogId('')),
                                disabled: busy === 'devlogstop',
                                tone: 'danger',
                              },
                              '停止跟随',
                            ),
                          devLogTask && h('span', { style: { fontSize: 11, color: colors.muted } }, devLogTask.status),
                        ),
                        devLog.length > 0 &&
                          h(
                            'pre',
                            {
                              ref: devLogRef,
                              style: {
                                margin: '10px 0 0',
                                maxHeight: 220,
                                overflow: 'auto',
                                background: colors.layer2,
                                borderRadius: 8,
                                padding: '10px 12px',
                                fontSize: 11,
                                fontFamily: mono,
                                whiteSpace: 'pre-wrap',
                                color: colors.text,
                              },
                            },
                            devLog.join('\n'),
                          ),
                      ),
                ),
                h(
                  Card,
                  { title: 'H5 发行 / 云打包 / 插件市场', wide: true },
                  !state.activeResolvedId
                    ? h(Empty, { title: '未选择安装', detail: '启用安装后才能发行与打包。' })
                    : h(
                        React.Fragment,
                        null,
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' } },
                          h(
                            Button,
                            { onClick: publishWeb, disabled: Boolean(busy) || !selectedProject },
                            busy === 'publish' ? '发行中…' : '发行 H5',
                          ),
                          h(
                            'span',
                            { style: { fontSize: 11, color: colors.muted, overflow: 'hidden', textOverflow: 'ellipsis' } },
                            selectedProject || '未选择项目',
                          ),
                        ),
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' } },
                          h('input', {
                            value: packPlatform,
                            onChange: (event) => setPackPlatform(event.target.value),
                            placeholder: 'android / ios / android,ios',
                            'aria-label': '目标平台',
                            style: {
                              width: 200,
                              padding: '7px 10px',
                              borderRadius: 8,
                              border: `1px solid ${colors.border}`,
                              background: colors.bg,
                              color: colors.text,
                              fontSize: 12,
                              fontFamily: mono,
                            },
                          }),
                          h(Button, { onClick: startPack, disabled: Boolean(busy) || !selectedProject }, busy === 'pack' ? '提交中…' : '云打包'),
                          h(Button, { onClick: cancelPack, disabled: Boolean(busy) }, '取消云端打包'),
                          packStatus &&
                            h(
                              'span',
                              { style: { fontSize: 11, color: packStatus.failed ? colors.error : colors.muted } },
                              `${packStatus.stage || '—'}${packStatus.message ? ` · ${packStatus.message}` : ''}`,
                            ),
                        ),
                        packLog.length > 0 &&
                          h(
                            'pre',
                            {
                              ref: packLogRef,
                              style: {
                                margin: '8px 0 0',
                                maxHeight: 200,
                                overflow: 'auto',
                                background: colors.layer2,
                                borderRadius: 8,
                                padding: '10px 12px',
                                fontSize: 11,
                                fontFamily: mono,
                                whiteSpace: 'pre-wrap',
                                color: colors.text,
                              },
                            },
                            packLog.join('\n'),
                          ),
                        h('div', { style: { height: 1, background: colors.border, margin: '14px 0' } }),
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' } },
                          h('input', {
                            value: marketId,
                            onChange: (event) => setMarketId(event.target.value),
                            placeholder: '插件 id，例如 compile-typescript',
                            'aria-label': '插件 id',
                            style: {
                              flex: '1 1 220px',
                              minWidth: 0,
                              padding: '7px 10px',
                              borderRadius: 8,
                              border: `1px solid ${colors.border}`,
                              background: colors.bg,
                              color: colors.text,
                              fontSize: 12,
                              fontFamily: mono,
                            },
                          }),
                          h(
                            Button,
                            {
                              onClick: () =>
                                post('market/info', { id: marketId.trim() }, 'info').then((payload) => {
                                  if (payload) setMarketInfo(payload.plugin || null)
                                }),
                              disabled: Boolean(busy) || !marketId.trim(),
                            },
                            '查询',
                          ),
                          h(
                            Button,
                            { onClick: installMarketPlugin, disabled: Boolean(busy) || !marketId.trim(), tone: 'primary' },
                            busy === 'marketinstall' ? '安装中…' : '安装 / 更新',
                          ),
                        ),
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 } },
                          h('input', {
                            value: marketUrl,
                            onChange: (event) => setMarketUrl(event.target.value),
                            placeholder: '可选：插件 zip 的 https 地址（市场下载需登录 DCloud 账号时使用）',
                            'aria-label': '插件包地址',
                            style: {
                              flex: '1 1 auto',
                              minWidth: 0,
                              padding: '7px 10px',
                              borderRadius: 8,
                              border: `1px solid ${colors.border}`,
                              background: colors.bg,
                              color: colors.text,
                              fontSize: 12,
                              fontFamily: mono,
                            },
                          }),
                        ),
                        marketInfo &&
                          h(
                            'div',
                            { style: { fontSize: 12, color: colors.muted, marginBottom: 8, fontFamily: mono } },
                            `${marketInfo.id}${marketInfo.version ? ` · v${marketInfo.version}` : ''}`,
                          ),
                        marketPlugins.length === 0
                          ? h(Empty, {
                              title: '未读取到已安装插件',
                              detail: '安装目录 plugins/ 下没有可识别的插件；可在上方按 id 安装市场插件。',
                            })
                          : marketPlugins.map((plugin) =>
                              h(
                                'div',
                                {
                                  key: plugin.id,
                                  style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    padding: '8px 10px',
                                    border: `1px solid ${colors.border}`,
                                    borderRadius: 9,
                                    marginBottom: 6,
                                  },
                                },
                                h(
                                  'div',
                                  { style: { flex: '1 1 auto', minWidth: 0 } },
                                  h('div', { style: { fontSize: 13, fontWeight: 600 } }, plugin.name || plugin.id),
                                  h(
                                    'div',
                                    { style: { fontSize: 11, color: colors.muted, fontFamily: mono } },
                                    `${plugin.id} · ${plugin.version || '版本未知'}`,
                                  ),
                                ),
                                h(
                                  Button,
                                  {
                                    onClick: () => uninstallMarketPlugin(plugin.id),
                                    disabled: Boolean(busy),
                                    tone: 'danger',
                                  },
                                  '卸载',
                                ),
                              ),
                            ),
                      ),
                ),
                h(
                  Card,
                  { title: '服务' },
                  !state.activeResolvedId
                    ? h(Empty, { title: '未选择安装', detail: '登记并启用一个安装后，这里会显示守护进程状态。' })
                    : h(
                        React.Fragment,
                        null,
                        h(
                          'div',
                          { style: { display: 'flex', alignItems: 'center', marginBottom: 10, fontSize: 13 } },
                          h(Dot, { color: service?.running ? colors.ok : service?.stale ? colors.warn : colors.idle }),
                          service?.running ? '运行中' : service?.stale ? '锁残留（服务未运行）' : '未运行',
                        ),
                        h(Row, { label: 'PID', value: service?.pid ? String(service.pid) : '—', monoFont: true }),
                        h(Row, { label: '控制管道', value: service?.ctl || '—', monoFont: true }),
                        h(Row, { label: '锁文件', value: service?.lockPresent ? '存在' : '不存在' }),
                        h(
                          'div',
                          { style: { display: 'flex', gap: 8, marginTop: 12 } },
                          service?.running
                            ? h(Button, { onClick: () => post('service/stop', {}, 'stop'), disabled: Boolean(busy), tone: 'danger' }, busy === 'stop' ? '停止中…' : '停止服务')
                            : h(Button, { onClick: () => post('service/start', {}, 'start'), disabled: Boolean(busy), tone: 'primary' }, busy === 'start' ? '启动中…' : '启动服务'),
                        ),
                      ),
                ),
                h(
                  Card,
                  { title: '账号' },
                  account?.loggedIn
                    ? h(
                        React.Fragment,
                        null,
                        h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: 8, fontSize: 13 } }, h(Dot, { color: colors.ok }), '已登录'),
                        h(Row, { label: '账号', value: account.account }),
                      )
                    : h(Empty, { title: '未登录', detail: '云打包与发行需要登录。' }),
                ),
                h(
                  Card,
                  { title: '自检' },
                  !state.selfCheck
                    ? h(Empty, { title: '暂无自检结果', detail: '刷新后显示各项环境检查。' })
                    : h(
                        React.Fragment,
                        null,
                        h(
                          'div',
                          { style: { marginBottom: 8, fontSize: 13, color: state.selfCheck.status === 'ok' ? colors.ok : state.selfCheck.status === 'fail' ? colors.error : colors.warn } },
                          state.selfCheck.status === 'ok' ? '全部通过' : state.selfCheck.status === 'fail' ? '存在阻塞项' : '存在提醒项',
                        ),
                        ...state.selfCheck.items.map((item) =>
                          h(
                            'div',
                            { key: item.id, style: { display: 'flex', alignItems: 'flex-start', gap: 8, padding: '3px 0', fontSize: 12 } },
                            h(Dot, { color: item.level === 'ok' ? colors.ok : item.level === 'fail' ? colors.error : colors.warn }),
                            h('span', { style: { minWidth: 92, color: colors.muted } }, item.label),
                            h('span', { style: { wordBreak: 'break-all', color: colors.text } }, item.detail),
                          ),
                        ),
                      ),
                ),
                h(
                  Card,
                  { title: '数据目录' },
                  h(Row, { label: '路径', value: state.dataDir, monoFont: true }),
                  h(Row, { label: 'DISPLAY', value: state.host.display || '未设置', monoFont: true }),
                  h(Row, { label: '平台', value: state.host.platform }),
                ),
                h(
                  Card,
                  { title: '能力进度', wide: true },
                  h(
                    'div',
                    { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
                    [
                      ['状态检测', true],
                      ['安装登记 / 切换', true],
                      ['服务启动 / 停止', true],
                      ['下载安装 / 检查更新', true],
                      ['替换 / 回滚 / 备份', true],
                      ['项目列表 / 导入', true],
                      ['运行 Web / Android', true],
                      ['设备列表 / 日志 / 截图 / 重启', true],
                      ['H5 发行 / 云打包', true],
                      ['插件市场安装 / 卸载', true],
                      ['Agent 工具（12 个）', true],
                    ].map(([label, done]) =>
                      h(
                        'span',
                        {
                          key: label,
                          style: {
                            padding: '4px 10px',
                            borderRadius: 999,
                            fontSize: 12,
                            border: `1px solid ${done ? colors.ok : colors.border}`,
                            color: done ? colors.ok : colors.muted,
                          },
                        },
                        `${done ? '✓' : '○'} ${label}`,
                      ),
                    ),
                  ),
                ),
              ),
        h('footer', { style: { marginTop: 18, fontSize: 12, color: colors.muted } }, `插件 ${state?.plugin?.version ?? '—'} · 只读取注册表，不写入安装目录`),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'hbx', order: 90, label: () => 'HBuilderX' }, HbxIcon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'hbx' }, Overview))
      },
    }
  },
})
