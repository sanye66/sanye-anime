const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('../sanye_client/node_modules/typescript')

const compiled = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/data/scheduleCalendar.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const moduleObject = { exports: {} }
vm.runInNewContext(compiled, { module: moduleObject, exports: moduleObject.exports, Date, Intl, TextEncoder })
const { buildScheduleCalendar, nextWeeklyStart, planSystemReminder } = moduleObject.exports

test('系统提醒保留十五分钟提前量，临近更新时仍有可用的触发时间', () => {
  const day = 2
  const normal = new Date(2026, 10, 4, 20, 30, 0)
  const close = new Date(2026, 10, 4, 20, 50, 0)
  const tooLate = new Date(2026, 10, 4, 20, 59, 30)
  assert.equal(planSystemReminder(day, '21:00', normal).triggerAt, new Date(2026, 10, 4, 20, 45).getTime())
  assert.equal(planSystemReminder(day, '21:00', normal).shortened, false)
  assert.equal(planSystemReminder(day, '21:00', close).triggerAt, close.getTime() + 35_000)
  assert.equal(planSystemReminder(day, '21:00', close).shortened, true)
  assert.equal(planSystemReminder(day, '21:00', tooLate), null)
  assert.equal(planSystemReminder(day, '未知', normal), null)
})

test('排期标记生成带本地时区换算和提前提醒的标准日历', () => {
  const now = new Date(2026, 10, 4, 10, 0, 0)
  const start = nextWeeklyStart(3, '21:00', now)
  assert.equal(start.getTime(), new Date(2026, 10, 5, 21, 0, 0).getTime())
  const item = { dayIndex: 3, time: '21:00', title: '测试，作品;', episode: '第 2 集', description: '第一行\n第二行' }
  const calendar = buildScheduleCalendar([item, item], now, 'Asia/Shanghai')
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 1)
  assert.match(calendar, new RegExp(`DTSTART:${start.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`))
  assert.match(calendar, /TRIGGER:-PT15M/)
  assert.match(calendar, /SUMMARY:测试，作品\\; · 第 2 集/)
  assert.match(calendar, /DESCRIPTION:第一行\\n第二行\\n来自 sanye_anime 本机排期标记/)
  for (const line of calendar.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75)
})

test('已过场次滚到下周，无效时间和重复标记不生成虚假提醒', () => {
  const now = new Date(2026, 10, 4, 22, 0, 0)
  const next = nextWeeklyStart(2, '21:00', now)
  assert.equal(next.getTime(), new Date(2026, 10, 11, 21, 0, 0).getTime())
  assert.equal(nextWeeklyStart(9, '21:00', now), null)
  assert.equal(nextWeeklyStart(2, '25:00', now), null)
  const calendar = buildScheduleCalendar([
    { dayIndex: 3, time: '21:00', title: '有效', episode: '第 1 集', description: '' },
    { dayIndex: -1, time: '21:00', title: '无效', episode: '第 1 集', description: '' },
  ], now)
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 1)
  assert.doesNotMatch(calendar, /无效/)
})
