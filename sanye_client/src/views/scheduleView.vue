<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { scheduleApi, type ScheduleDayKey } from '@/api/schedule'
import { isSupportedAnimeId } from '@/data/animeCatalog'
import { catalogSnapshotAsOf } from '@/data/bundledCatalog'
import { buildScheduleCalendar, planSystemReminder, type ScheduleCalendarItem } from '@/data/scheduleCalendar'
import { desktopMode } from '@/desktop'
import { desktopReminders, desktopRemindersAvailable } from '@/platform/desktop/reminders'

type ScheduleItem = {
  animeId: number
  time: string
  state: string
  title: string
  episode: string
  description: string
  tone: 'blue' | 'coral' | 'gold' | 'pink' | 'violet' | 'teal'
}

type DayMeta = { key: ScheduleDayKey; label: string; date: string }

const DAY_META: Array<Omit<DayMeta, 'date'>> = [
  { key: 'monday', label: '周一' },
  { key: 'tuesday', label: '周二' },
  { key: 'wednesday', label: '周三' },
  { key: 'thursday', label: '周四' },
  { key: 'friday', label: '周五' },
  { key: 'saturday', label: '周六' },
  { key: 'sunday', label: '周日' },
]

const LOCAL_SCHEDULE_MAP: Record<ScheduleDayKey, ScheduleItem[]> = {
  monday: [
    { animeId: 128, time: '21:00', state: '待播出', title: '无职转生 · 第三季', episode: '第 10 集', description: '异世界的新篇章继续展开。', tone: 'violet' },
  ],
  tuesday: [
    { animeId: 133, time: '20:00', state: '待播出', title: '无职转生 · 第一季', episode: '第 01 集', description: '从重新开始的人生，认真走出第一步。', tone: 'blue' },
  ],
  wednesday: [
    { animeId: 136, time: '21:30', state: '待播出', title: '无职转生 · 第二季', episode: '第 01 集', description: '新的伙伴与旅程在异世界继续。', tone: 'gold' },
    { animeId: 135, time: '23:00', state: '待播出', title: '无职转生 · 第二季 Part.2', episode: '第 01 集', description: '第二季后半篇章开启新的命运交汇。', tone: 'pink' },
  ],
  thursday: [
    { animeId: 127, time: '20:00', state: '推荐观看', title: '你的名字', episode: '剧场版', description: '在黄昏天空下重新寻找彼此。', tone: 'coral' },
    { animeId: 137, time: '22:30', state: '稍后', title: '无职转生 · OAD 特别篇', episode: '第 01 集', description: '补充主线旅程中的重要片段。', tone: 'teal' },
  ],
  friday: [
    { animeId: 128, time: '21:00', state: '待播出', title: '无职转生 · 第三季', episode: '第 11 集', description: '新的挑战等待着重新出发的旅人。', tone: 'violet' },
  ],
  saturday: [
    { animeId: 136, time: '21:00', state: '待播出', title: '无职转生 · 第二季', episode: '第 02 集', description: '继续追踪异世界中的新线索。', tone: 'gold' },
  ],
  sunday: [
    { animeId: 135, time: '22:00', state: '待播出', title: '无职转生 · 第二季 Part.2', episode: '第 02 集', description: '旅程还在继续，新的选择即将到来。', tone: 'pink' },
  ],
}

/** 复制本地排期兜底数据，避免页面状态直接修改常量。 */
function copyLocalSchedule(): Record<ScheduleDayKey, ScheduleItem[]> {
  return Object.fromEntries(
    Object.entries(LOCAL_SCHEDULE_MAP).map(([key, items]) => [key, [...items]]),
  ) as Record<ScheduleDayKey, ScheduleItem[]>
}

