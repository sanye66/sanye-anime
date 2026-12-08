const fs = require('node:fs')
const path = require('node:path')
const DEFAULT_RECHECK_MS = 60_000

class ReminderScheduler {
  constructor(file, {
    notify, notification, now = () => Date.now(), maxDelay = DEFAULT_RECHECK_MS,
    setTimer = setTimeout, clearTimer = clearTimeout,
  } = {}) {
    this.file = file
    this.notify = notify
    this.notification = notification
    this.now = now
    this.maxDelay = Number.isFinite(maxDelay) && maxDelay > 0
      ? Math.min(maxDelay, 2_147_483_647)
      : DEFAULT_RECHECK_MS
    this.startTimer = setTimer
    this.stopTimer = clearTimer
    this.timers = new Map()
    this.items = this.load()
  }

  load() {
    try {
      const value = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return normalizeItems(value)
    } catch { return [] }
  }

  supported() { return Boolean(this.notification?.isSupported?.()) }

  schedule(item) {
    if (!valid(item)) throw new Error('提醒参数无效')
    const current = this.now()
    if (item.triggerAt < current + 30_000 || item.triggerAt > current + 370 * 24 * 60 * 60 * 1000) throw new Error('提醒时间需在未来一年内')
    const accepted = { id: item.id, title: item.title, body: item.body, triggerAt: item.triggerAt }
    const next = normalizeItems([...this.items.filter(existing => existing.id !== item.id), accepted])
    this.persist(next)
    this.items = next
    this.clearTimer(item.id)
    this.arm(accepted)
    return true
  }

  arm(item) {
    const delay = item.triggerAt - this.now()
    if (delay <= 0) return this.fire(item)
    const timer = this.startTimer(() => {
      if (this.timers.get(item.id) !== timer) return
      this.timers.delete(item.id)
      const current = this.items.find(existing => existing.id === item.id && existing.triggerAt === item.triggerAt)
      if (!current) return
      if (this.now() < current.triggerAt) {
        this.arm(current)
        return
      }
      this.fire(current)
    }, Math.min(delay, this.maxDelay))
    timer.unref?.()
    this.timers.set(item.id, timer)
  }

  cancel(id) {
    const next = this.items.filter(item => item.id !== id)
    if (next.length !== this.items.length) {
      this.persist(next)
      this.items = next
    }
    this.clearTimer(id)
  }

  restore() {
    for (const id of [...this.timers.keys()]) this.clearTimer(id)
    const current = this.now()
    this.items = normalizeItems(this.items).filter(item => item.triggerAt > current)
    for (const item of this.items) this.arm(item)
    try { this.persist(this.items) } catch { /* 启动恢复仍可服务本次进程，写入失败在下次变更时重试。 */ }
  }

  fire(item) {
    const current = this.items.find(existing => existing.id === item.id && existing.triggerAt === item.triggerAt)
    if (!current) return
    try {
      if (this.notify) this.notify(current)
    } finally {
      this.items = this.items.filter(existing => existing.id !== current.id)
      try { this.persist(this.items) } catch { /* 过期条目下次恢复时会被清理，不因磁盘错误重复通知。 */ }
    }
  }

  clearTimer(id) {
    const timer = this.timers.get(id)
    if (timer) this.stopTimer(timer)
    this.timers.delete(id)
  }

  persist(items = this.items) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const staging = `${this.file}.tmp`
    fs.writeFileSync(staging, JSON.stringify(items))
    fs.renameSync(staging, this.file)
  }
}

function valid(item) {
  return item && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 240
    && typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 120
    && typeof item.body === 'string' && item.body.length <= 240
    && Number.isSafeInteger(item.triggerAt) && item.triggerAt > 0
}

function normalizeItems(value) {
  if (!Array.isArray(value)) return []
  const byId = new Map()
  for (const item of value) {
    if (!valid(item)) continue
    byId.delete(item.id)
    byId.set(item.id, { id: item.id, title: item.title, body: item.body, triggerAt: item.triggerAt })
  }
  return [...byId.values()].slice(-100)
}

function createReminderScheduler(file, Notification) {
  const scheduler = new ReminderScheduler(file, {
    notification: Notification,
    maxDelay: DEFAULT_RECHECK_MS,
    notify(item) {
      if (!Notification?.isSupported?.()) return
      new Notification({ title: item.title, body: item.body, silent: false }).show()
    },
  })
  scheduler.restore()
  return scheduler
}

module.exports = { ReminderScheduler, createReminderScheduler, normalizeItems, valid }
