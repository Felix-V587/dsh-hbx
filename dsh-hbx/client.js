/**
 * Client half of the dsh-hbx bundle.
 *
 * Registers a sidebar entry, a main panel, and a conversation view tab. All data comes from the host's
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
    const CSS = ".hbx {\n  --hbx-sans: var(--dsh-font-family-text, \"IBM Plex Sans\", \"Segoe UI\", \"PingFang SC\", \"Hiragino Sans GB\", \"Microsoft YaHei\", system-ui, sans-serif);\n  --hbx-mono: var(--dsh-font-family-code, \"JetBrains Mono\", \"SFMono-Regular\", ui-monospace, Menlo, Consolas, \"Liberation Mono\", monospace);\n  --hbx-bg-base: var(--dsw-alias-bg-base, #ffffff);\n  --hbx-bg-raise: var(--dsw-alias-bg-layer-1, #ffffff);\n  --hbx-bg-inset: var(--dsw-alias-bg-layer-2, #f5f6f7);\n  --hbx-line: var(--dsw-alias-border-l1, rgba(0, 0, 0, 0.045));\n  --hbx-line-strong: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.10));\n  --hbx-text: var(--dsw-alias-label-primary, #0f1115);\n  --hbx-text-2: var(--dsw-alias-label-secondary, rgb(97, 102, 107));\n  --hbx-text-3: var(--dsw-alias-label-tertiary, rgb(129, 133, 140));\n  --hbx-brand: var(--dsw-alias-brand-primary, #0f1115);\n  --hbx-primary-ink: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base, #ffffff));\n  --hbx-accent: var(--dsw-alias-state-business-primary, #4176e6);\n  --hbx-ok: var(--dsw-alias-state-success-primary, #22c55e);\n  --hbx-warning: var(--dsw-alias-state-warn-primary, #f59e0b);\n  --hbx-danger: var(--dsw-alias-state-error-primary, #ec1313);\n  --hbx-idle: var(--dsw-alias-state-idle-primary, rgb(162, 164, 166));\n  --hbx-danger-soft: color-mix(in srgb, var(--hbx-danger) 8%, transparent);\n  --hbx-warning-soft: color-mix(in srgb, var(--hbx-warning) 9%, transparent);\n  max-width: 960px;\n  margin: 0 auto;\n  color: var(--hbx-text);\n  font-family: var(--hbx-sans);\n  font-size: 13px;\n  line-height: 1.6;\n  -webkit-font-smoothing: antialiased;\n  text-rendering: optimizeLegibility;\n}\n.hbx, .hbx * { box-sizing: border-box; }\n.hbx [hidden] { display: none !important; }\n.hbx button, .hbx input, .hbx select { font: inherit; color: inherit; }\n.hbx button { cursor: pointer; }\n.hbx svg { display: block; }\n.hbx .mono { font-family: var(--hbx-mono); font-variant-numeric: tabular-nums; }\n\n.hbx.loading-page { padding: 28px 0 48px; }\n.hbx .loading-title { color: var(--hbx-text-2); font-size: 13px; }\n\n.hbx .topbar {\n  display: grid;\n  grid-template-columns: minmax(140px, 200px) minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 20px;\n  padding: 26px 0 18px;\n}\n.hbx .topbar h1 { margin: 0; font-size: 21px; line-height: 1.3; font-weight: 650; letter-spacing: -0.015em; }\n.hbx .topbar-main { min-width: 0; }\n.hbx .topbar-sub { margin: 3px 0 0; color: var(--hbx-text-3); font-size: 12px; overflow-wrap: anywhere; }\n.hbx .status-rail {\n  display: grid;\n  grid-template-columns: repeat(5, minmax(0, 1fr));\n  min-width: 0;\n  border: 1px solid var(--hbx-line);\n  border-radius: 10px;\n  overflow: hidden;\n}\n.hbx .rail-seg {\n  display: block;\n  min-width: 0;\n  padding: 9px 12px 10px;\n  text-align: left;\n  background: transparent;\n  border: 0;\n  border-left: 1px solid var(--hbx-line);\n  transition: background-color 140ms ease;\n}\n.hbx .rail-seg:first-child { border-left: 0; }\n.hbx .rail-seg:hover { background: var(--hbx-bg-inset); }\n.hbx .rail-seg:focus-visible { outline: 2px solid var(--hbx-accent); outline-offset: -2px; }\n.hbx .rail-label { display: block; color: var(--hbx-text-3); font-size: 11px; line-height: 1.4; }\n.hbx .rail-value {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  margin-top: 2px;\n  color: var(--hbx-text);\n  font-size: 12.5px;\n  font-weight: 600;\n  line-height: 1.5;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n.hbx .rail-meta {\n  display: block;\n  margin-top: 1px;\n  color: var(--hbx-text-3);\n  font-size: 11px;\n  line-height: 1.45;\n  white-space: normal;\n  overflow-wrap: anywhere;\n}\n.hbx .type-pill {\n  display: inline-flex;\n  align-items: center;\n  height: 18px;\n  padding: 0 6px;\n  color: var(--hbx-text-2);\n  background: var(--hbx-bg-inset);\n  border-radius: 5px;\n  font-size: 10.5px;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  flex: 0 0 auto;\n}\n\n.hbx .tabs {\n  position: sticky;\n  top: 0;\n  z-index: 20;\n  display: flex;\n  align-items: flex-end;\n  gap: 28px;\n  padding-top: 6px;\n  background: var(--hbx-bg-base);\n  border-bottom: 1px solid var(--hbx-line);\n  overflow-x: auto;\n  scrollbar-width: none;\n}\n.hbx .tabs::-webkit-scrollbar { display: none; }\n.hbx .tab {\n  position: relative;\n  flex: 0 0 auto;\n  display: inline-flex;\n  align-items: center;\n  gap: 7px;\n  height: 38px;\n  padding: 0 2px;\n  color: var(--hbx-text-3);\n  background: transparent;\n  border: 0;\n  font-size: 13px;\n  font-weight: 500;\n}\n.hbx .tab:hover { color: var(--hbx-text); }\n.hbx .tab[aria-selected=\"true\"] { color: var(--hbx-text); font-weight: 600; }\n.hbx .tab[aria-selected=\"true\"]::after {\n  content: \"\";\n  position: absolute;\n  left: 0;\n  right: 0;\n  bottom: -1px;\n  height: 2px;\n  background: var(--hbx-accent);\n  border-radius: 2px 2px 0 0;\n}\n.hbx .tab:focus-visible { outline: 2px solid var(--hbx-accent); outline-offset: -4px; border-radius: 4px; }\n.hbx .tab-count {\n  display: inline-grid;\n  place-items: center;\n  min-width: 17px;\n  height: 17px;\n  padding: 0 5px;\n  color: var(--hbx-text-3);\n  background: var(--hbx-bg-inset);\n  border-radius: 9px;\n  font-size: 10.5px;\n  font-weight: 500;\n  line-height: 1;\n}\n\n.hbx .content { padding-top: 24px; }\n.hbx .section { scroll-margin-top: 56px; }\n.hbx .section + .section { margin-top: 32px; }\n.hbx .section-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px;\n  margin-bottom: 12px;\n}\n.hbx .section-head-actions { display: flex; align-items: center; gap: 10px; }\n.hbx .section-head h2 { margin: 0; font-size: 15px; line-height: 1.45; font-weight: 600; letter-spacing: -0.005em; }\n.hbx .section-note { color: var(--hbx-text-3); font-size: 12px; line-height: 1.5; }\n.hbx .subhead { margin: 20px 0 8px; color: var(--hbx-text-3); font-size: 12px; line-height: 1.5; }\n.hbx .hint { margin: 6px 0 0; color: var(--hbx-text-3); font-size: 12px; line-height: 1.6; }\n.hbx .field-label { display: block; margin-bottom: 5px; color: var(--hbx-text-2); font-size: 12px; line-height: 1.45; }\n.hbx .inline-warning { margin: 6px 0 0; color: var(--hbx-warning); font-size: 12px; line-height: 1.55; }\n.hbx .mono { font-family: var(--hbx-mono); font-variant-numeric: tabular-nums; }\n\n.hbx .btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  height: 34px;\n  padding: 0 12px;\n  color: var(--hbx-text);\n  background: transparent;\n  border: 1px solid var(--hbx-line-strong);\n  border-radius: 8px;\n  font-size: 12px;\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;\n}\n.hbx .btn:hover:not(:disabled) { background: var(--hbx-bg-inset); }\n.hbx .btn:disabled { cursor: not-allowed; opacity: 0.42; }\n.hbx .btn:focus-visible { outline: 2px solid var(--hbx-accent); outline-offset: 2px; }\n.hbx .btn.primary { color: var(--hbx-primary-ink); background: var(--hbx-brand); border-color: var(--hbx-brand); }\n.hbx .btn.primary:hover:not(:disabled) { opacity: 0.86; background: var(--hbx-brand); }\n.hbx .btn.ghost { border-color: transparent; color: var(--hbx-text-2); }\n.hbx .btn.ghost:hover:not(:disabled) { color: var(--hbx-text); background: var(--hbx-bg-inset); }\n.hbx .btn.danger { color: var(--hbx-danger); border-color: color-mix(in srgb, var(--hbx-danger) 32%, transparent); }\n.hbx .btn.danger:hover:not(:disabled) { background: var(--hbx-danger-soft); }\n.hbx .btn.small { height: 28px; padding: 0 9px; border-radius: 7px; font-size: 11.5px; }\n.hbx .btn.block { width: 100%; }\n\n.hbx input[type=\"text\"], .hbx input[type=\"password\"], .hbx select {\n  width: 100%;\n  height: 34px;\n  padding: 0 10px;\n  color: var(--hbx-text);\n  background: var(--hbx-bg-base);\n  border: 1px solid var(--hbx-line-strong);\n  border-radius: 8px;\n  font-size: 12.5px;\n  line-height: normal;\n}\n.hbx input::placeholder { color: var(--hbx-text-3); opacity: 0.85; }\n.hbx input[type=\"text\"]:focus, .hbx input[type=\"password\"]:focus, .hbx select:focus { outline: 2px solid var(--hbx-accent); outline-offset: 1px; border-color: transparent; }\n.hbx select {\n  appearance: none;\n  padding-right: 28px;\n  background-image: linear-gradient(45deg, transparent 50%, var(--hbx-text-3) 50%), linear-gradient(135deg, var(--hbx-text-3) 50%, transparent 50%);\n  background-position: calc(100% - 15px) 50%, calc(100% - 11px) 50%;\n  background-size: 4px 4px, 4px 4px;\n  background-repeat: no-repeat;\n}\n.hbx input[type=\"checkbox\"] { accent-color: var(--hbx-accent); }\n\n.hbx .dot { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: var(--hbx-idle); }\n.hbx .dot.ok { background: var(--hbx-ok); }\n.hbx .dot.warn { background: var(--hbx-warning); }\n.hbx .dot.error { background: var(--hbx-danger); }\n.hbx .dot.idle { background: var(--hbx-idle); }\n.hbx .status-pill {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 22px;\n  padding: 0 8px;\n  background: var(--hbx-bg-inset);\n  border-radius: 6px;\n  color: var(--hbx-text-2);\n  font-size: 11.5px;\n  font-weight: 500;\n  white-space: nowrap;\n}\n.hbx .status-pill.success { color: var(--hbx-ok); background: color-mix(in srgb, var(--hbx-ok) 9%, transparent); }\n.hbx .status-pill.warn { color: var(--hbx-warning); background: var(--hbx-warning-soft); }\n.hbx .status-pill.error { color: var(--hbx-danger); background: var(--hbx-danger-soft); }\n.hbx .status-pill.idle { color: var(--hbx-text-3); }\n\n.hbx .progress { height: 4px; margin-top: 8px; overflow: hidden; background: var(--hbx-line); border-radius: 99px; }\n.hbx .progress > span { display: block; height: 100%; width: 0; background: var(--hbx-accent); border-radius: 99px; }\n.hbx .progress > span.indeterminate { width: 35%; animation: hbx-progress 1.1s ease-in-out infinite; }\n@keyframes hbx-progress { 0% { transform: translateX(-120%); } 100% { transform: translateX(320%); } }\n\n.hbx .log {\n  margin: 0;\n  padding: 12px 16px 14px;\n  max-height: 220px;\n  overflow: auto;\n  color: var(--hbx-text);\n  background: var(--hbx-bg-inset);\n  border-top: 1px solid var(--hbx-line);\n  font-family: var(--hbx-mono);\n  font-size: 11.5px;\n  line-height: 1.65;\n  white-space: pre-wrap;\n  word-break: break-word;\n}\n.hbx .log:focus-visible { outline: 2px solid var(--hbx-accent); outline-offset: -2px; }\n.hbx .task-panel, .hbx .log-panel { background: var(--hbx-bg-raise); border: 1px solid var(--hbx-line); border-radius: 12px; overflow: hidden; }\n.hbx .task-panel .log { max-height: 290px; }\n.hbx .task-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; }\n.hbx .task-title { display: flex; align-items: center; gap: 9px; min-width: 0; }\n.hbx .task-kind { color: var(--hbx-text-3); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n.hbx .task-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }\n.hbx .task-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 12px; }\n.hbx .task-panel-head h2 { margin: 0; font-size: 15px; line-height: 1.45; font-weight: 600; }\n.hbx .task-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 6px; color: var(--hbx-text-3); font-size: 11.5px; }\n.hbx .task-empty { padding: 0 16px 16px; color: var(--hbx-text-3); font-size: 12px; line-height: 1.55; }\n.hbx .task-note { margin-top: 16px; padding: 10px 12px; background: var(--hbx-bg-inset); border-radius: 8px; }\n.hbx .task-note-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 600; }\n.hbx .task-note-text { margin-top: 4px; color: var(--hbx-text-2); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }\n.hbx .task-note-text.error { color: var(--hbx-danger); }\n\n.hbx .empty-state { padding: 22px 0 24px; }\n.hbx .empty-title { margin: 0; font-size: 13px; font-weight: 600; }\n.hbx .empty-state .hint { margin-top: 4px; }\n\n.hbx .workbench { background: var(--hbx-bg-raise); border: 1px solid var(--hbx-line); border-radius: 12px; overflow: hidden; }\n.hbx .project-bar {\n  display: grid;\n  grid-template-columns: 40px minmax(0, 1fr) auto;\n  gap: 10px;\n  align-items: start;\n  padding: 14px 16px 12px;\n  border-bottom: 1px solid var(--hbx-line);\n  scroll-margin-top: 56px;\n}\n.hbx .project-bar .field-label { padding-top: 6px; margin: 0; }\n.hbx .project-picker { min-width: 0; }\n.hbx .project-path { margin-top: 4px; color: var(--hbx-text-3); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n.hbx .run-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 16px; border-bottom: 1px solid var(--hbx-line); }\n.hbx .run-actions { display: flex; align-items: center; gap: 8px; }\n.hbx .run-actions .btn.primary { min-width: 104px; }\n.hbx .run-note { max-width: 238px; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.5; text-align: right; }\n.hbx .import-bar { display: flex; align-items: center; gap: 6px; padding: 12px 16px; border-bottom: 1px solid var(--hbx-line); }\n.hbx .import-bar input { min-width: 0; flex: 1; }\n.hbx .task-panel + .task-panel { margin-top: 0; }\n.hbx .workbench .task-panel { border: 0; border-radius: 0; }\n.hbx .workbench .task-panel .log { border-radius: 0; }\n.hbx .workbench .task-empty { padding-bottom: 16px; }\n\n.hbx .devices-section { margin-top: 30px; }\n.hbx .device-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--hbx-line); border-bottom: 1px solid var(--hbx-line); }\n.hbx .device-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--hbx-line); }\n.hbx .device-row:last-child { border-bottom: 0; }\n.hbx .device-main { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }\n.hbx .device-main .dot { margin-top: 7px; }\n.hbx .device-name { font-size: 13px; font-weight: 600; line-height: 1.45; }\n.hbx .device-meta { margin-top: 1px; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.45; overflow-wrap: anywhere; }\n.hbx .device-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 4px; }\n.hbx .devlog { margin-top: 14px; }\n.hbx .shot { margin-top: 14px; }\n.hbx .shot-title { margin-bottom: 6px; color: var(--hbx-text-3); font-size: 12px; }\n.hbx .shot img { display: block; max-width: 100%; border: 1px solid var(--hbx-line); border-radius: 8px; }\n\n.hbx .delivery-grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }\n.hbx .delivery-form { padding-right: 24px; min-width: 0; }\n.hbx .delivery-task { border-left: 1px solid var(--hbx-line); padding-left: 24px; min-width: 0; }\n.hbx .mode-switch { display: inline-flex; gap: 2px; padding: 2px; background: var(--hbx-bg-inset); border-radius: 9px; }\n.hbx .mode-btn { height: 30px; padding: 0 14px; color: var(--hbx-text-3); background: transparent; border: 0; border-radius: 7px; font-size: 12px; font-weight: 500; }\n.hbx .mode-btn[aria-pressed=\"true\"] { color: var(--hbx-text); background: var(--hbx-bg-raise); box-shadow: 0 0 0 1px var(--hbx-line); font-weight: 600; }\n.hbx .mode-btn:focus-visible { outline: 2px solid var(--hbx-accent); outline-offset: 1px; }\n.hbx .mode-desc { margin: 16px 0 14px; color: var(--hbx-text-2); font-size: 12px; line-height: 1.65; max-width: 36ch; }\n.hbx .context-line { display: flex; align-items: baseline; gap: 8px; margin: 0 0 14px; font-size: 12px; }\n.hbx .context-line .field-label { margin: 0; }\n.hbx .context-line strong { font-weight: 600; }\n.hbx .delivery-note { margin: 14px 0 0; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.55; }\n.hbx .submit-row { margin-top: 16px; }\n\n.hbx .market-grid { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }\n.hbx .installed { padding-right: 24px; min-width: 0; }\n.hbx .install-side { padding-left: 24px; min-width: 0; border-left: 1px solid var(--hbx-line); }\n.hbx .plugin-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--hbx-line); }\n.hbx .plugin-row { border-bottom: 1px solid var(--hbx-line); padding: 11px 0 12px; }\n.hbx .plugin-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }\n.hbx .plugin-main { min-width: 0; }\n.hbx .plugin-name { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 8px; font-size: 13px; font-weight: 600; line-height: 1.5; }\n.hbx .plugin-version { color: var(--hbx-text-3); font-size: 11.5px; font-weight: 400; }\n.hbx .plugin-id { margin-top: 2px; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }\n.hbx .plugin-confirm { margin-top: 10px; padding: 10px 12px; background: var(--hbx-danger-soft); border-left: 2px solid var(--hbx-danger); border-radius: 0 8px 8px 0; }\n.hbx .plugin-confirm p { margin: 0 0 9px; color: var(--hbx-text-2); font-size: 12px; line-height: 1.55; }\n.hbx .confirm-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }\n.hbx .form-stack { display: flex; flex-direction: column; gap: 14px; }\n.hbx .input-row { display: flex; gap: 6px; }\n.hbx .input-row input { min-width: 0; }\n.hbx .plugin-info { padding: 9px 10px; background: var(--hbx-bg-inset); border-radius: 8px; }\n.hbx .plugin-info-name { font-size: 12.5px; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }\n.hbx .plugin-info-meta { margin-top: 1px; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }\n.hbx .market-task { margin-top: 28px; }\n\n.hbx .install-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }\n.hbx .install-main { padding-right: 24px; min-width: 0; }\n.hbx .install-current { padding-top: 2px; }\n.hbx .install-version { font-size: 16px; line-height: 1.4; font-weight: 600; letter-spacing: -0.01em; }\n.hbx .install-facts { margin: 4px 0 0; }\n.hbx .install-facts div { display: flex; gap: 10px; margin-top: 2px; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.5; }\n.hbx .install-facts dt { flex: 0 0 42px; }\n.hbx .install-facts dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }\n.hbx .install-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }\n.hbx .update-row { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--hbx-line); }\n.hbx .update-copy { min-width: 0; color: var(--hbx-text-2); font-size: 12px; line-height: 1.5; }\n.hbx .update-row .install-actions { margin-top: 10px; }\n.hbx .install-row { padding: 10px 0; border-top: 1px solid var(--hbx-line); }\n.hbx .install-row:last-child { border-bottom: 1px solid var(--hbx-line); }\n.hbx .install-row-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }\n.hbx .install-row-name { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; font-size: 12.5px; font-weight: 600; line-height: 1.5; min-width: 0; }\n.hbx .install-row-name > span { color: var(--hbx-text-3); font-size: 11.5px; font-weight: 400; overflow-wrap: anywhere; }\n.hbx .install-row-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }\n.hbx .detected-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 10px; background: var(--hbx-warning-soft); border-radius: 8px; margin-bottom: 14px; }\n.hbx .detected-copy { min-width: 0; font-size: 12px; line-height: 1.5; }\n.hbx .detected-copy span { display: block; color: var(--hbx-text-3); font-size: 11.5px; overflow-wrap: anywhere; }\n.hbx .side-form { display: flex; flex-direction: column; gap: 12px; }\n.hbx .side-field .field-label { margin-bottom: 5px; }\n.hbx .check-line { display: flex; align-items: flex-start; gap: 7px; margin-bottom: 9px; color: var(--hbx-text-2); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }\n.hbx .check-line input { margin-top: 3px; flex: 0 0 auto; }\n.hbx .account-body { min-width: 0; }\n.hbx .account-form { max-width: 360px; }\n.hbx .account-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0 0 2px; }\n.hbx .account-error { margin: 0; color: var(--hbx-danger); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }\n.hbx .env-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }\n.hbx .env-two > section { min-width: 0; padding-right: 24px; scroll-margin-top: 56px; }\n.hbx .env-two > section + section { border-left: 1px solid var(--hbx-line); padding-left: 24px; padding-right: 0; }\n.hbx .env-two .section-head { margin-bottom: 8px; }\n.hbx .facts { margin: 0 0 10px; }\n.hbx .facts div { display: flex; gap: 10px; padding: 4px 0; font-size: 12px; line-height: 1.5; }\n.hbx .facts dt { flex: 0 0 82px; color: var(--hbx-text-3); }\n.hbx .facts dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }\n.hbx .checks-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px 32px; }\n.hbx .check { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }\n.hbx .check .dot { margin-top: 7px; }\n.hbx .check-label { font-size: 12px; line-height: 1.55; }\n.hbx .check-detail { color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.55; overflow-wrap: anywhere; }\n.hbx .about-note { margin: 14px 0 0; color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.55; }\n\n.hbx .toast {\n  position: fixed;\n  left: 50%;\n  bottom: 24px;\n  z-index: 100;\n  max-width: min(90vw, 420px);\n  padding: 9px 14px;\n  color: var(--hbx-primary-ink);\n  background: var(--hbx-brand);\n  border-radius: 8px;\n  font-size: 12px;\n  line-height: 1.5;\n  opacity: 0;\n  transform: translate(-50%, 8px);\n  pointer-events: none;\n  transition: opacity 160ms ease, transform 160ms ease;\n}\n.hbx .toast.show { opacity: 1; transform: translate(-50%, 0); }\n.hbx .toast.error { color: #fff; background: var(--hbx-danger); }\n.hbx .global-error {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 10px;\n  margin-top: 12px;\n  padding: 10px 12px;\n  color: var(--hbx-danger);\n  background: var(--hbx-danger-soft);\n  border-left: 2px solid var(--hbx-danger);\n  border-radius: 0 8px 8px 0;\n  font-size: 12px;\n  line-height: 1.55;\n}\n.hbx .global-error > span { min-width: 0; overflow-wrap: anywhere; }\n.hbx .error-dismiss { flex: 0 0 auto; padding: 0 2px; color: inherit; background: transparent; border: 0; font-size: 18px; line-height: 1; opacity: 0.7; }\n.hbx .error-dismiss:hover { opacity: 1; }\n.hbx .spin { animation: hbx-spin 700ms linear 1; }\n@keyframes hbx-spin { to { transform: rotate(360deg); } }\n\n@media (hover: hover) {\n  .hbx .rail-seg:hover { background: var(--hbx-bg-inset); }\n}\n@media (max-width: 900px) {\n  .hbx .topbar { grid-template-columns: minmax(0, 1fr) auto; gap: 14px 16px; }\n  .hbx .status-rail { grid-column: 1 / -1; min-width: 0; }\n  .hbx .topbar > .btn { grid-column: 2; grid-row: 1; }\n  .hbx .delivery-grid, .hbx .market-grid { grid-template-columns: 1fr; }\n  .hbx .delivery-form, .hbx .installed { padding-right: 0; }\n  .hbx .delivery-task, .hbx .market-grid .install-side { border-left: 0; border-top: 1px solid var(--hbx-line); padding-left: 0; padding-top: 20px; margin-top: 20px; }\n  .hbx .task-panel .log { max-height: 240px; }\n}\n@media (max-width: 680px) {\n  .hbx .topbar { padding-top: 20px; gap: 12px; }\n  .hbx .topbar h1 { font-size: 20px; }\n  .hbx .status-rail { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .hbx .rail-seg:nth-child(3) { border-left: 0; border-top: 1px solid var(--hbx-line); }\n  .hbx .rail-seg:nth-child(4) { border-top: 1px solid var(--hbx-line); }\n  .hbx .rail-seg:nth-child(5) { grid-column: 1 / -1; border-left: 0; border-top: 1px solid var(--hbx-line); }\n  .hbx .tabs { gap: 22px; }\n  .hbx .content { padding-top: 20px; }\n  .hbx .section + .section { margin-top: 28px; }\n  .hbx .project-bar { grid-template-columns: minmax(0, 1fr) auto; }\n  .hbx .project-bar .field-label { grid-column: 1 / -1; padding-top: 0; }\n  .hbx .project-picker { grid-column: 1; }\n  .hbx .project-bar > .btn { grid-column: 2; align-self: start; }\n  .hbx .run-bar { align-items: flex-start; flex-direction: column; gap: 9px; }\n  .hbx .run-actions { width: 100%; }\n  .hbx .run-actions .btn { flex: 1; }\n  .hbx .run-note { max-width: none; text-align: left; }\n  .hbx .device-row { align-items: flex-start; flex-direction: column; gap: 8px; }\n  .hbx .device-actions { width: 100%; justify-content: flex-start; }\n  .hbx .delivery-form, .hbx .install-main, .hbx .env-two > section { padding-right: 0; }\n  .hbx .mode-switch { width: 100%; }\n  .hbx .mode-btn { flex: 1; }\n  .hbx .install-grid, .hbx .env-two { grid-template-columns: 1fr; }\n  .hbx .install-grid > .install-side, .hbx .env-two > section + section {\n    border-left: 0;\n    border-top: 1px solid var(--hbx-line);\n    padding-left: 0;\n    padding-top: 20px;\n    margin-top: 20px;\n  }\n  .hbx .checks-grid { grid-template-columns: 1fr; }\n  .hbx .task-head { align-items: flex-start; flex-direction: column; gap: 6px; }\n  .hbx .task-title { flex-wrap: wrap; }\n  .hbx .task-panel-head { flex-direction: column; gap: 10px; }\n  .hbx input[type=\"text\"], .hbx input[type=\"password\"], .hbx select { font-size: 16px; }\n  .hbx .import-bar { flex-wrap: wrap; }\n  .hbx .import-bar input { flex-basis: 100%; }\n}\n@media (prefers-reduced-motion: reduce) {\n  .hbx *, .hbx *::before, .hbx *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }\n}\n.hbx .task-panel > .task-empty:first-child { padding-top: 14px; }\n.hbx .update-copy.error { color: var(--hbx-danger); }\n\n.hbx .workspace-import {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  padding: 11px 16px;\n  background: color-mix(in srgb, var(--hbx-accent) 4%, transparent);\n  border-bottom: 1px solid var(--hbx-line);\n}\n.hbx .workspace-import-main {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 6px 8px;\n  min-width: 0;\n}\n.hbx .workspace-import-label { color: var(--hbx-text-3); font-size: 11.5px; line-height: 1.5; }\n.hbx .workspace-import-path { min-width: 0; color: var(--hbx-text-2); font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }\n.hbx .workspace-import .btn { flex: 0 0 auto; }\n@media (max-width: 680px) {\n  .hbx .workspace-import { align-items: stretch; flex-direction: column; gap: 8px; }\n  .hbx .workspace-import .btn { width: 100%; }\n}\n"

    const TABS = [
      { id: 'dev', label: '开发' },
      { id: 'deliver', label: '交付' },
      { id: 'plugins', label: '插件' },
      { id: 'env', label: '环境' },
    ]

    const TASK_LABELS = {
      running: '运行中',
      succeeded: '已完成',
      failed: '失败',
      cancelled: '已取消',
    }

    const TASK_TONES = {
      running: 'warn',
      succeeded: 'success',
      failed: 'error',
      cancelled: 'idle',
    }

    const PHASES = {
      checking: '检查更新',
      downloading: '下载',
      extracting: '解压',
      stopping: '停止服务',
      swapping: '替换',
      'restoring-plugins': '恢复插件',
      starting: '启动服务',
      pruning: '清理备份',
      'rolling-back': '回滚',
    }

    const DEVICE_LABELS = {
      android: 'Android',
      'ios-iPhone': 'iOS 真机',
      'ios-simulator': 'iOS 模拟器',
      'mp-harmony': '鸿蒙小程序',
      'app-harmony': 'HarmonyOS',
    }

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

    // The conversation-view tab shows the plugin page in place.
    // Forwarding the slot's standard props keeps useSessions available.
    function HbxConversationView(props) {
      return h(
        'div',
        { className: 'hbx-tab-root', style: { isolation: 'isolate', minWidth: 0 } },
        h(Overview, props),
      )
    }

    function RefreshIcon({ spinning }) {
      return h(
        'svg',
        {
          className: spinning ? 'spin' : undefined,
          viewBox: '0 0 24 24',
          width: 14,
          height: 14,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }),
        h('path', { d: 'M21 3v6h-6' }),
      )
    }

    function Dot({ tone }) {
      return h('span', { className: `dot ${tone || 'idle'}`, 'aria-hidden': true })
    }

    function Pill({ tone, children }) {
      return h(
        'span',
        { className: `status-pill ${tone || 'idle'}` },
        h(Dot, { tone: toneDot(tone) }),
        children,
      )
    }

    function Btn({ children, onClick, disabled, tone, size, block, type, dataFocus, title, key: _key, ...rest }) {
      const classes = ['btn', tone || '', size || '', block ? 'block' : '', rest.className || '']
        .filter(Boolean)
        .join(' ')
      return h(
        'button',
        {
          type: type || 'button',
          className: classes,
          onClick,
          disabled,
          title,
          'data-hbx-focus': dataFocus,
        },
        children,
      )
    }

    function ProgressBar({ received, total }) {
      const hasTotal = Number.isFinite(total) && total > 0
      const pct = hasTotal ? Math.max(0, Math.min(100, Math.round((Number(received) || 0) / total * 100))) : null
      return h(
        'div',
        {
          className: 'progress',
          role: 'progressbar',
          'aria-label': '进度',
          'aria-valuemin': 0,
          'aria-valuemax': 100,
          'aria-valuenow': pct === null ? undefined : pct,
        },
        h('span', { className: pct === null ? 'indeterminate' : undefined, style: pct === null ? undefined : { width: `${pct}%` } }),
      )
    }

    function EmptyState({ title, hint }) {
      return h(
        'div',
        { className: 'empty-state' },
        h('p', { className: 'empty-title' }, title),
        hint ? h('p', { className: 'hint' }, hint) : null,
      )
    }

    function toneDot(tone) {
      if (tone === 'success' || tone === 'ok') return 'ok'
      if (tone === 'error') return 'error'
      if (tone === 'warn') return 'warn'
      return 'idle'
    }

    function deviceGroup(platform) {
      const value = String(platform || 'android')
      if (value === 'android') return 'Android'
      if (value.startsWith('ios')) return 'iOS'
      return 'HarmonyOS'
    }

    function summarizeDevices(list) {
      const counts = { Android: 0, iOS: 0, HarmonyOS: 0 }
      for (const device of list || []) {
        const group = deviceGroup(device.platform)
        counts[group] += 1
      }
      return ['Android', 'iOS', 'HarmonyOS']
        .filter((group) => counts[group] > 0)
        .map((group) => `${group} ${counts[group]}`)
        .join(' · ')
    }

    function devicePlatformLabel(platform) {
      return DEVICE_LABELS[platform] || String(platform || '未知平台')
    }

    function screenshotPlatformFor(platform) {
      const value = String(platform || 'android')
      if (value === 'android') return 'app-android'
      if (value.startsWith('ios')) return 'app-ios'
      return 'app-harmony'
    }

    function logPlatformFor(platform) {
      const value = String(platform || 'android')
      if (value === 'android') return 'app-android'
      if (value.startsWith('ios')) return 'app-ios'
      if (value === 'mp-harmony' || value === 'app-harmony') return 'app-harmony'
      return value
    }

    function RailSegment({ label, tone, value, meta, onClick }) {
      return h(
        'button',
        {
          type: 'button',
          className: 'rail-seg',
          onClick,
          'aria-label': `${label}：${value}，${meta}`,
        },
        h('span', { className: 'rail-label' }, label),
        h('span', { className: 'rail-value' }, h(Dot, { tone }), h('span', null, value)),
        h('span', { className: 'rail-meta' }, meta),
      )
    }

    function TaskPanel({ panelTitle, task, kind, statusText, log, onClear, action, emptyText, logLabel }) {
      if (!task) {
        const children = []
        if (panelTitle) {
          children.push(h('div', { className: 'task-panel-head', key: 'head' }, h('h2', null, panelTitle)))
        }
        children.push(h('div', { className: 'task-empty', key: 'empty' }, emptyText || '还没有任务。'))
        return h('div', { className: 'task-panel' }, children)
      }

      const tone = TASK_TONES[task.status] || 'idle'
      const pill = h(
        'span',
        { className: `status-pill ${tone}` },
        h(Dot, { tone: toneDot(tone) }),
        TASK_LABELS[task.status] || task.status || '任务',
      )
      const logNode = log && log.length > 0
        ? h('pre', { className: 'log', tabIndex: 0, 'aria-label': logLabel || '任务日志' }, log.join('\n'))
        : h('div', { className: 'task-empty' }, '暂无日志输出。')
      const actions = h(
        'div',
        { className: 'task-actions' },
        action || null,
        onClear
          ? h(Btn, { tone: 'ghost', size: 'small', onClick: onClear }, '清空日志')
          : null,
      )

      if (panelTitle) {
        return h(
          'div',
          { className: 'task-panel' },
          h(
            'div',
            { className: 'task-panel-head' },
            h(
              'div',
              null,
              h('h2', null, panelTitle),
              h(
                'div',
                { className: 'task-meta' },
                pill,
                statusText ? h('span', null, statusText) : null,
              ),
            ),
            actions,
          ),
          logNode,
        )
      }

      return h(
        'div',
        { className: 'task-panel' },
        h(
          'div',
          { className: 'task-head' },
          h(
            'div',
            { className: 'task-title' },
            pill,
            h('span', { className: 'task-kind' }, kind || '任务'),
          ),
          actions,
        ),
        logNode,
      )
    }

    function useTaskStream(taskId, onEnd) {
      const [log, setLog] = useState([])
      const [snapshot, setSnapshot] = useState(null)
      const endRef = useRef(onEnd)
      endRef.current = onEnd

      useEffect(() => {
        setLog([])
        setSnapshot(null)
        if (!taskId) return undefined

        let closed = false
        const source = new EventSource(`${API}/stream?taskId=${encodeURIComponent(taskId)}`)
        const close = () => {
          if (closed) return
          closed = true
          source.close()
        }
        const handleLine = (event) => {
          try {
            const entry = JSON.parse(event.data)
            setLog((previous) => [...previous.slice(-1999), String(entry.line ?? '')])
          } catch {
            /* ignore malformed frames */
          }
        }
        const handleEnd = (event) => {
          if (closed) return
          let value = null
          try {
            value = JSON.parse(event.data)
          } catch {
            /* the task may end without a snapshot */
          }
          setSnapshot(value && typeof value === 'object' ? value : null)
          close()
          endRef.current?.(value)
        }
        source.addEventListener('line', handleLine)
        source.addEventListener('end', handleEnd)
        source.onerror = () => {
          if (closed) return
          if (source.readyState !== 2) return
          close()
          endRef.current?.(null)
        }
        return () => {
          closed = true
          source.removeEventListener('line', handleLine)
          source.removeEventListener('end', handleEnd)
          source.close()
        }
      }, [taskId])

      return { log, setLog, snapshot }
    }

    function WorkspaceQuickImport({ useSessions, enabled, projects, projectPath, busy, onImport }) {
      const workspacePath = useSessions((sessions) => {
        if (!sessions || !sessions.byId) return ''
        const current = Object.values(sessions.byId).find(
          (session) => (session.retainedBy?.mainView ?? 0) > 0,
        )
        return current?.cwd || ''
      })
      const [detected, setDetected] = useState(null)
      const [importedPath, setImportedPath] = useState('')

      useEffect(() => {
        let cancelled = false
        setDetected(null)
        if (!enabled || !workspacePath) return () => { cancelled = true }
        fetch(`${API}/projects/detect?path=${encodeURIComponent(workspacePath)}`, {
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        })
          .then((response) => response.json().catch(() => null))
          .then((payload) => {
            if (cancelled) return
            setDetected(payload?.ok && payload.appType && payload.projectPath ? payload : null)
          })
          .catch(() => {
            if (!cancelled) setDetected(null)
          })
        return () => { cancelled = true }
      }, [enabled, workspacePath])

      if (!enabled || !detected) return null
      const importedHere = importedPath === detected.projectPath
      const importedInList = projects.some((project) => project.path === detected.projectPath)
      if (importedHere || importedInList || projectPath === detected.projectPath) return null

      const appTypeLabel = detected.appType === 'uni-app-x' ? 'uni-app x' : 'uni-app'
      const handleImport = async () => {
        const success = await onImport(detected.projectPath)
        if (success) setImportedPath(detected.projectPath)
      }

      return h(
        'div',
        { className: 'workspace-import' },
        h(
          'div',
          { className: 'workspace-import-main' },
          h('span', { className: 'workspace-import-label' }, '当前工作空间'),
          h('span', { className: 'type-pill' }, appTypeLabel),
          h(
            'span',
            { className: 'workspace-import-path mono', title: detected.projectPath },
            detected.projectPath,
          ),
        ),
        h(
          Btn,
          {
            onClick: () => void handleImport(),
            disabled: Boolean(busy),
            'aria-label': `快捷导入当前工作空间 ${detected.projectPath}`,
          },
          busy === 'import-workspace' ? '导入中…' : '快捷导入',
        ),
      )
    }

    function Overview(props) {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [checking, setChecking] = useState(false)
      const [busy, setBusy] = useState('')
      const [toast, setToast] = useState(null)
      const [view, setView] = useState(() => {
        try {
          const stored = sessionStorage.getItem('hbx.view')
          return TABS.some((tab) => tab.id === stored) ? stored : 'dev'
        } catch {
          return 'dev'
        }
      })
      const [focusKey, setFocusKey] = useState('')
      const [pendingAnchor, setPendingAnchor] = useState('')

      const [draftPath, setDraftPath] = useState('')
      const [downloadPath, setDownloadPath] = useState('')
      const [projects, setProjects] = useState([])
      const [projectsError, setProjectsError] = useState('')
      const [projectPath, setProjectPath] = useState(() => {
        try {
          return sessionStorage.getItem('hbx.project') || ''
        } catch {
          return ''
        }
      })
      const [importOpen, setImportOpen] = useState(false)
      const [importPath, setImportPath] = useState('')

      const [runTaskId, setRunTaskId] = useState('')
      const [runBase, setRunBase] = useState('standard')
      const [devLogTaskId, setDevLogTaskId] = useState('')
      const [deliveryTaskId, setDeliveryTaskId] = useState('')
      const [pluginTaskId, setPluginTaskId] = useState('')

      const [devices, setDevices] = useState([])
      const [devicesError, setDevicesError] = useState('')
      const [platformErrors, setPlatformErrors] = useState([])
      const [devicesBusy, setDevicesBusy] = useState(false)
      const [shot, setShot] = useState(null)
      const [devLogDevice, setDevLogDevice] = useState(null)

      const [deliveryMode, setDeliveryMode] = useState('h5')
      const [packPlatform, setPackPlatform] = useState('android')
      const [packStatus, setPackStatus] = useState(null)

      const [marketId, setMarketId] = useState('')
      const [marketUrl, setMarketUrl] = useState('')
      const [marketPlugins, setMarketPlugins] = useState([])
      const [marketInfo, setMarketInfo] = useState(null)
      const [pluginsError, setPluginsError] = useState('')
      const [pluginRemoveId, setPluginRemoveId] = useState('')
      const [pluginTaskNote, setPluginTaskNote] = useState('')

      const [removeInstallId, setRemoveInstallId] = useState('')
      const [deleteFiles, setDeleteFiles] = useState(false)

      const [loginUsername, setLoginUsername] = useState('')
      const [loginPassword, setLoginPassword] = useState('')
      const [loginGlobal, setLoginGlobal] = useState(false)
      const [accountError, setAccountError] = useState('')

      const importInputRef = useRef(null)
      const toastTimerRef = useRef(null)

      const showToast = useCallback((message, isError = false) => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        setToast({ message, isError })
        toastTimerRef.current = setTimeout(() => setToast(null), 3200)
      }, [])

      const loadState = useCallback(async (silent = false) => {
        if (!silent) setError('')
        try {
          const response = await fetch(`${API}/state`, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const body = await response.json().catch(() => null)
          if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`)
          setState(body)
          return body
        } catch (cause) {
          if (!silent) setError(cause instanceof Error ? cause.message : String(cause))
          return null
        } finally {
          setLoading(false)
        }
      }, [])

      const post = useCallback(async (path, body, label, onError) => {
        setBusy(label)
        setError('')
        try {
          const response = await fetch(`${API}/${path}`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { accept: 'application/json', 'content-type': 'application/json' },
            body: JSON.stringify(body || {}),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`)
          if (payload.state) setState(payload.state)
          return payload
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : String(cause)
          if (typeof onError === 'function') onError(message)
          else setError(message)
          return null
        } finally {
          setBusy('')
        }
      }, [])

      async function loginAccount(event) {
        event.preventDefault()
        if (busy) return
        const username = loginUsername.trim()
        setAccountError('')
        if (!username) {
          setAccountError('请输入 DCloud 账号')
          return
        }
        if (!loginPassword) {
          setAccountError('请输入密码')
          return
        }
        const payload = await post(
          'account/login',
          { username, password: loginPassword, global: loginGlobal },
          'account-login',
          setAccountError,
        )
        if (!payload) return
        setLoginPassword('')
        setLoginGlobal(false)
        showToast('登录成功')
      }

      async function logoutAccount() {
        if (busy) return
        setAccountError('')
        const payload = await post('account/logout', {}, 'account-logout', setAccountError)
        if (!payload) return
        setLoginPassword('')
        showToast('已退出登录')
      }

      const fetchProjects = useCallback(async () => {
        try {
          const response = await fetch(`${API}/projects`, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`)
          const list = Array.isArray(payload.projects) ? payload.projects : []
          setProjects(list)
          setProjectsError('')
          return list
        } catch (cause) {
          setProjectsError(cause instanceof Error ? cause.message : String(cause))
          return null
        }
      }, [])

      const fetchDevices = useCallback(async () => {
        setDevicesBusy(true)
        try {
          const response = await fetch(`${API}/devices`, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`)
          setDevices(Array.isArray(payload.devices) ? payload.devices : [])
          setPlatformErrors(Array.isArray(payload.platformErrors) ? payload.platformErrors : [])
          setDevicesError('')
        } catch (cause) {
          setDevices([])
          setPlatformErrors([])
          setDevicesError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setDevicesBusy(false)
        }
      }, [])

      const fetchPlugins = useCallback(async () => {
        try {
          const response = await fetch(`${API}/market/plugins`, {
            credentials: 'same-origin',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`)
          setMarketPlugins(Array.isArray(payload.plugins) ? payload.plugins : [])
          setPluginsError('')
        } catch (cause) {
          setPluginsError(cause instanceof Error ? cause.message : String(cause))
        }
      }, [])

      const onRunEnd = useCallback(() => {
        void loadState(true)
      }, [loadState])

      const onDevLogEnd = useCallback(() => {
        void loadState(true)
      }, [loadState])

      const onDeliveryEnd = useCallback(() => {
        void loadState(true)
      }, [loadState])

      const onPluginEnd = useCallback(() => {
        void loadState(true)
        void fetchPlugins()
      }, [loadState, fetchPlugins])

      const runStream = useTaskStream(runTaskId, onRunEnd)
      const devStream = useTaskStream(devLogTaskId, onDevLogEnd)
      const deliveryStream = useTaskStream(deliveryTaskId, onDeliveryEnd)
      const pluginStream = useTaskStream(pluginTaskId, onPluginEnd)

      const stateTask = (id) => (id && Array.isArray(state?.tasks) ? state.tasks.find((task) => task.id === id) : null)
      const deliveryTaskForPoll = deliveryStream.snapshot || stateTask(deliveryTaskId)
      const packProject = deliveryTaskForPoll?.meta?.project || ''

      useEffect(() => {
        void loadState(false)
      }, [loadState])

      useEffect(() => {
        if (!state?.activeResolvedId) {
          setProjects([])
          setProjectsError('')
          setDevices([])
          setPlatformErrors([])
          setDevicesError('')
          setMarketPlugins([])
          setPluginsError('')
          return
        }
        void fetchProjects()
        void fetchDevices()
        void fetchPlugins()
      }, [state?.activeResolvedId, fetchProjects, fetchDevices, fetchPlugins])

      useEffect(() => {
        if (!state) return
        if (state.runTaskId) setRunTaskId(state.runTaskId)
        if (state.logTaskId) setDevLogTaskId(state.logTaskId)
        if (state.pluginTaskId) setPluginTaskId(state.pluginTaskId)
        const deliveryId = state.publishTaskId || state.packTaskId
        if (deliveryId) setDeliveryTaskId(deliveryId)
      }, [state?.runTaskId, state?.logTaskId, state?.pluginTaskId, state?.publishTaskId, state?.packTaskId])

      useEffect(() => {
        if (!state?.update?.status || state.update.status !== 'running') {
          if (state?.installTask?.status !== 'running') return undefined
        }
        const timer = setInterval(() => {
          void loadState(true)
        }, 1500)
        return () => clearInterval(timer)
      }, [state?.update?.status, state?.installTask?.status, loadState])

      useEffect(() => {
        if (projects.length === 0) return
        if (projectPath && projects.some((project) => project.path === projectPath)) return
        const first = projects.find((project) => project.path)
        setProjectPath(first ? first.path : '')
      }, [projects, projectPath])

      useEffect(() => {
        try {
          sessionStorage.setItem('hbx.view', view)
        } catch {
          /* session storage may be unavailable */
        }
      }, [view])

      useEffect(() => {
        try {
          if (projectPath) sessionStorage.setItem('hbx.project', projectPath)
          else sessionStorage.removeItem('hbx.project')
        } catch {
          /* session storage may be unavailable */
        }
      }, [projectPath])

      useEffect(() => {
        if (!pendingAnchor) return undefined
        const timer = setTimeout(() => {
          const node = document.getElementById(pendingAnchor)
          if (node) {
            const reduce =
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches
            node.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
          }
          setPendingAnchor('')
        }, 0)
        return () => clearTimeout(timer)
      }, [pendingAnchor, view])

      useEffect(() => {
        if (!focusKey) return
        const nodes = Array.from(document.querySelectorAll('.hbx [data-hbx-focus]'))
        const node = nodes.find((item) => item.getAttribute('data-hbx-focus') === focusKey)
        if (node && typeof node.focus === 'function') node.focus({ preventScroll: true })
        setFocusKey('')
      }, [focusKey, view, pluginRemoveId, removeInstallId])

      useEffect(() => {
        if (importOpen) importInputRef.current?.focus()
      }, [importOpen])

      useEffect(() => {
        return () => {
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        }
      }, [])

      useEffect(() => {
        setPackStatus(null)
      }, [deliveryTaskId])

      useEffect(() => {
        if (!deliveryTaskId) return undefined
        if (!deliveryTaskForPoll || deliveryTaskForPoll.kind !== 'pack' || deliveryTaskForPoll.status !== 'running') {
          return undefined
        }
        if (!packProject) return undefined
        let cancelled = false
        const poll = async () => {
          try {
            const response = await fetch(`${API}/pack/status?project=${encodeURIComponent(packProject)}`, {
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
            })
            const payload = await response.json().catch(() => null)
            if (!cancelled && response.ok && payload?.ok) setPackStatus(payload.status || null)
          } catch {
            /* progress is best-effort */
          }
        }
        void poll()
        const timer = setInterval(() => {
          void poll()
        }, 3000)
        return () => {
          cancelled = true
          clearInterval(timer)
        }
      }, [deliveryTaskId, deliveryTaskForPoll?.kind, deliveryTaskForPoll?.status, packProject])

      function handleRecheck() {
        if (checking) return
        setChecking(true)
        loadState(false).then((fresh) => {
          setChecking(false)
          if (fresh?.activeResolvedId) {
            void fetchProjects()
            void fetchDevices()
            void fetchPlugins()
          }
          showToast(fresh ? '已重新检测' : '重新检测失败', !fresh)
        })
      }

      function openView(next, anchor) {
        setView(next)
        setPendingAnchor(anchor)
      }

      function onTabKeyDown(event, index) {
        let nextIndex = index
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length
        else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length
        else if (event.key === 'Home') nextIndex = 0
        else if (event.key === 'End') nextIndex = TABS.length - 1
        else return
        event.preventDefault()
        const next = TABS[nextIndex]
        setView(next.id)
        setFocusKey(`tab-${next.id}`)
      }

      if (!state) {
        return h(
          'div',
          { className: 'hbx loading-page' },
          h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
          h('div', { className: 'loading-title', role: 'status' }, loading ? '正在检测 HBuilderX…' : '无法读取 HBuilderX 状态'),
          error
            ? h(
                'div',
                { className: 'global-error', role: 'alert' },
                h('span', null, error),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'error-dismiss',
                    onClick: () => setError(''),
                    'aria-label': '关闭错误提示',
                  },
                  '×',
                ),
              )
            : null,
          !loading
            ? h(
                'div',
                { style: { marginTop: 12 } },
                h(Btn, { onClick: handleRecheck, disabled: checking }, checking ? '检测中…' : '重新检测'),
              )
            : null,
        )
      }

      const installs = state.installs || []
      const activeInstall = installs.find((install) => install.active)
      const otherInstalls = installs.filter((install) => !install.active)
      const service = state.service || {}
      const account = state.account || {}
      const update = state.update
      const installTask = state.installTask
      const check = state.lastCheck
      const selfCheck = state.selfCheck || { status: 'ok', items: [] }
      const detected = state.detected
      const selectedProjectRecord = projects.find((project) => project.path && project.path === projectPath) || null
      const selectedProject = selectedProjectRecord?.path || ''
      const selectedProjectName = selectedProjectRecord?.name || ''

      const runTask = runStream.snapshot || stateTask(runTaskId)
      const runActive = runTask?.status === 'running'
      const runPlatform = runTask?.meta?.platform || 'web'
      const runPlatformLabel = runPlatform === 'app-android' ? 'Android' : runPlatform === 'app-ios' ? 'iOS' : 'Web'
      const runBaseLabel =
        runTask?.meta?.playground === 'custom'
          ? ' · 自定义基座'
          : runTask?.meta?.playground === 'standard'
            ? ' · 标准基座'
            : ''
      const runTitle = `${runPlatformLabel} 运行日志${runBaseLabel}`
      const devLogTask = devStream.snapshot || stateTask(devLogTaskId)
      const devLogActive = devLogTask?.status === 'running'
      const devLogTitle = devLogDevice?.name
        ? `${devLogDevice.name} · 调试日志`
        : devLogTask?.meta?.platform
          ? `${devLogTask.meta.platform} · 调试日志`
          : '调试日志'
      const deliveryTask = deliveryStream.snapshot || stateTask(deliveryTaskId)
      const pluginTask = pluginStream.snapshot || stateTask(pluginTaskId)

      const installFailed = (selfCheck.items || []).some(
        (item) => (item.id === 'install' || item.id === 'cli') && item.level === 'fail',
      )
      const installTone = !activeInstall ? 'warn' : installFailed ? 'error' : 'ok'
      const serviceTone = service.running ? 'ok' : 'warn'
      const accountTone = account.loggedIn ? 'ok' : 'warn'
      const projectTone = selectedProject ? 'ok' : 'warn'
      const devicesFailed = Boolean(devicesError)
      const devicesTone = devicesFailed ? 'error' : platformErrors.length > 0 ? 'warn' : devices.length > 0 ? 'ok' : 'idle'
      const devicesValue = devicesBusy && devices.length === 0
        ? '检测中…'
        : devicesFailed
          ? '设备检测失败'
          : platformErrors.length > 0
            ? '部分平台不可用'
            : devices.length > 0
              ? `${devices.length} 台设备`
              : '未检测到设备'
      let devicesMeta = '点刷新重试'
      if (devicesBusy && devices.length === 0) devicesMeta = '检测中…'
      else if (devicesFailed) devicesMeta = '点刷新重试'
      else if (devices.length > 0) devicesMeta = summarizeDevices(devices) || '点此查看'
      else if (platformErrors.length > 0) devicesMeta = `${platformErrors.length} 个平台查询失败`
      const installLine = activeInstall
        ? `Linux CLI 工作台 · 安装 ${activeInstall.version || '版本未知'}`
        : 'Linux CLI 工作台 · 尚未登记安装'

      async function openProjectPath(path, label, successText) {
        const target = String(path || '').trim()
        if (!target) return false
        const payload = await post('projects/open', { path: target }, label)
        if (!payload) return false
        setImportOpen(false)
        setImportPath('')
        const list = await fetchProjects()
        if (list && list.some((project) => project.path === target)) setProjectPath(target)
        showToast(successText)
        return true
      }

      async function importProject() {
        return openProjectPath(importPath, 'importProject', '项目已打开')
      }

      async function startRun(platform) {
        if (!selectedProject) {
          setError('请先选择项目')
          return
        }
        const native = platform !== 'web'
        const payload = await post(
          'run/start',
          {
            project: selectedProject,
            platform,
            ...(native ? { options: { playground: runBase } } : {}),
          },
          `run-${platform}`,
        )
        if (!payload?.result?.task?.id) return
        setRunTaskId(payload.result.task.id)
        const name = platform === 'web' ? 'Web' : platform === 'app-ios' ? 'iOS' : 'Android'
        const baseText = native ? (runBase === 'custom' ? '（自定义基座）' : '（标准基座）') : ''
        showToast(`已开始运行 ${name}${baseText}`)
      }

      async function stopRun() {
        const payload = await post('run/stop', {}, 'run-stop')
        if (payload) showToast('已请求停止运行')
      }

      async function screenshotDevice(device) {
        if (!selectedProject) {
          setError('请先选择项目')
          return
        }
        const payload = await post(
          'devices/screenshot',
          {
            project: selectedProject,
            platform: screenshotPlatformFor(device.platform),
            deviceId: device.id,
            fullPage: true,
          },
          `shot:${device.id}`,
        )
        if (!payload) return
        const info = payload.result || {}
        if (info.ok && info.name) {
          setShot({ name: info.name, device: device.name || device.id })
          showToast('截图已生成')
        } else {
          setError(info.receipt?.reason || info.receipt?.message || '截图失败')
        }
      }

      async function restartDevice(device) {
        if (!selectedProject) {
          setError('请先选择项目')
          return
        }
        const payload = await post(
          'devices/restart',
          { project: selectedProject, deviceId: device.id },
          `restart:${device.id}`,
        )
        if (!payload) return
        const receipt = payload.result?.receipt
        if (receipt && receipt.ok === false) setError(receipt.reason || '重启失败')
        else showToast('已请求重启 App')
      }

      async function startDevLog(device) {
        if (!selectedProject) {
          setError('请先选择项目')
          return
        }
        const payload = await post(
          'log/start',
          {
            project: selectedProject,
            platform: logPlatformFor(device.platform),
            deviceId: device.id,
            mode: 'prevBuild',
          },
          `devlog:${device.id}`,
        )
        if (!payload?.result?.task?.id) return
        setDevLogTaskId(payload.result.task.id)
        setDevLogDevice({ name: device.name || device.id, platform: device.platform })
        showToast(`开始跟随 ${device.name || device.id} 的日志`)
      }

      async function stopDevLog() {
        const payload = await post('log/stop', {}, 'devlog-stop')
        if (payload) showToast('已请求停止日志')
      }

      async function addExisting() {
        const root = draftPath.trim()
        if (!root) {
          setError('请输入已有安装目录的绝对路径')
          return
        }
        const payload = await post('installs/add', { root }, 'install-add')
        if (!payload) return
        setDraftPath('')
        showToast('安装已登记')
        void fetchProjects()
        void fetchDevices()
        void fetchPlugins()
      }

      async function registerDetected() {
        if (!detected?.root) return
        const payload = await post('installs/add', { root: detected.root }, 'install-add')
        if (!payload) return
        showToast('安装已登记')
        void fetchProjects()
        void fetchDevices()
        void fetchPlugins()
      }

      async function downloadInstall() {
        const root = downloadPath.trim()
        if (!root) {
          setError('请输入目标安装目录的绝对路径')
          return
        }
        const payload = await post('installs/create', { root }, 'install-create')
        if (payload) showToast('安装任务已开始')
      }

      async function cancelInstall() {
        const payload = await post('update/cancel', {}, 'install-cancel')
        if (payload) showToast('已请求取消安装')
      }

      async function activateInstall(install) {
        const payload = await post('installs/activate', { id: install.id }, `activate:${install.id}`)
        if (payload) showToast('已切换安装')
      }

      async function refreshVersion() {
        if (!activeInstall) return
        const payload = await post('installs/refresh', { id: activeInstall.id }, 'refresh-version')
        if (payload) showToast(payload.result?.version ? `当前版本 ${payload.result.version}` : '已刷新版本')
      }

      async function checkUpdate() {
        const channel = check?.channel || 'release'
        const payload = await post('update/check', { channel }, 'check-update')
        if (!payload) return
        const info = payload.result || {}
        showToast(info.upToDate ? '已是最新版本' : `发现新版本 ${info.latest || ''}`)
      }

      async function startUpdate() {
        const channel = check?.channel || 'release'
        const payload = await post('update/start', { channel }, 'update-start')
        if (payload) showToast('更新任务已开始')
      }

      async function cancelUpdate() {
        const payload = await post('update/cancel', {}, 'update-cancel')
        if (payload) showToast('已请求取消更新')
      }

      async function startService() {
        const payload = await post('service/start', {}, 'service-start')
        if (!payload) return
        showToast('服务已启动')
        void fetchDevices()
      }

      async function stopService() {
        const payload = await post('service/stop', {}, 'service-stop')
        if (payload) showToast('服务已停止')
      }

      function openRemoveInstall(install) {
        setRemoveInstallId(install.id)
        setDeleteFiles(false)
        setFocusKey(`install-confirm-${install.id}`)
      }

      function cancelRemoveInstall(install) {
        setRemoveInstallId('')
        setFocusKey(`install-uninstall-${install.id}`)
      }

      async function confirmRemoveInstall(install) {
        const payload = await post(
          'installs/remove',
          { id: install.id, deleteFiles },
          'install-remove',
        )
        if (!payload) return
        const removed = payload.result?.removed || {}
        setRemoveInstallId('')
        const message = removed.cleanupWarning
          ? '已移除安装，但目录清理失败，详见下方提示'
          : removed.filesDeleted
            ? '已移除安装并删除目录'
            : '已移除安装'
        showToast(message)
        if (removed.cleanupWarning) setError(removed.cleanupWarning)
      }

      function openPluginRemove(plugin) {
        setPluginRemoveId(plugin.id)
        setFocusKey(`plugin-confirm-${plugin.id}`)
      }

      function cancelPluginRemove(plugin) {
        setPluginRemoveId('')
        setFocusKey(`plugin-uninstall-${plugin.id}`)
      }

      async function confirmPluginRemove(plugin) {
        const payload = await post('market/uninstall', { id: plugin.id }, 'pluginRemove')
        if (!payload) return
        setPluginRemoveId('')
        showToast('插件已卸载')
        void fetchPlugins()
      }

      async function queryPlugin() {
        const id = marketId.trim()
        if (!id) {
          setError('请填写插件 ID')
          return
        }
        const payload = await post('market/info', { id }, 'plugin-query')
        if (payload) setMarketInfo(payload.plugin || null)
      }

      async function installPlugin(event) {
        event.preventDefault()
        const id = marketId.trim()
        const url = marketUrl.trim()
        if (!id) {
          setError('请填写插件 ID')
          return
        }
        const payload = await post('market/install', { id, url }, 'plugin-install')
        if (!payload?.result?.task?.id) return
        setPluginTaskId(payload.result.task.id)
        setPluginTaskNote(url ? '直链安装' : '市场安装')
        showToast('安装任务已开始')
      }

      async function startPublish() {
        if (!selectedProject) {
          setError('请先选择项目')
          return
        }
        const payload = await post('publish/web', { project: selectedProject }, 'publish')
        if (!payload?.result?.task?.id) return
        setDeliveryTaskId(payload.result.task.id)
        setPackStatus(null)
        showToast('已开始发行 H5')
      }

      async function startPack() {
        if (!selectedProject) {
          setError('请先选择项目')
          return
        }
        const platform = packPlatform.trim() || 'android'
        const payload = await post(
          'pack/start',
          { project: selectedProject, platform },
          'pack-start',
        )
        if (!payload?.result?.task?.id) return
        setDeliveryMode('cloud')
        setDeliveryTaskId(payload.result.task.id)
        setPackStatus(null)
        showToast('云打包任务已提交')
      }

      async function cancelPack() {
        if (!deliveryTask) return
        const project = deliveryTask.meta?.project || selectedProject
        const platform = deliveryTask.meta?.platform || packPlatform.trim() || 'android'
        if (!project) {
          setError('找不到该打包任务的项目')
          return
        }
        const payload = await post('pack/cancel', { project, platform }, 'pack-cancel')
        if (payload) showToast('已请求取消云端打包')
      }

      async function removePlugin(plugin) {
        await confirmPluginRemove(plugin)
      }

      function renderHeader() {
        return h(
          'header',
          { className: 'topbar' },
          h(
            'div',
            { className: 'topbar-main' },
            h('h1', null, 'HBuilderX'),
            h('p', { className: 'topbar-sub' }, installLine),
          ),
          h(
            'div',
            { className: 'status-rail', role: 'group', 'aria-label': '开工状态' },
            h(RailSegment, {
              label: '安装',
              tone: installTone,
              value: activeInstall ? '在用' : '未安装',
              meta: activeInstall ? activeInstall.version || '版本未知' : '点此登记',
              onClick: () => openView('env', 'hbx-install-section'),
            }),
            h(RailSegment, {
              label: '服务',
              tone: serviceTone,
              value: service.running ? '运行中' : service.stale ? '锁残留' : '未运行',
              meta: service.running ? `PID ${service.pid || '—'}` : service.stale ? '服务未运行' : '点此启动',
              onClick: () => openView('env', 'hbx-service-section'),
            }),
            h(RailSegment, {
              label: '账号',
              tone: accountTone,
              value: account.loggedIn ? '已登录' : '未登录',
              meta: account.loggedIn ? account.account || '已登录' : '云打包需登录',
              onClick: () => openView('env', 'hbx-account-section'),
            }),
            h(RailSegment, {
              label: '项目',
              tone: projectTone,
              value: selectedProjectName || '未选择',
              meta: selectedProject ? '当前项目' : '点此选择',
              onClick: () => openView('dev', 'hbx-project-section'),
            }),
            h(RailSegment, {
              label: '设备',
              tone: devicesTone,
              value: devicesValue,
              meta: devicesMeta,
              onClick: () => openView('dev', 'hbx-devices-section'),
            }),
          ),
          h(
            Btn,
            { tone: 'ghost', onClick: handleRecheck, disabled: checking },
            h(RefreshIcon, { spinning: checking }),
            checking ? '检测中…' : '重新检测',
          ),
        )
      }

      function renderTabs() {
        return h(
          'nav',
          { className: 'tabs', role: 'tablist', 'aria-label': 'HBuilderX 工作台' },
          TABS.map((tab, index) =>
            h(
              'button',
              {
                key: tab.id,
                id: `hbx-tab-${tab.id}`,
                type: 'button',
                role: 'tab',
                className: 'tab',
                'aria-selected': view === tab.id,
                'aria-controls': `hbx-panel-${tab.id}`,
                tabIndex: view === tab.id ? 0 : -1,
                'data-hbx-focus': `tab-${tab.id}`,
                onClick: () => setView(tab.id),
                onKeyDown: (event) => onTabKeyDown(event, index),
              },
              tab.label,
              tab.id === 'plugins' ? h('span', { className: 'tab-count' }, marketPlugins.length) : null,
            ),
          ),
        )
      }

      function renderDev() {
        const busyShot = (device) => busy === `shot:${device.id}`
        const busyRestart = (device) => busy === `restart:${device.id}`
        const busyLog = (device) => busy === `devlog:${device.id}`
        const projectOptions = projects.map((project) =>
          h(
            'option',
            {
              key: `${project.index || 0}-${project.name}`,
              value: project.path || '',
              disabled: !project.path,
            },
            project.path ? project.name : `${project.name}（未找到路径）`,
          ),
        )

        return h(
          'section',
          { className: 'section', id: 'hbx-panel-dev', role: 'tabpanel', 'aria-labelledby': 'hbx-tab-dev' },
          h(
            'div',
            { className: 'section-head' },
            h('h2', null, '项目与运行'),
            h('span', { className: 'section-note' }, '运行日志按任务收在这里'),
          ),
          h(
            'div',
            { className: 'workbench' },
            typeof props?.useSessions === 'function'
              ? h(WorkspaceQuickImport, {
                  useSessions: props.useSessions,
                  enabled: Boolean(activeInstall),
                  projects,
                  projectPath,
                  busy,
                  onImport: (path) => openProjectPath(path, 'import-workspace', '已导入当前工作空间'),
                })
              : null,
            h(
              'div',
              { className: 'project-bar', id: 'hbx-project-section' },
              h('label', { className: 'field-label', htmlFor: 'hbx-project-select' }, '项目'),
              h(
                'div',
                { className: 'project-picker' },
                h(
                  'select',
                  {
                    id: 'hbx-project-select',
                    value: projectPath,
                    onChange: (event) => setProjectPath(event.target.value),
                  },
                  h('option', { value: '' }, projects.length ? '选择项目' : '未检测到项目'),
                  projectOptions,
                ),
                h('div', { className: 'project-path mono' }, selectedProject || '—'),
                projectsError ? h('div', { className: 'inline-warning' }, projectsError) : null,
              ),
              h(
                Btn,
                {
                  tone: 'ghost',
                  onClick: () => {
                    setImportOpen((open) => !open)
                    setImportPath('')
                  },
                },
                importOpen ? '取消导入' : '导入项目',
              ),
            ),
            importOpen
              ? h(
                  'div',
                  { className: 'import-bar' },
                  h('input', {
                    ref: importInputRef,
                    type: 'text',
                    value: importPath,
                    onChange: (event) => setImportPath(event.target.value),
                    placeholder: '项目绝对路径，例如 /home/you/work/app',
                    'aria-label': '项目绝对路径',
                    autoComplete: 'off',
                    spellCheck: false,
                    onKeyDown: (event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void importProject()
                      } else if (event.key === 'Escape') {
                        setImportOpen(false)
                        setImportPath('')
                      }
                    },
                  }),
                  h(
                    Btn,
                    { onClick: () => void importProject(), disabled: Boolean(busy) || !importPath.trim() },
                    busy === 'importProject' ? '打开中…' : '打开项目',
                  ),
                )
              : null,
            h(
              'div',
              { className: 'run-bar' },
              h(
                'div',
                { className: 'run-actions' },
                h(
                  Btn,
                  {
                    tone: 'primary',
                    onClick: () => void startRun('web'),
                    disabled: Boolean(busy) || !selectedProject,
                  },
                  busy === 'run-web' ? '启动中…' : '运行 Web',
                ),
                h(
                  Btn,
                  {
                    onClick: () => void startRun('app-android'),
                    disabled: Boolean(busy) || !selectedProject,
                  },
                  busy === 'run-app-android' ? '启动中…' : '运行 Android',
                ),
                h(
                  Btn,
                  {
                    onClick: () => void startRun('app-ios'),
                    disabled: Boolean(busy) || !selectedProject,
                  },
                  busy === 'run-app-ios' ? '启动中…' : '运行 iOS',
                ),
              ),
              h(
                'label',
                { className: 'run-base', style: { display: 'flex', alignItems: 'center', gap: 8, flex: '0 0 auto' } },
                h('span', { className: 'field-label', style: { margin: 0, whiteSpace: 'nowrap' } }, '基座'),
                h(
                  'select',
                  {
                    value: runBase,
                    style: { width: 128 },
                    'aria-label': 'Android / iOS 运行基座',
                    onChange: (event) => setRunBase(event.target.value),
                  },
                  h('option', { value: 'standard' }, '标准基座'),
                  h('option', { value: 'custom' }, '自定义基座'),
                ),
              ),
            ),
            h(TaskPanel, {
              task: runTask,
              kind: runTitle,
              log: runStream.log,
              logLabel: runTitle,
              onClear: () => runStream.setLog([]),
              action: runActive
                ? h(
                    Btn,
                    { tone: 'danger', size: 'small', onClick: () => void stopRun(), disabled: Boolean(busy) },
                    busy === 'run-stop' ? '停止中…' : '停止运行',
                  )
                : null,
              emptyText: selectedProject
                ? '还没有运行任务。运行 Web、Android 或 iOS 后，日志会显示在这里。'
                : '先选择一个项目，再开始运行。',
            }),
          ),
          h(
            'section',
            { className: 'section devices-section', id: 'hbx-devices-section' },
            h(
              'div',
              { className: 'section-head' },
              h('h2', null, '设备与调试'),
              h(
                'div',
                { className: 'section-head-actions' },
                h('span', { className: 'section-note' }, '按平台汇总，失败项会单独提示'),
                h(
                  Btn,
                  {
                    tone: 'ghost',
                    size: 'small',
                    onClick: () => void fetchDevices(),
                    disabled: devicesBusy,
                  },
                  devicesBusy ? '检测中…' : '刷新设备',
                ),
              ),
            ),
            devicesError ? h('div', { className: 'inline-warning' }, devicesError) : null,
            platformErrors.length > 0
              ? h(
                  'div',
                  { className: 'inline-warning' },
                  `部分平台查询失败：${platformErrors
                    .map((item) => `${devicePlatformLabel(item.platform)}（${item.error}）`)
                    .join('；')}`,
                )
              : null,
            devicesBusy && devices.length === 0 ? h('div', { className: 'hint' }, '正在检测设备…') : null,
            !devicesBusy && devices.length === 0 && !devicesError && platformErrors.length === 0
              ? h(EmptyState, {
                  title: '未检测到设备',
                  hint: '连接设备并开启 USB 调试后点「刷新设备」重试。',
                })
              : null,
            devices.length > 0
              ? h(
                  'ul',
                  { className: 'device-list' },
                  devices.map((device) => {
                    const platform = device.platform || 'android'
                    const deviceName = device.name || device.id
                    return h(
                      'li',
                      { className: 'device-row', key: `${platform}:${device.id}` },
                      h(
                        'div',
                        { className: 'device-main' },
                        h(Dot, { tone: 'ok' }),
                        h(
                          'div',
                          null,
                          h(
                            'div',
                            { className: 'device-name' },
                            deviceName,
                            ' ',
                            h('span', { className: 'type-pill' }, devicePlatformLabel(platform)),
                          ),
                          h('div', { className: 'device-meta mono' }, device.id),
                        ),
                      ),
                      h(
                        'div',
                        { className: 'device-actions' },
                        h(
                          Btn,
                          {
                            size: 'small',
                            onClick: () => void screenshotDevice(device),
                            disabled: Boolean(busy) || !selectedProject,
                          },
                          busyShot(device) ? '截图中…' : '截图',
                        ),
                        h(
                          Btn,
                          {
                            size: 'small',
                            onClick: () => void restartDevice(device),
                            disabled: Boolean(busy) || !selectedProject,
                          },
                          busyRestart(device) ? '重启中…' : '重启 App',
                        ),
                        h(
                          Btn,
                          {
                            tone: 'ghost',
                            size: 'small',
                            onClick: () => void startDevLog(device),
                            disabled: Boolean(busy) || !selectedProject,
                          },
                          busyLog(device) ? '启动中…' : '跟随日志',
                        ),
                      ),
                    )
                  }),
                )
              : null,
            shot
              ? h(
                  'div',
                  { className: 'shot' },
                  h('div', { className: 'shot-title' }, `最近截图 · ${shot.device}`),
                  h('img', {
                    src: `${API}/screenshot?name=${encodeURIComponent(shot.name)}`,
                    alt: `设备截图（${shot.device}）`,
                  }),
                )
              : null,
            h(TaskPanel, {
              task: devLogTask,
              kind: devLogTitle,
              log: devStream.log,
              logLabel: '调试日志',
              onClear: () => devStream.setLog([]),
              action: devLogActive
                ? h(
                    Btn,
                    { tone: 'danger', size: 'small', onClick: () => void stopDevLog(), disabled: Boolean(busy) },
                    busy === 'devlog-stop' ? '停止中…' : '停止日志',
                  )
                : null,
              emptyText: '在设备行选择「跟随日志」后，这里会显示日志。',
            }),
          ),
        )
      }

      function renderDelivery() {
        const packRunning = deliveryTask?.kind === 'pack' && deliveryTask?.status === 'running'
        const panelTitle = deliveryTask
          ? deliveryTask.kind === 'publish'
            ? 'H5 发行任务'
            : deliveryTask.kind === 'pack'
              ? '云打包任务'
              : '交付任务'
          : deliveryMode === 'cloud'
            ? '云打包任务'
            : 'H5 发行任务'
        let statusText = ''
        if (packRunning) {
          statusText = packStatus
            ? `${packStatus.stage || '云打包'}${packStatus.message ? ` · ${packStatus.message}` : ''}`
            : '正在提交云端打包'
        } else if (deliveryTask?.kind === 'publish' && deliveryTask?.status === 'running') {
          statusText = '正在生成 H5 发行包'
        } else if (deliveryTask?.kind === 'pack' && deliveryTask?.status === 'succeeded') {
          statusText = '云打包任务已结束'
        } else if (deliveryTask?.kind === 'publish' && deliveryTask?.status === 'succeeded') {
          statusText = 'H5 发行任务已结束'
        }

        return h(
          'section',
          { className: 'section', id: 'hbx-panel-deliver', role: 'tabpanel', 'aria-labelledby': 'hbx-tab-deliver' },
          h(
            'div',
            { className: 'delivery-grid' },
            h(
              'div',
              { className: 'delivery-form' },
              h(
                'div',
                { className: 'mode-switch', role: 'group', 'aria-label': '交付方式' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'mode-btn',
                    'aria-pressed': deliveryMode === 'h5',
                    onClick: () => setDeliveryMode('h5'),
                  },
                  'H5 发行',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'mode-btn',
                    'aria-pressed': deliveryMode === 'cloud',
                    onClick: () => setDeliveryMode('cloud'),
                  },
                  '云打包',
                ),
              ),
              deliveryMode === 'h5'
                ? h(
                    'div',
                    null,
                    h('p', { className: 'mode-desc' }, '使用当前项目生成 H5 发行包。'),
                    h(
                      'div',
                      { className: 'context-line' },
                      h('span', { className: 'field-label' }, '项目'),
                      h('strong', null, selectedProjectName || '未选择'),
                    ),
                    h(
                      Btn,
                      {
                        tone: 'primary',
                        onClick: () => void startPublish(),
                        disabled: Boolean(busy) || !selectedProject,
                      },
                      busy === 'publish' ? '提交中…' : '发行 H5',
                    ),
                  )
                : h(
                    'div',
                    null,
                    h('p', { className: 'mode-desc' }, '提交到 DCloud 云端打包。Android 与 iOS 使用同一份项目配置。'),
                    h(
                      'div',
                      { className: 'context-line' },
                      h('span', { className: 'field-label' }, '项目'),
                      h('strong', null, selectedProjectName || '未选择'),
                    ),
                    h('label', { className: 'field-label', htmlFor: 'hbx-pack-platform' }, '平台'),
                    h('input', {
                      id: 'hbx-pack-platform',
                      type: 'text',
                      value: packPlatform,
                      onChange: (event) => setPackPlatform(event.target.value),
                      placeholder: 'android',
                      autoComplete: 'off',
                      spellCheck: false,
                    }),
                    h('p', { className: 'hint' }, '多个平台用逗号分隔，例如 android,ios。'),
                    h(
                      'div',
                      { className: 'submit-row' },
                      h(
                        Btn,
                        {
                          tone: 'primary',
                          onClick: () => void startPack(),
                          disabled: Boolean(busy) || !selectedProject,
                        },
                        busy === 'pack-start' ? '提交中…' : '提交云打包',
                      ),
                    ),
                  ),
              h(
                'p',
                { className: 'delivery-note' },
                '一次只运行一个交付任务；运行中的任务会固定在右侧。',
              ),
            ),
            h(
              'div',
              { className: 'delivery-task' },
              h(TaskPanel, {
                panelTitle,
                task: deliveryTask,
                statusText,
                log: deliveryStream.log,
                logLabel: '交付任务日志',
                onClear: () => deliveryStream.setLog([]),
                action: packRunning
                  ? h(
                      Btn,
                      { tone: 'danger', size: 'small', onClick: () => void cancelPack(), disabled: Boolean(busy) },
                      busy === 'pack-cancel' ? '取消中…' : '取消云端打包',
                    )
                  : null,
                emptyText: '还没有交付任务。选择左侧方式开始。',
              }),
            ),
          ),
        )
      }

      function renderPlugins() {
        const pluginTaskTitle = pluginTask
          ? `${pluginTask.meta?.id || marketId || ''}${pluginTaskNote ? ` · ${pluginTaskNote}` : ''}`
          : ''
        const info = marketInfo
        const installedInfo = info ? marketPlugins.find((plugin) => plugin.id === info.id) : null
        const infoMeta = []
        if (info) {
          if (info.version) infoMeta.push(`版本 ${info.version}`)
          if (info.pluginId) infoMeta.push(`市场 ID ${info.pluginId}`)
          if (installedInfo) {
            infoMeta.push(
              installedInfo.version === info.version
                ? '已安装'
                : `已安装 ${installedInfo.version}，可更新`,
            )
          } else {
            infoMeta.push('未安装')
          }
        }

        return h(
          'section',
          { className: 'section', id: 'hbx-panel-plugins', role: 'tabpanel', 'aria-labelledby': 'hbx-tab-plugins' },
          h(
            'div',
            { className: 'market-grid' },
            h(
              'section',
              { className: 'installed' },
              h(
                'div',
                { className: 'section-head' },
                h('h2', null, '已安装插件'),
                h('span', { className: 'section-note' }, `${marketPlugins.length} 个`),
              ),
              pluginsError ? h('div', { className: 'inline-warning' }, pluginsError) : null,
              marketPlugins.length === 0
                ? h(EmptyState, {
                    title: '还没有安装插件',
                    hint: '从右侧安装第一个插件。安装完成后，它会出现在这里。',
                  })
                : h(
                    'ul',
                    { className: 'plugin-list' },
                    marketPlugins.map((plugin) => {
                      const confirming = pluginRemoveId === plugin.id
                      return h(
                        'li',
                        { className: 'plugin-row', key: plugin.id },
                        h(
                          'div',
                          { className: 'plugin-header' },
                          h(
                            'div',
                            { className: 'plugin-main' },
                            h(
                              'div',
                              { className: 'plugin-name' },
                              plugin.name || plugin.id,
                              plugin.version
                                ? h('span', { className: 'plugin-version' }, plugin.version)
                                : null,
                            ),
                            h('div', { className: 'plugin-id mono' }, plugin.id),
                          ),
                          h(
                            Btn,
                            {
                              tone: 'danger',
                              size: 'small',
                              onClick: () => openPluginRemove(plugin),
                              disabled: Boolean(busy),
                              dataFocus: `plugin-uninstall-${plugin.id}`,
                            },
                            '卸载',
                          ),
                        ),
                        confirming
                          ? h(
                              'div',
                              { className: 'plugin-confirm' },
                              h(
                                'p',
                                null,
                                '卸载后插件不再加载，并从 HBuilderX 插件目录移走；原目录会保留为备份。',
                              ),
                              h(
                                'div',
                                { className: 'confirm-actions' },
                                h(
                                  Btn,
                                  {
                                    tone: 'danger',
                                    size: 'small',
                                    onClick: () => void removePlugin(plugin),
                                    disabled: Boolean(busy),
                                    dataFocus: `plugin-confirm-${plugin.id}`,
                                  },
                                  busy === 'pluginRemove' ? '卸载中…' : '卸载插件',
                                ),
                                h(
                                  Btn,
                                  {
                                    tone: 'ghost',
                                    size: 'small',
                                    onClick: () => cancelPluginRemove(plugin),
                                  },
                                  '保留',
                                ),
                              ),
                            )
                          : null,
                      )
                    }),
                  ),
            ),
            h(
              'section',
              { className: 'install-side' },
              h(
                'div',
                { className: 'section-head' },
                h('h2', null, '安装或更新'),
                h('span', { className: 'section-note' }, '从插件 ID 开始'),
              ),
              h(
                'form',
                { className: 'form-stack', onSubmit: (event) => void installPlugin(event) },
                h(
                  'div',
                  null,
                  h('label', { className: 'field-label', htmlFor: 'hbx-plugin-id' }, '插件 ID'),
                  h(
                    'div',
                    { className: 'input-row' },
                    h('input', {
                      id: 'hbx-plugin-id',
                      type: 'text',
                      value: marketId,
                      onChange: (event) => {
                        setMarketId(event.target.value)
                        setMarketInfo(null)
                      },
                      placeholder: 'compile-typescript',
                      autoComplete: 'off',
                      spellCheck: false,
                    }),
                    h(
                      Btn,
                      {
                        onClick: () => void queryPlugin(),
                        disabled: Boolean(busy) || !marketId.trim(),
                      },
                      busy === 'plugin-query' ? '查询中…' : '查询',
                    ),
                  ),
                ),
                info
                  ? h(
                      'div',
                      { className: 'plugin-info' },
                      h('div', { className: 'plugin-info-name' }, installedInfo?.name || info.id),
                      h('div', { className: 'plugin-info-meta' }, infoMeta.join(' · ')),
                    )
                  : null,
                h(
                  'div',
                  null,
                  h('label', { className: 'field-label', htmlFor: 'hbx-plugin-url' }, '下载地址（可选）'),
                  h('input', {
                    id: 'hbx-plugin-url',
                    type: 'text',
                    value: marketUrl,
                    onChange: (event) => setMarketUrl(event.target.value),
                    placeholder: 'https://…zip',
                    autoComplete: 'off',
                    spellCheck: false,
                  }),
                  h(
                    'p',
                    { className: 'hint' },
                    '只填 ID 时会尝试读取市场页面；如果市场要求登录 DCloud 账号，安装会失败。直链 zip 只解析下载地址，插件 ID 仍需填写。',
                  ),
                ),
                h(
                  'div',
                  { className: 'form-actions' },
                  h(
                    Btn,
                    {
                      tone: 'primary',
                      block: true,
                      type: 'submit',
                      disabled: Boolean(busy) || !marketId.trim(),
                    },
                    busy === 'plugin-install' ? '安装中…' : '安装或更新',
                  ),
                ),
              ),
            ),
          ),
          pluginTaskId
            ? h(
                'section',
                { className: 'section market-task' },
                h(TaskPanel, {
                  panelTitle: '安装任务',
                  task: pluginTask,
                  statusText: pluginTaskTitle,
                  log: pluginStream.log,
                  logLabel: '安装任务日志',
                  onClear: () => pluginStream.setLog([]),
                  emptyText: '还没有安装任务。',
                }),
                pluginTask?.status === 'failed'
                  ? h('p', { className: 'hint' }, '可填写 https 直链 zip 重试，或登录 DCloud 账号后重试。')
                  : null,
              )
            : null,
        )
      }

      function renderEnv() {
        const selfTone = selfCheck.status === 'fail' ? 'error' : selfCheck.status === 'warn' ? 'warn' : 'success'
        const selfLabel = selfCheck.status === 'fail' ? '需要处理' : selfCheck.status === 'warn' ? '有警告' : '全部通过'
        const servicePillTone = service.running ? 'success' : service.stale ? 'warn' : 'idle'
        const servicePillLabel = service.running ? '运行中' : service.stale ? '锁残留' : '未运行'
        let updateText = '尚未检查更新'
        if (update?.status === 'running') {
          updateText = `正在${PHASES[update.phase] || update.phase || '更新'}${update.version ? ` → ${update.version}` : ''}`
        } else if (update?.status === 'succeeded') {
          updateText = `更新完成：${update.from || '?'} → ${update.version || '?'}`
        } else if (update?.status === 'up-to-date') {
          updateText = '已是最新版本'
        } else if (update?.status === 'cancelled') {
          updateText = '已取消更新'
        } else if (update?.status === 'failed') {
          updateText = `更新失败：${update.error || '原因未知'}`
        } else if (check) {
          updateText = check.upToDate
            ? `已是最新版本（远端 ${check.latest}）`
            : `发现新版本 ${check.latest}（${check.channel === 'alpha' ? 'alpha' : '正式版'}）`
        }
        let installTaskText = ''
        if (installTask?.status === 'running') {
          installTaskText = `正在${PHASES[installTask.phase] || installTask.phase || '安装'} → ${installTask.root || ''}`
        } else if (installTask?.status === 'succeeded') {
          installTaskText = `安装完成：${installTask.version || '未知版本'}（${installTask.root || ''}）`
        } else if (installTask?.status === 'cancelled') {
          installTaskText = '已取消安装'
        } else if (installTask?.status === 'failed') {
          installTaskText = `安装失败：${installTask.error || '原因未知'}`
        }

        return h(
          'section',
          { className: 'section', id: 'hbx-panel-env', role: 'tabpanel', 'aria-labelledby': 'hbx-tab-env' },
          h(
            'section',
            { className: 'section env-section', id: 'hbx-install-section' },
            h(
              'div',
              { className: 'section-head' },
              h('h2', null, '安装与更新'),
              h('span', { className: 'section-note' }, '登记已有目录，或下载安装'),
            ),
            h(
              'div',
              { className: 'install-grid' },
              h(
                'div',
                { className: 'install-main' },
                activeInstall
                  ? h(
                      'div',
                      { className: 'install-current' },
                      h(
                        'div',
                        { className: 'install-version' },
                        `HBuilderX ${activeInstall.version || '版本未知'}`,
                      ),
                      h(
                        'dl',
                        { className: 'install-facts' },
                        h(
                          'div',
                          null,
                          h('dt', null, '通道'),
                          h('dd', null, activeInstall.channel || 'release'),
                        ),
                        h(
                          'div',
                          null,
                          h('dt', null, '目录'),
                          h('dd', { className: 'mono' }, activeInstall.root || '—'),
                        ),
                      ),
                      h(
                        'div',
                        { className: 'install-actions' },
                        h(
                          Btn,
                          {
                            size: 'small',
                            onClick: () => void refreshVersion(),
                            disabled: Boolean(busy) || !service.running,
                            title: service.running ? '从 CLI 读取当前版本' : '先启动服务再刷新版本',
                          },
                          busy === 'refresh-version' ? '刷新中…' : '刷新版本',
                        ),
                      ),
                    )
                  : h(EmptyState, {
                      title: '还没有登记安装',
                      hint: '在右侧添加已有安装目录，或下载安装到新目录。',
                    }),
                activeInstall
                  ? h(
                      'div',
                      { className: 'update-row' },
                      h(
                        'div',
                        { className: 'update-copy' },
                        h('div', null, updateText),
                        update?.status === 'running'
                          ? h(ProgressBar, { received: update.received, total: update.total })
                          : null,
                      ),
                      h(
                        'div',
                        { className: 'install-actions' },
                        h(
                          Btn,
                          {
                            size: 'small',
                            onClick: () => void checkUpdate(),
                            disabled: Boolean(busy) || update?.status === 'running',
                          },
                          busy === 'check-update' ? '检查中…' : '检查更新',
                        ),
                        check && !check.upToDate && update?.status !== 'running'
                          ? h(
                              Btn,
                              {
                                size: 'small',
                                onClick: () => void startUpdate(),
                                disabled: Boolean(busy) || installTask?.status === 'running',
                              },
                              busy === 'update-start' ? '启动中…' : `更新到 ${check.latest}`,
                            )
                          : null,
                        update?.status === 'running'
                          ? h(
                              Btn,
                              {
                                tone: 'danger',
                                size: 'small',
                                onClick: () => void cancelUpdate(),
                                disabled: Boolean(busy),
                              },
                              busy === 'update-cancel' ? '取消中…' : '取消更新',
                            )
                          : null,
                      ),
                    )
                  : null,
                h('div', { className: 'subhead' }, '其他安装'),
                otherInstalls.length === 0
                  ? h('p', { className: 'hint' }, '没有其他已登记的安装。')
                  : otherInstalls.map((install) => {
                      const confirming = removeInstallId === install.id
                      return h(
                        'div',
                        { className: 'install-row', key: install.id },
                        h(
                          'div',
                          { className: 'install-row-head' },
                          h(
                            'div',
                            { className: 'install-row-name' },
                            install.version || '未探测到版本',
                            h('span', { className: 'mono' }, install.root || '—'),
                          ),
                          h(
                            'div',
                            { className: 'install-row-actions' },
                            h(
                              Btn,
                              {
                                size: 'small',
                                onClick: () => void activateInstall(install),
                                disabled: Boolean(busy),
                              },
                              busy === `activate:${install.id}` ? '启用中…' : '启用',
                            ),
                            h(
                              Btn,
                              {
                                tone: 'ghost',
                                size: 'small',
                                onClick: () => openRemoveInstall(install),
                                disabled: Boolean(busy),
                                dataFocus: `install-uninstall-${install.id}`,
                              },
                              '移除',
                            ),
                          ),
                        ),
                        confirming
                          ? h(
                              'div',
                              { className: 'plugin-confirm' },
                              h(
                                'p',
                                null,
                                '从注册表移除此安装。勾选后同时删除目录以释放磁盘；删除在用安装会被拒绝。',
                              ),
                              h(
                                'label',
                                { className: 'check-line' },
                                h('input', {
                                  type: 'checkbox',
                                  checked: deleteFiles,
                                  onChange: (event) => setDeleteFiles(event.target.checked),
                                }),
                                `同时删除 ${install.root || '该目录'}`,
                              ),
                              h(
                                'div',
                                { className: 'confirm-actions' },
                                h(
                                  Btn,
                                  {
                                    tone: 'danger',
                                    size: 'small',
                                    onClick: () => void confirmRemoveInstall(install),
                                    disabled: Boolean(busy),
                                    dataFocus: `install-confirm-${install.id}`,
                                  },
                                  busy === 'install-remove' ? '移除中…' : '移除安装',
                                ),
                                h(
                                  Btn,
                                  {
                                    tone: 'ghost',
                                    size: 'small',
                                    onClick: () => cancelRemoveInstall(install),
                                  },
                                  '保留',
                                ),
                              ),
                            )
                          : null,
                      )
                    }),
              ),
              h(
                'div',
                { className: 'install-side' },
                h('div', { className: 'subhead', style: { marginTop: 0 } }, '其他来源'),
                detected
                  ? h(
                      'div',
                      { className: 'detected-row' },
                      h(
                        'div',
                        { className: 'detected-copy' },
                        `检测到未登记的安装 ${detected.version || ''}`,
                        h('span', { className: 'mono' }, detected.root || ''),
                      ),
                      h(
                        Btn,
                        { size: 'small', onClick: () => void registerDetected(), disabled: Boolean(busy) },
                        busy === 'install-add' ? '登记中…' : '登记',
                      ),
                    )
                  : null,
                h(
                  'div',
                  { className: 'side-form' },
                  h(
                    'div',
                    { className: 'side-field' },
                    h('label', { className: 'field-label', htmlFor: 'hbx-existing-path' }, '已有安装目录'),
                    h(
                      'div',
                      { className: 'input-row' },
                      h('input', {
                        id: 'hbx-existing-path',
                        type: 'text',
                        value: draftPath,
                        onChange: (event) => setDraftPath(event.target.value),
                        placeholder: '/path/to/HBuilderX',
                        autoComplete: 'off',
                        spellCheck: false,
                      }),
                      h(
                        Btn,
                        {
                          onClick: () => void addExisting(),
                          disabled: Boolean(busy) || !draftPath.trim(),
                        },
                        busy === 'install-add' ? '添加中…' : '添加目录',
                      ),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'side-field' },
                    h('label', { className: 'field-label', htmlFor: 'hbx-download-path' }, '下载安装到'),
                    h(
                      'div',
                      { className: 'input-row' },
                      h('input', {
                        id: 'hbx-download-path',
                        type: 'text',
                        value: downloadPath,
                        onChange: (event) => setDownloadPath(event.target.value),
                        placeholder: '/home/you/.local/opt/HBuilderX',
                        autoComplete: 'off',
                        spellCheck: false,
                      }),
                      h(
                        Btn,
                        {
                          tone: 'primary',
                          onClick: () => void downloadInstall(),
                          disabled:
                            Boolean(busy) ||
                            !downloadPath.trim() ||
                            installTask?.status === 'running',
                        },
                        busy === 'install-create' ? '启动中…' : '下载安装',
                      ),
                    ),
                    h('p', { className: 'hint' }, '下载 zip 后解压安装；不会覆盖当前在用安装。'),
                  ),
                ),
                installTask && installTaskText
                  ? h(
                      'div',
                      { className: 'task-note' },
                      h(
                        'div',
                        { className: 'task-note-head' },
                        h('span', null, '安装任务'),
                        installTask.status === 'running'
                          ? h(
                              Btn,
                              {
                                tone: 'danger',
                                size: 'small',
                                onClick: () => void cancelInstall(),
                                disabled: Boolean(busy),
                              },
                              busy === 'install-cancel' ? '取消中…' : '取消安装',
                            )
                          : null,
                      ),
                      h(
                        'div',
                        {
                          className:
                            installTask.status === 'failed'
                              ? 'task-note-text error'
                              : 'task-note-text',
                        },
                        installTaskText,
                      ),
                      installTask.status === 'running'
                        ? h(ProgressBar, { received: installTask.received, total: installTask.total })
                        : null,
                    )
                  : null,
              ),
            ),
          ),
          h(
            'section',
            { className: 'section env-section' },
            h(
              'div',
              { className: 'env-two' },
              h(
                'section',
                { id: 'hbx-service-section' },
                h(
                  'div',
                  { className: 'section-head' },
                  h('h2', null, '服务'),
                  h(Pill, { tone: servicePillTone }, servicePillLabel),
                ),
                h(
                  'dl',
                  { className: 'facts' },
                  h(
                    'div',
                    null,
                    h('dt', null, 'PID'),
                    h('dd', { className: 'mono' }, service.running ? String(service.pid || '—') : '—'),
                  ),
                  h(
                    'div',
                    null,
                    h('dt', null, '控制管道'),
                    h('dd', { className: 'mono' }, service.ctl || '—'),
                  ),
                  h(
                    'div',
                    null,
                    h('dt', null, '锁文件'),
                    h('dd', null, service.lockPresent ? '存在' : '无'),
                  ),
                ),
                h(
                  'div',
                  { className: 'install-actions' },
                  service.running
                    ? h(
                        Btn,
                        {
                          tone: 'danger',
                          size: 'small',
                          onClick: () => void stopService(),
                          disabled: Boolean(busy),
                        },
                        busy === 'service-stop' ? '停止中…' : '停止服务',
                      )
                    : h(
                        Btn,
                        {
                          tone: 'primary',
                          size: 'small',
                          onClick: () => void startService(),
                          disabled: Boolean(busy),
                        },
                        busy === 'service-start' ? '启动中…' : '启动服务',
                      ),
                ),
              ),
              h(
                'section',
                { id: 'hbx-account-section' },
                h(
                  'div',
                  { className: 'section-head' },
                  h('h2', null, '账号'),
                  h(
                    Pill,
                    { tone: account.loggedIn ? 'success' : 'warn' },
                    account.loggedIn ? '已登录' : '未登录',
                  ),
                ),
                account.loggedIn
                  ? h(
                      'div',
                      { className: 'account-body' },
                      h(
                        'dl',
                        { className: 'facts' },
                        h(
                          'div',
                          null,
                          h('dt', null, '账号'),
                          h('dd', null, account.account || '—'),
                        ),
                      ),
                      h(
                        'div',
                        { className: 'account-actions' },
                        h(
                          Btn,
                          {
                            onClick: () => void logoutAccount(),
                            disabled: Boolean(busy),
                          },
                          busy === 'account-logout' ? '退出中…' : '退出登录',
                        ),
                      ),
                      accountError
                        ? h('p', { className: 'account-error', role: 'alert' }, accountError)
                        : null,
                      h('p', { className: 'hint' }, '云打包与发行需要登录 DCloud 账号。'),
                    )
                  : h(
                      'div',
                      { className: 'account-body' },
                      h(
                        'form',
                        { className: 'side-form account-form', onSubmit: loginAccount },
                        h(
                          'div',
                          { className: 'side-field' },
                          h(
                            'label',
                            { className: 'field-label', htmlFor: 'hbx-account-username' },
                            'DCloud 账号',
                          ),
                          h('input', {
                            id: 'hbx-account-username',
                            type: 'text',
                            value: loginUsername,
                            onChange: (event) => {
                              setLoginUsername(event.target.value)
                              if (accountError) setAccountError('')
                            },
                            placeholder: '邮箱 / 手机号',
                            autoComplete: 'username',
                            spellCheck: false,
                            disabled: Boolean(busy),
                          }),
                        ),
                        h(
                          'div',
                          { className: 'side-field' },
                          h(
                            'label',
                            { className: 'field-label', htmlFor: 'hbx-account-password' },
                            '密码',
                          ),
                          h('input', {
                            id: 'hbx-account-password',
                            type: 'password',
                            value: loginPassword,
                            onChange: (event) => {
                              setLoginPassword(event.target.value)
                              if (accountError) setAccountError('')
                            },
                            placeholder: '密码',
                            autoComplete: 'current-password',
                            spellCheck: false,
                            disabled: Boolean(busy),
                          }),
                        ),
                        h(
                          'label',
                          { className: 'check-line' },
                          h('input', {
                            type: 'checkbox',
                            checked: loginGlobal,
                            onChange: (event) => setLoginGlobal(event.target.checked),
                            disabled: Boolean(busy),
                          }),
                          '国际区账号',
                        ),
                        accountError
                          ? h(
                              'p',
                              { className: 'account-error', id: 'hbx-account-error', role: 'alert' },
                              accountError,
                            )
                          : null,
                        h(
                          Btn,
                          {
                            type: 'submit',
                            tone: 'primary',
                            block: true,
                            disabled: Boolean(busy),
                          },
                          busy === 'account-login' ? '登录中…' : '登录',
                        ),
                      ),
                      h('p', { className: 'hint' }, '云打包与发行需要登录 DCloud 账号。'),
                    ),
              ),
            ),
          ),
          h(
            'section',
            { className: 'section env-section' },
            h(
              'div',
              { className: 'section-head' },
              h('h2', null, '自检'),
              h(Pill, { tone: selfTone }, selfLabel),
            ),
            h(
              'div',
              { className: 'checks-grid' },
              (selfCheck.items || []).map((item) =>
                h(
                  'div',
                  { className: 'check', key: item.id },
                  h(Dot, { tone: item.level === 'ok' ? 'ok' : item.level === 'fail' ? 'error' : 'warn' }),
                  h(
                    'div',
                    null,
                    h('div', { className: 'check-label' }, item.label),
                    h('div', { className: 'check-detail' }, item.detail),
                  ),
                ),
              ),
            ),
          ),
          h(
            'section',
            { className: 'section env-section' },
            h(
              'div',
              { className: 'section-head' },
              h('h2', null, '数据与关于'),
              h('span', { className: 'section-note' }, 'hbx-desktop'),
            ),
            h(
              'dl',
              { className: 'facts' },
              h(
                'div',
                null,
                h('dt', null, '数据目录'),
                h('dd', { className: 'mono' }, state.dataDir || '—'),
              ),
              h(
                'div',
                null,
                h('dt', null, '平台'),
                h('dd', null, state.host?.platform || '—'),
              ),
              h(
                'div',
                null,
                h('dt', null, 'Node'),
                h('dd', { className: 'mono' }, state.host?.node || '—'),
              ),
              h(
                'div',
                null,
                h('dt', null, 'DISPLAY'),
                h('dd', { className: 'mono' }, state.host?.display || '未设置'),
              ),
              h(
                'div',
                null,
                h('dt', null, '插件版本'),
                h('dd', null, state.plugin?.version || '—'),
              ),
            ),
            h(
              'p',
              { className: 'about-note' },
              '所有安装、运行和发布操作都由本机 HBuilderX CLI 执行。',
            ),
          ),
        )
      }

      const panel =
        view === 'dev'
          ? renderDev()
          : view === 'deliver'
            ? renderDelivery()
            : view === 'plugins'
              ? renderPlugins()
              : renderEnv()

      return h(
        'div',
        { className: 'hbx' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        renderHeader(),
        error
          ? h(
              'div',
              { className: 'global-error', role: 'alert' },
              h('span', null, error),
              h(
                'button',
                {
                  type: 'button',
                  className: 'error-dismiss',
                  onClick: () => setError(''),
                  'aria-label': '关闭错误提示',
                },
                '×',
              ),
            )
          : null,
        renderTabs(),
        h('div', { className: 'content' }, panel),
        toast
          ? h(
              'div',
              {
                className: `toast show${toast.isError ? ' error' : ''}`,
                role: toast.isError ? 'alert' : 'status',
                'aria-live': toast.isError ? 'assertive' : 'polite',
              },
              toast.message,
            )
          : null,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: 'hbx', order: 90, label: () => 'HBuilderX' }, HbxIcon),
        )
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'hbx' }, Overview))
        ctx.slots.inject('conversation.view', () =>
          ctx.slots.register(
            {
              name: 'conversation.view',
              id: 'hbx',
              order: 50,
              label: () => 'HBuilderX',
            },
            HbxConversationView,
          ),
        )
      },
    }
  },
})