/** 根据服务端生成日期计算当前周一至周日的展示日期。 */
function weekDatesFrom(iso: string): Record<ScheduleDayKey, string> {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return weekDatesFrom(new Date().toISOString())
  const mondayOffset = (date.getDay() + 6) % 7
  const monday = new Date(date)
  monday.setDate(date.getDate() - mondayOffset)
  const dates = {} as Record<ScheduleDayKey, string>
  DAY_META.forEach((meta, index) => {
    const day = new Date(monday)
    day.setDate(monday.getDate() + index)
    dates[meta.key] = `${String(day.getMonth() + 1).padStart(2, '0')} 月 ${String(day.getDate()).padStart(2, '0')} 日`
  })
  return dates
}

const loading = ref(true)
const apiError = ref(false)
const dayTabs = ref<HTMLDivElement>()
const scheduleMap = ref<Record<ScheduleDayKey, ScheduleItem[]>>(desktopMode ? emptySchedule() : copyLocalSchedule())
const weekDates = ref<Record<ScheduleDayKey, string>>(weekDatesFrom(new Date().toISOString()))

function emptySchedule(): Record<ScheduleDayKey, ScheduleItem[]> {
  return Object.fromEntries(DAY_META.map(({ key }) => [key, [] as ScheduleItem[]])) as Record<ScheduleDayKey, ScheduleItem[]>
}

/** 加载服务端周排期；网页模式失败时展示演示排期，桌面模式展示错误。 */
async function loadSchedule() {
  loading.value = true
  try {
    const data = await scheduleApi.week()
    const next = emptySchedule()
    for (const day of data.days) {
      const supportedItems = day.items.map((item) => ({
        animeId: item.animeId,
        time: item.time,
        state: item.state,
        title: item.title,
        episode: item.episode,
        description: item.description,
        tone: item.tone,
      })).filter((item) => isSupportedAnimeId(item.animeId))
      if (day.day in next) next[day.day] = supportedItems
    }
    scheduleMap.value = next
    weekDates.value = weekDatesFrom(data.generatedAt)
    apiError.value = false
  } catch {
    apiError.value = true
    scheduleMap.value = desktopMode ? emptySchedule() : copyLocalSchedule()
    weekDates.value = weekDatesFrom(new Date().toISOString())
  } finally {
    loading.value = false
  }
}

async function retrySchedule(event: MouseEvent) {
  if (loading.value) return
  const wasFocused = event.currentTarget === document.activeElement
  await loadSchedule()
  await nextTick()
  if (wasFocused && document.activeElement === document.body) {
    dayTabs.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus({ preventScroll: true })
  }
}

/**
 * 默认停在今天对应的星期，而不是固定某一天。
 * 之前写死 thursday，用户在其它日子打开排期页会先看到“当天暂无排期”，即使今天确实有内容。
 */
function todayScheduleKey(): ScheduleDayKey {
  const keys: ScheduleDayKey[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
  return keys[(new Date().getDay() + 6) % 7]
}

const selectedDay = ref<ScheduleDayKey>(todayScheduleKey())

async function navigateDays(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLButtonElement) || event.altKey || event.ctrlKey || event.metaKey) return
  const current = DAY_META.findIndex(day => day.key === selectedDay.value)
  const last = DAY_META.length - 1
  let index: number
  switch (event.key) {
    case 'ArrowLeft': index = current === 0 ? last : current - 1; break
    case 'ArrowRight': index = current === last ? 0 : current + 1; break
    case 'Home': index = 0; break
    case 'End': index = last; break
    default: return
  }
  event.preventDefault()
  selectedDay.value = DAY_META[index].key
  await nextTick()
  const tab = dayTabs.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
  tab?.focus({ preventScroll: true })
  tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

const markerStorageKey = 'sanye:schedule:watch-marks:v1'
function readMarkers(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(markerStorageKey) || '[]')
    return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string').slice(-200) : []
  } catch { return [] }
}
const markedItems = ref(readMarkers())
const pendingMarkers = ref(new Set<string>())
const markerError = ref(false)
const calendarNotice = ref('')
const days = computed<DayMeta[]>(() =>
  DAY_META.map((meta) => ({ ...meta, date: weekDates.value[meta.key] })),
)
const scheduleItems = computed(() => scheduleMap.value[selectedDay.value])
const totalScheduleCount = computed(() =>
  Object.values(scheduleMap.value).reduce((total, items) => total + items.length, 0),
)
const markedScheduleItems = computed<ScheduleCalendarItem[]>(() => DAY_META.flatMap((meta, dayIndex) =>
  (scheduleMap.value[meta.key] || [])
    .filter(item => hasMarker(item, meta.key))
    .map(item => ({
      dayIndex,
      time: item.time,
      title: item.title,
      episode: item.episode,
      description: item.description,
    })),
))

