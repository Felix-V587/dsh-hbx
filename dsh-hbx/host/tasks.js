import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { dataRoot } from './paths.js'
import { ensureDir } from './store.js'

/**
 * One command execution. Lines are kept in a bounded ring for the page, the
 * complete stream goes to a task log file, and subscribers receive live lines
 * for SSE delivery.
 */
export class Task {
  constructor({ id, kind, meta = {}, maxLines = 5000 }) {
    this.id = id
    this.kind = kind
    this.meta = meta
    this.status = 'running'
    this.phase = 'running'
    this.startedAt = Date.now()
    this.endedAt = 0
    this.exitCode = null
    this.error = ''
    this.receipt = null
    this.warnings = []
    this.handle = null
    this.cancelRequested = false
    this.maxLines = maxLines
    this.lines = []
    this.seq = 0
    this.subscribers = new Set()
    this.logPath = join(dataRoot(), 'tasks', `${id}.log`)
    ensureDir(join(dataRoot(), 'tasks'))
    this.sink = createWriteStream(this.logPath, { flags: 'a', mode: 0o600 })
    // The log file is a convenience: a deleted data directory or a full disk
    // must not crash the host with an unhandled stream error.
    this.sink.on('error', () => {})
  }

  addLine(line) {
    const entry = { seq: (this.seq += 1), line: String(line).slice(0, 4000), at: Date.now() }
    this.lines.push(entry)
    if (this.lines.length > this.maxLines) this.lines.shift()
    try {
      this.sink.write(`${entry.line}\n`)
    } catch {
      /* log file is best effort */
    }
    for (const notify of this.subscribers) {
      try {
        notify({ type: 'line', entry })
      } catch {
        /* a broken subscriber must not stop the command */
      }
    }
    return entry
  }

  subscribe(notify) {
    this.subscribers.add(notify)
    return () => this.subscribers.delete(notify)
  }

  linesSince(seq) {
    return this.lines.filter((entry) => entry.seq > seq)
  }

  cancel() {
    this.cancelRequested = true
    try {
      this.handle?.terminate()
    } catch {
      /* already gone */
    }
  }

  finish(status, extra = {}) {
    if (this.status !== 'running') return
    this.status = status
    this.endedAt = Date.now()
    Object.assign(this, extra)
    try {
      this.sink.end()
    } catch {
      /* ignore */
    }
    for (const notify of this.subscribers) {
      try {
        notify({ type: 'end', task: this.snapshot() })
      } catch {
        /* ignore */
      }
    }
    this.subscribers.clear()
  }

  snapshot() {
    return {
      id: this.id,
      kind: this.kind,
      meta: this.meta,
      status: this.status,
      phase: this.phase,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      exitCode: this.exitCode,
      error: this.error,
      receipt: this.receipt,
      warnings: this.warnings,
      lineCount: this.seq,
      logPath: this.logPath,
    }
  }
}

export class TaskManager {
  constructor({ maxLines = 5000, keep = 20 } = {}) {
    this.maxLines = maxLines
    this.keep = keep
    this.tasks = []
  }

  create(kind, meta) {
    const task = new Task({ id: randomUUID().slice(0, 8), kind, meta, maxLines: this.maxLines })
    this.tasks.unshift(task)
    this.trim()
    return task
  }

  get(id) {
    return this.tasks.find((task) => task.id === id)
  }

  list() {
    return this.tasks.map((task) => task.snapshot())
  }

  runningOf(kinds) {
    const allowed = new Set(kinds)
    return this.tasks.find((task) => task.status === 'running' && allowed.has(task.kind))
  }

  trim() {
    const finished = this.tasks.filter((task) => task.status !== 'running')
    for (const task of finished.slice(this.keep)) {
      const index = this.tasks.indexOf(task)
      if (index >= 0) this.tasks.splice(index, 1)
    }
  }
}
