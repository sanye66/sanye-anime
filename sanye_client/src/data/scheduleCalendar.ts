export interface ScheduleCalendarItem {
  dayIndex: number
  time: string
  title: string
  episode: string
  description: string
}

function safeText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim()
}

function escapeIcs(value: string): string {
  return safeText(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function utcDate(value: Date): string {
  return value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function foldIcsLine(line: string): string[] {
  const encoder = new TextEncoder()
  const output: string[] = []
  let current = ''
  let bytes = 0
  for (const character of line) {
    const size = encoder.encode(character).byteLength
    const limit = output.length ? 74 : 75
    if (bytes + size > limit) {
      output.push(current)
      current = ` ${character}`
      bytes = 1 + size
    } else {
      current += character
      bytes += size
    }
  }
  output.push(current)
  return output
}

function parseTime(value: string): [number, number] | null {
  const match = value.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  return hour >= 0 && hour < 24 && minute >= 0 && minute < 60 ? [hour, minute] : null
}

export function nextWeeklyStart(dayIndex: number, time: string, now: Date): Date | null {
  const parsed = parseTime(time)
  if (dayIndex < 0 || dayIndex > 6 || !parsed || Number.isNaN(now.getTime())) return null
  const [hour, minute] = parsed
  const start = new Date(now)
  start.setSeconds(0, 0)
  start.setHours(hour, minute, 0, 0)
  const offset = (dayIndex - (start.getDay() + 6) % 7 + 7) % 7
  start.setDate(start.getDate() + offset)
  if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 7)
  return start
}

/** 系统通知需要至少 30 秒提前量，额外留 5 秒给桥接调用。 */
export function planSystemReminder(dayIndex: number, time: string, now = new Date()) {
  const start = nextWeeklyStart(dayIndex, time, now)
  if (!start) return null
  const preferred = start.getTime() - 15 * 60_000
  const triggerAt = Math.max(preferred, now.getTime() + 35_000)
  if (triggerAt >= start.getTime()) return null
  return { triggerAt, shortened: triggerAt !== preferred }
}

function stableId(item: ScheduleCalendarItem, start: Date): string {
  let hash = 2166136261
  for (const character of `${start.getTime()}|${item.dayIndex}|${item.time}|${item.title}|${item.episode}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  }
  return `${hash >>> 0}@sanye_anime`
}

/**
 * 生成系统日历可直接导入的提醒。排期按用户当前时区解释，写入 UTC，
 * 因此换时区导入后仍指向同一真实时刻；不会创建应用后台定时器或云提醒。
 */
export function buildScheduleCalendar(items: ScheduleCalendarItem[], now = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  if (Number.isNaN(now.getTime())) throw new Error('生成提醒时的时间无效。')
  const seen = new Set<string>()
  const events: string[] = []
  for (const item of items) {
    const start = nextWeeklyStart(item.dayIndex, item.time, now)
    if (!start) continue
    const title = safeText(item.title) || '动漫更新'
    const episode = safeText(item.episode)
    const key = `${start.toISOString()}\u0000${title}\u0000${episode}`
    if (seen.has(key)) continue
    seen.add(key)
    const summary = episode ? `${title} · ${episode}` : title
    const description = [safeText(item.description), '来自 sanye_anime 本机排期标记'].filter(Boolean).join('\n')
    const end = new Date(start.getTime() + 30 * 60_000)
    events.push(...[
      'BEGIN:VEVENT',
      `UID:${stableId(item, start)}`,
      `DTSTAMP:${utcDate(now)}`,
      `DTSTART:${utcDate(start)}`,
      `DTEND:${utcDate(end)}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(description)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcs(summary)}`,
      'TRIGGER:-PT15M',
      'END:VALARM',
      'END:VEVENT',
    ])
  }
  const header = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//sanye_anime//Schedule Reminders//ZH-CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:三叶动漫提醒',
    `X-WR-TIMEZONE:${escapeIcs(timeZone || 'LOCAL')}`,
  ]
  return [...header, ...events, 'END:VCALENDAR', ''].flatMap(foldIcsLine).join('\r\n')
}