/** 旧版只按作品与集数标记；加载排期后迁移为包含星期与时间的稳定提醒身份。 */
function migrateLegacyMarkers() {
  const migrated = new Set<string>()
  for (const stored of markedItems.value) {
    const parts = stored.split(':')
    if (parts.length !== 2) { migrated.add(stored); continue }
    const [animeId, episode] = parts
    let matched = false
    for (const meta of DAY_META) {
      for (const item of scheduleMap.value[meta.key] || []) {
        if (String(item.animeId) === animeId && item.episode === episode) {
          migrated.add(markerKey(item, meta.key))
          matched = true
        }
      }
    }
    if (!matched) migrated.add(stored)
  }
  const next = [...migrated].slice(-200)
  if (JSON.stringify(next) !== JSON.stringify(markedItems.value)) {
    markedItems.value = next
    try { localStorage.setItem(markerStorageKey, JSON.stringify(next)) } catch { markerError.value = true }
  }
}

function markerKey(item: ScheduleItem, day = selectedDay.value) {
  return `${item.animeId}:${item.episode}:${day}:${item.time}`
}

async function toggleMarker(item: ScheduleItem) {
  const day = selectedDay.value
  const key = markerKey(item, day)
  if (pendingMarkers.value.has(key)) return
  pendingMarkers.value.add(key)
  markerError.value = false
  calendarNotice.value = ''
  const removing = markedItems.value.includes(key)
  try {
    if (desktopMode && desktopRemindersAvailable()) {
      try {
        if (removing) await desktopReminders.cancel(key)
        else if ((await desktopReminders.capabilities()).supported) {
          const plan = planSystemReminder(DAY_META.findIndex(meta => meta.key === day), item.time)
          if (!plan) calendarNotice.value = '临近更新时间，已保存本地标记。'
          else {
            const accepted = await desktopReminders.schedule({
              id: key, title: `《${item.title}》即将更新`, body: item.episode, triggerAt: plan.triggerAt,
            })
            calendarNotice.value = accepted
              ? plan.shortened
                ? '临近更新时间，已安排尽快提醒，请保持应用运行。'
                : '已安排本机系统通知，提前 15 分钟提醒；完全退出应用后，请在提醒时间前重新打开。'
              : '系统通知未安排，可继续导出日历。'
          }
        }
      } catch {
        if (removing) {
          calendarNotice.value = '系统提醒取消失败，标记仍保留，请重试。'
          return
        }
        calendarNotice.value = '系统通知安排失败，可继续导出日历。'
      }
    }
    const next = removing
      ? markedItems.value.filter(entry => entry !== key)
      : [...markedItems.value, key].slice(-200)
    localStorage.setItem(markerStorageKey, JSON.stringify(next))
    markedItems.value = next
  } catch { markerError.value = true; calendarNotice.value = '' }
  finally { pendingMarkers.value.delete(key) }
}

function hasMarker(item: ScheduleItem, day = selectedDay.value) {
  return markedItems.value.includes(markerKey(item, day))
}

/** 导出的是本机日历文件，不创建应用后台推送；导入后由系统日历负责提醒。 */
function exportScheduleCalendar() {
  try {
    if (!markedScheduleItems.value.length) {
      calendarNotice.value = '还没有可导出的已标记场次。'
      return
    }
    const content = buildScheduleCalendar(markedScheduleItems.value)
    const href = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = href
    link.download = `三叶动漫提醒-${new Date().toISOString().slice(0, 10)}.ics`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(href), 0)
    calendarNotice.value = `已导出 ${markedScheduleItems.value.length} 个本地日历提醒，可导入系统日历。`
  } catch (cause) {
    calendarNotice.value = cause instanceof Error ? cause.message : '提醒日历生成失败，请稍后重试。'
  }
}

