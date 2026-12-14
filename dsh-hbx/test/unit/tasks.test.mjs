import assert from 'node:assert/strict'
import test from 'node:test'
import { TaskManager } from '../../host/tasks.js'

test('task keeps a bounded ring and streams lines', () => {
  const manager = new TaskManager({ maxLines: 3 })
  const task = manager.create('command', { name: 'x' })
  const seen = []
  const stop = task.subscribe((payload) => seen.push(payload))
  for (const line of ['a', 'b', 'c', 'd']) task.addLine(line)
  assert.deepEqual(task.lines.map((entry) => entry.line), ['b', 'c', 'd'])
  assert.equal(seen.filter((item) => item.type === 'line').length, 4)
  assert.deepEqual(task.linesSince(2).map((entry) => entry.line), ['c', 'd'])
  task.finish('succeeded', { receipt: { ok: true } })
  assert.equal(seen.at(-1).type, 'end')
  assert.equal(manager.list()[0].status, 'succeeded')
  stop()
})

test('manager tracks running long tasks', () => {
  const manager = new TaskManager()
  const run = manager.create('run', { platform: 'web' })
  manager.create('command', { name: 'project list' }).finish('succeeded')
  assert.equal(manager.runningOf(['run'])?.id, run.id)
  run.finish('cancelled')
  assert.equal(manager.runningOf(['run']), undefined)
})
