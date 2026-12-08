const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { valid, normalizeItems, ReminderScheduler } = require('./reminders.cjs')

function fakeTimers() {
  let nextId = 1
  const timers = new Map()
  return {
    timers,
    setTimer(callback, delay) {
      const timer = { id: nextId++, callback, delay, cancelled: false, unref() {} }
      timers.set(timer.id, timer)
      return timer
    },
    clearTimer(timer) {
      timer.cancelled = true
      timers.delete(timer.id)
    },
    run(timer) {
      timers.delete(timer.id)
      timer.callback()
    },
  }
}

test('校验本地提醒字段与未来时间窗口', () => {
  assert.equal(valid({ id: 'one', title: '番剧', body: '第 1 集', triggerAt: 20_000 }), true)
  assert.equal(valid({ id: '', title: '番剧', body: '', triggerAt: 20_000 }), false)
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sanye-reminder-test-'))
  const scheduler = new ReminderScheduler(path.join(directory, 'reminders.json'), { now: () => 10_000, maxDelay: 1_000 })
  assert.throws(() => scheduler.schedule({ id: 'one', title: '番剧', body: '', triggerAt: 20_000 }), /未来一年/)
})

test('提醒可持久化、恢复与取消', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sanye-reminder-persist-'))
  const file = path.join(directory, 'reminders.json')
  let now = 1_000_000
  const scheduler = new ReminderScheduler(file, { now: () => now, maxDelay: 60_000 })
  scheduler.schedule({ id: 'one', title: '番剧', body: '第 1 集', triggerAt: now + 120_000 })
  const restored = new ReminderScheduler(file, { now: () => now, maxDelay: 60_000 })
  assert.equal(restored.items.length, 1)
  restored.cancel('one')
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).length, 0)
})

test('超过单次定时上限时按片段重新校准，不会提前通知', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sanye-reminder-chunk-'))
  const file = path.join(directory, 'reminders.json')
  const clock = fakeTimers()
  let now = 1_000_000
  let notified = 0
  const scheduler = new ReminderScheduler(file, {
    now: () => now, maxDelay: 10_000,
    setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    notify: () => notified++,
  })
  scheduler.schedule({ id: 'long', title: '番剧', body: '第 1 集', triggerAt: now + 50_000 })
  let timer = scheduler.timers.get('long')
  for (let index = 0; index < 4; index++) {
    now += 10_000
    clock.run(timer)
    assert.equal(notified, 0)
    timer = scheduler.timers.get('long')
  }
  now += 10_000
  clock.run(timer)
  assert.equal(notified, 1)
  assert.equal(scheduler.items.length, 0)
})

test('取消和重复登记只保留最新定时器，旧回调不能再次通知', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sanye-reminder-race-'))
  const file = path.join(directory, 'reminders.json')
  const clock = fakeTimers()
  let now = 1_000_000
  let notified = 0
  const scheduler = new ReminderScheduler(file, {
    now: () => now, maxDelay: 10_000,
    setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    notify: () => notified++,
  })
  scheduler.schedule({ id: 'same', title: '番剧', body: '第 1 集', triggerAt: now + 60_000 })
  const old = scheduler.timers.get('same')
  scheduler.schedule({ id: 'same', title: '番剧', body: '第 1 集', triggerAt: now + 60_000 })
  assert.equal(scheduler.items.length, 1)
  clock.run(old)
  assert.equal(notified, 0)
  const current = scheduler.timers.get('same')
  scheduler.cancel('same')
  assert.equal(scheduler.timers.get('same'), undefined)
  clock.run(current)
  assert.equal(notified, 0)
})

test('系统时钟回拨会重新等待，同名旧文件只恢复最新条目并清理过期项', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sanye-reminder-clock-'))
  const file = path.join(directory, 'reminders.json')
  const clock = fakeTimers()
  let now = 1_000_000
  let notified = 0
  const scheduler = new ReminderScheduler(file, {
    now: () => now, maxDelay: 10_000,
    setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    notify: () => notified++,
  })
  scheduler.schedule({ id: 'clock', title: '番剧', body: '第 1 集', triggerAt: now + 60_000 })
  now -= 20_000
  clock.run(scheduler.timers.get('clock'))
  assert.equal(notified, 0)
  assert.equal(scheduler.items.length, 1)

  fs.writeFileSync(file, JSON.stringify([
    { id: 'same', title: '旧', body: '', triggerAt: now + 40_000 },
    { id: 'same', title: '新', body: '', triggerAt: now + 80_000 },
    { id: 'expired', title: '过期', body: '', triggerAt: now - 1 },
  ]))
  const restored = new ReminderScheduler(file, { now: () => now, maxDelay: 10_000 })
  restored.restore()
  assert.equal(restored.items.length, 1)
  assert.equal(restored.items[0].title, '新')
})

test('持久化归一化会丢弃非法和重复条目', () => {
  const normalized = normalizeItems([
    { id: 'one', title: '旧', body: '', triggerAt: 20_000 },
    { id: 'one', title: '新', body: '', triggerAt: 30_000 },
    { id: '', title: '非法', body: '', triggerAt: 30_000 },
  ])
  assert.deepEqual(normalized, [{ id: 'one', title: '新', body: '', triggerAt: 30_000 }])
})