onMounted(() => {
  void loadSchedule().then(migrateLegacyMarkers)
})
</script>

<template>
  <div class="page-stack schedule-page">
    <div class="schedule-page-heading">
      <div>
        <RouterLink class="back-link" to="/">← 返回首页</RouterLink>
        <span class="eyebrow">按时间找到下一集</span>
        <h2>一周排期</h2>
        <p>查看本周每天的动漫更新时间，提前收藏想看的作品。</p>
      </div>
      <div class="schedule-summary"><strong>{{ totalScheduleCount }}</strong><span>本周场次</span></div>
    </div>

    <div v-if="apiError" class="feed-error feed-retry schedule-status-error">
      <span role="status">{{ loading ? '正在重新读取排期。' : desktopMode ? '排期加载失败，请稍后重试。' : `加载失败，当前为随包演示排期 · 目录快照 ${new Date(catalogSnapshotAsOf).toLocaleDateString('zh-CN')} · 非实时` }}</span>
      <button class="text-button" type="button" :aria-disabled="loading || undefined" @click="retrySchedule">{{ loading ? '重试中…' : '重试' }}</button>
    </div>
    <div v-else-if="loading" class="schedule-status-hint" aria-live="polite">排期加载中…</div>
    <div v-if="markedScheduleItems.length" class="schedule-reminder-actions">
      <button class="schedule-reminder" type="button" @click="exportScheduleCalendar">导出提醒日历 · {{ markedScheduleItems.length }}</button>
      <span>导入系统日历后由设备本地提醒，不依赖账号或云服务。</span>
    </div>
    <p v-if="calendarNotice" class="schedule-status-hint" role="status">{{ calendarNotice }}</p>

    <div ref="dayTabs" class="schedule-day-tabs" role="tablist" aria-label="排期日期" @keydown="navigateDays">
      <button v-for="day in days" :id="`schedule-tab-${day.key}`" :key="day.key" class="schedule-day-tab" :class="{ active: selectedDay === day.key }"
        type="button" role="tab" aria-controls="weekly-schedule-panel" :aria-selected="selectedDay === day.key"
        :tabindex="selectedDay === day.key ? 0 : -1" @click="selectedDay = day.key"><strong>{{ day.label }}</strong><span>{{ day.date }}</span></button>
    </div>
    <p v-if="markerError" class="schedule-status-hint schedule-status-error" role="alert">标记保存失败，请重试。</p>

    <section id="weekly-schedule-panel" class="schedule-list-panel" role="tabpanel" :aria-labelledby="`schedule-tab-${selectedDay}`"
      :tabindex="scheduleItems.length ? undefined : 0" :aria-busy="loading">
      <article v-for="item in scheduleItems" :key="`${selectedDay}-${item.title}-${item.episode}`" class="schedule-detail-row" :class="`detail-${item.tone}`">
        <div class="schedule-detail-time"><strong>{{ item.time }}</strong><span>{{ item.state }}</span></div>
        <div class="schedule-detail-pin" aria-hidden="true"></div>
        <div class="schedule-detail-copy"><strong>{{ item.title }} <em>· {{ item.episode }}</em></strong><p>{{ item.description }}</p></div>
        <div class="schedule-detail-actions">
          <RouterLink class="text-button" :to="`/anime/${item.animeId}`">查看作品</RouterLink>
          <button class="schedule-reminder" type="button" :aria-pressed="hasMarker(item)"
            :aria-disabled="pendingMarkers.has(markerKey(item)) || undefined" @click="toggleMarker(item)">
            {{ pendingMarkers.has(markerKey(item)) ? (hasMarker(item) ? '正在取消…' : '正在标记…') : (hasMarker(item) ? '已标记' : '标记想看') }}
          </button>
        </div>
      </article>
      <div v-if="!loading && !scheduleItems.length && !apiError" class="repository-empty" role="status">当天暂无排期</div>
    </section>
  </div>
</template>
