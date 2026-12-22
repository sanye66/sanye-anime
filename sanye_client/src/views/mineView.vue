<script setup lang="ts">
import SubscriptionManager from '../components/subscriptionManager.vue'
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { favoriteApi, type ContinueWatchingItem, type FavoriteItem, type HistoryItem } from '@/api/favorite'
import { resolveAssetUrl } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { animeCatalogMap, isSupportedAnimeId } from '@/data/animeCatalog'
import { bundledCover, handleCoverFallback, placeholderCover } from '@/data/coverFallback'
import { desktopMode } from '@/desktop'
import { readExternalWatchHistory, externalWatchLocation, removeExternalWatchHistory, exportExternalWatchHistory, importExternalWatchHistory } from '@/video/externalWatchHistory'
import {
  continueWatchingLabel,
  continueWatchingPath,
  continueWatchingPercent,
  continueWatchingRemaining,
  continueWatchingTitle,
} from '@/video/continueWatching'

interface ShelfEntry {
  id: string
  title: string
  meta: string
  cover: string
  score?: number
}

/** 货架首屏只取一页，点开「查看全部」后再按更大的页长读取同一接口。 */
const SHELF_PAGE_SIZE = 20
const SHELF_EXPANDED_SIZE = 60

const auth = useAuthStore()
const favorites = ref<ShelfEntry[]>([])
const history = ref<ShelfEntry[]>([])
const historyTotal = ref(0)
const browsingHistoryPending = ref(false)
const browsingHistoryError = ref('')
const browsingHistoryNotice = ref('')
const continueWatching = ref<ContinueWatchingItem[]>([])
const externalHistory = ref(readExternalWatchHistory())
const externalHistoryError = ref('')
const externalHistoryNotice = ref('')
const historyMutationPending = ref(false)
const historyBackupInput = ref<HTMLInputElement | null>(null)
const historyBackupHeading = ref<HTMLElement | null>(null)
const externalHistoryRail = ref<HTMLElement | null>(null)
const historyConfirmation = ref<HTMLDialogElement | null>(null)
const historyToClear = ref<'browsing' | 'external' | null>(null)
let historyClearTrigger: HTMLElement | null = null

async function openHistoryConfirmation(event: MouseEvent, target: 'browsing' | 'external') {
  const dialog = historyConfirmation.value
  if (!dialog || dialog.open || historyToClear.value) return
  if (target === 'browsing' && (!historyTotal.value || loadingHistory.value || browsingHistoryPending.value)) return
  if (target === 'external' && (!externalHistory.value.length || historyMutationPending.value)) return
  historyClearTrigger = event.currentTarget as HTMLElement
  historyToClear.value = target
  await nextTick()
  if (dialog.isConnected) dialog.showModal()
}

function closeHistoryConfirmation() {
  historyConfirmation.value?.close()
  historyClearTrigger?.focus()
  historyToClear.value = null
  historyClearTrigger = null
}

async function confirmHistoryClear() {
  const target = historyToClear.value
  const trigger = historyClearTrigger
  if (!target) return
  closeHistoryConfirmation()
  if (target === 'browsing') await deleteBrowsingHistory(trigger)
  else await deleteExternalHistory(trigger)
}
function reloadExternalHistory() { externalHistory.value = readExternalWatchHistory() }
window.addEventListener('storage', reloadExternalHistory)
onBeforeUnmount(() => window.removeEventListener('storage', reloadExternalHistory))
function downloadHistoryBackup() {
  externalHistoryError.value = ''
  try {
    const url = URL.createObjectURL(new Blob([exportExternalWatchHistory()], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'sanye_external_history.json'; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    externalHistoryNotice.value = '已导出本机观看记录及来源地址，请妥善保管备份。'
  } catch (error) { externalHistoryError.value = error instanceof Error ? error.message : '备份导出失败，请检查浏览器下载权限。' }
}
async function importHistoryBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (historyMutationPending.value) { input.value = ''; return }
  historyMutationPending.value = true
  externalHistoryError.value = ''; externalHistoryNotice.value = ''
  try {
    if (file.size > 512 * 1024) throw new Error('备份文件不得超过 512 KiB')
    const count = await importExternalWatchHistory(await file.text())
    reloadExternalHistory()
    externalHistoryNotice.value = `已合并 ${count} 条较新的观看记录。`
  } catch (error) { externalHistoryError.value = error instanceof Error ? error.message : '备份导入失败，原记录未改变。' }
  finally { input.value = ''; historyMutationPending.value = false }
}
async function deleteExternalHistory(trigger: HTMLElement | null, key?: string) {
  if (historyMutationPending.value) return
  const restoreFocus = trigger === document.activeElement
  const removedIndex = key === undefined ? -1 : externalHistory.value.findIndex(item => item.key === key)
  externalHistoryNotice.value = ''
  historyMutationPending.value = true
  try {
    const removed = await removeExternalWatchHistory(key)
    externalHistoryError.value = removed ? '' : '记录未能删除，请检查浏览器存储权限后重试。'
    if (removed) externalHistoryNotice.value = key === undefined ? '已清空外部观看记录。' : '已删除这条外部观看记录。'
    externalHistory.value = readExternalWatchHistory()
  } finally { historyMutationPending.value = false }
  await nextTick()
  if (!restoreFocus || document.activeElement !== document.body) return
  const buttons = externalHistoryRail.value?.querySelectorAll<HTMLButtonElement>('[data-external-history-remove]')
  const adjacent = removedIndex >= 0 && buttons?.length ? buttons[Math.min(removedIndex, buttons.length - 1)] : undefined
  const target = trigger?.isConnected ? trigger : adjacent ?? historyBackupHeading.value
  target?.focus()
}
const loadingFavorites = ref(false)
const loadingHistory = ref(false)
const loadingContinueWatching = ref(false)
const favoritesFailed = ref(false)
const historyFailed = ref(false)
const continueWatchingFailed = ref(false)
const historyExpanded = ref(false)
const favoritesExpanded = ref(false)
const favoritesRail = ref<HTMLElement | null>(null)
const historyRail = ref<HTMLElement | null>(null)
const historyHeading = ref<HTMLElement | null>(null)
const favoritesHeading = ref<HTMLElement>()
const continueHeading = ref<HTMLElement>()
const mineHeading = ref<HTMLElement>()

async function retryShelf(event: MouseEvent, load: () => Promise<void>, heading: () => HTMLElement | undefined | null) {
  const wasFocused = event.currentTarget === document.activeElement
  await load()
  await nextTick()
  if (wasFocused && document.activeElement === document.body) {
    (heading() ?? mineHeading.value)?.focus({ preventScroll: true })
  }
}

/** 横向货架的左右滑动按钮：按当前可见宽度推进一屏，保留最后一屏的完整卡片。 */
function scrollRail(rail: HTMLElement | null, direction: number): void {
  if (!rail) return
  rail.scrollBy({ left: direction * Math.max(Math.round(rail.clientWidth * 0.85), 180), behavior: 'smooth' })
}

/** 将收藏和历史接口模型统一转换为个人页货架条目。 */
function toEntry(item: FavoriteItem | HistoryItem): ShelfEntry {
  const anime = item.anime
  const local = animeCatalogMap[String(anime.id)]
  return {
    id: String(anime.id),
    title: local?.title ?? anime.title,
    meta: `${anime.year ?? ''} · ${anime.type} · ${anime.updateText ?? ''}`,
    // 封面降级顺序：随包目录封面 → 接口封面 → 通用占位图，不再借用其他作品的封面。
    cover: resolveAssetUrl(local?.cover)
      ?? resolveAssetUrl(anime.coverUrl && !anime.coverUrl.includes('anime-placeholder') ? anime.coverUrl : undefined)
      ?? placeholderCover,
    score: anime.score,
  }
}

/**
 * 「继续观看」只带作品与选集编号，封面按随包目录、历史记录、占位图的顺序补齐，
 * 避免为每条进度再发一次详情请求。
 */
function continueCover(animeId: number): string {
  const local = animeCatalogMap[String(animeId)]
  const localized = resolveAssetUrl(local?.cover)
  if (localized) return localized
  const known = [...history.value, ...favorites.value].find((entry) => entry.id === String(animeId))
  return known?.cover ?? placeholderCover
}

/** 加载收藏列表，失败时只影响收藏区而不阻塞个人页。 */
async function loadFavorites() {
  if (loadingFavorites.value) return
  loadingFavorites.value = true
  try {
    const result = await favoriteApi.list(1, favoritesExpanded.value ? SHELF_EXPANDED_SIZE : SHELF_PAGE_SIZE)
    favorites.value = result.items.filter((item) => isSupportedAnimeId(item.anime.id)).map(toEntry)
    favoritesFailed.value = false
  } catch {
    favoritesFailed.value = true
    favorites.value = []
  } finally {
    loadingFavorites.value = false
  }
}

/** 加载观看历史列表，失败时保留独立错误状态。 */
async function loadHistory() {
  if (loadingHistory.value) return
  loadingHistory.value = true
  try {
    const result = await favoriteApi.history(1, historyExpanded.value ? SHELF_EXPANDED_SIZE : SHELF_PAGE_SIZE)
    if (!Number.isSafeInteger(result.total) || result.total < 0) throw new Error('浏览记录总数无效')
    history.value = result.items.filter((item) => isSupportedAnimeId(item.anime.id)).map(toEntry)
    historyTotal.value = result.total
    historyFailed.value = false
  } catch {
    historyFailed.value = true
    history.value = []
    historyTotal.value = 0
  } finally {
    loadingHistory.value = false
  }
}

async function deleteBrowsingHistory(trigger: HTMLElement | null, id?: string) {
  if (loadingHistory.value || historyFailed.value || browsingHistoryPending.value) return
  if (id === undefined && !historyTotal.value) return

  const restoreFocus = trigger === document.activeElement
  const removedIndex = id === undefined ? -1 : history.value.findIndex(entry => entry.id === id)
  browsingHistoryPending.value = true
  browsingHistoryError.value = ''
  browsingHistoryNotice.value = ''
  try {
    if (id === undefined) {
      await favoriteApi.clearHistory()
      browsingHistoryNotice.value = '已清空作品浏览记录。'
    } else {
      await favoriteApi.removeHistory(id)
      browsingHistoryNotice.value = '已删除这条作品浏览记录。'
    }
    await loadHistory()
  } catch {
    browsingHistoryError.value = '浏览记录删除失败，请重试。'
  } finally {
    browsingHistoryPending.value = false
  }
  await nextTick()
  if (!restoreFocus || document.activeElement !== document.body) return
  const buttons = historyRail.value?.querySelectorAll<HTMLButtonElement>('[data-history-remove]')
  const nextButton = buttons?.[Math.min(removedIndex, buttons.length - 1)]
  ;(nextButton ?? historyHeading.value)?.focus()
}

async function loadContinueWatching() {
  if (loadingContinueWatching.value) return
  loadingContinueWatching.value = true
  try {
    // 接口结构异常（例如成功响应里没有数组）时不能把页面渲染带崩，按“没有进度”处理。
    const items = await favoriteApi.continueWatching(20)
    continueWatching.value = items.filter(item =>
      Number.isFinite(item.animeId) && Number.isFinite(item.episodeId) && item.animeId > 0 && item.episodeId > 0)
    continueWatchingFailed.value = false
  }
  catch { continueWatchingFailed.value = true; continueWatching.value = [] }
  finally { loadingContinueWatching.value = false }
}

/** 全部读取成功且没有内容时，只保留一个发现入口；读取失败仍在各自区域提供重试。 */
const libraryEmpty = computed(() => !loadingFavorites.value && !loadingHistory.value && !loadingContinueWatching.value
  && !favoritesFailed.value && !historyFailed.value && !continueWatchingFailed.value
  && !favorites.value.length && !historyTotal.value && !continueWatching.value.length)

/** 历史记录在横向货架与完整列表之间切换，展开时补足更多分页数据。 */
function toggleHistoryAll() {
  if (loadingHistory.value || browsingHistoryPending.value) return
  historyExpanded.value = !historyExpanded.value
  void loadHistory()
}

/** 收藏与观看历史保持同一种展开方式，避免收藏多了以后无法翻看。 */
function toggleFavoritesAll() {
  favoritesExpanded.value = !favoritesExpanded.value
  void loadFavorites()
}

/** 有历史记录就提供「查看全部 / 收起」：展开后从横向货架切换成一次性看完的网格。 */
const showHistoryAllAction = computed(() => history.value.length > 0)

/** 收藏同样提供「查看全部 / 收起」。 */
const showFavoritesAllAction = computed(() => favorites.value.length > 0)

const continueTitle = continueWatchingTitle

onMounted(() => {
  void loadFavorites()
  void loadHistory()
  void loadContinueWatching()
})
</script>

<template>
  <div class="page-stack narrow-page">
    <section class="section-heading"><div><span class="eyebrow">收藏与观看记录</span><h2 ref="mineHeading" tabindex="-1">我的空间</h2></div></section>
    <section class="profile-panel">
      <div class="avatar profile-avatar">S</div>
      <div>
        <h3>{{ auth.loggedIn ? '欢迎回来' : '欢迎来到 sanye_anime' }}</h3>
        <p>{{ desktopMode ? '收藏与观看历史' : '管理你的收藏、历史记录和 AI 对话，让每一次相遇都被好好记录。' }}</p>
      </div>
      <button v-if="!desktopMode && !auth.loggedIn" class="primary-button" type="button" @click="auth.loginRedirect()">登录</button>
    </section>
    <section v-if="loadingContinueWatching || continueWatchingFailed || continueWatching.length" class="mine-library-panel continue-watching-panel">
      <div class="mine-library-heading">
        <div><span class="eyebrow">接着上次的进度</span><h3 ref="continueHeading" tabindex="-1">继续观看</h3></div>
        <span class="mine-library-count">{{ continueWatching.length }} 条</span>
      </div>
      <div v-if="continueWatchingFailed" class="feed-error feed-retry">
        <span role="status">{{ loadingContinueWatching ? '正在重新读取观看进度。' : '观看进度加载失败，请重试。' }}</span>
        <button class="text-button" type="button" :aria-disabled="loadingContinueWatching || undefined" @click="retryShelf($event, loadContinueWatching, () => continueHeading)">{{ loadingContinueWatching ? '重试中…' : '重试' }}</button>
      </div>
      <div v-else-if="loadingContinueWatching" class="feed-skeleton"><span></span><span></span></div>
      <div v-else class="mine-continue-grid">
        <RouterLink v-for="item in continueWatching" :key="`${item.animeId}:${item.episodeId}`" class="mine-rail-card mine-continue-card" :to="continueWatchingPath(item)">
          <img :src="continueCover(item.animeId)" :data-bundled-cover="bundledCover(continueTitle(item))" :alt="`${continueTitle(item)} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
          <div class="mine-rail-copy">
            <strong>{{ continueTitle(item) }}</strong>
            <small>{{ continueWatchingLabel(item) }}</small>
            <span class="mine-continue-remaining">{{ continueWatchingRemaining(item) }}</span>
            <progress :value="item.positionSeconds" :max="Math.max(item.durationSeconds, 1)"></progress>
            <span class="mine-continue-action">{{ item.completed ? '重新播放' : `继续播放 · ${continueWatchingPercent(item)}%` }} <b aria-hidden="true">→</b></span>
          </div>
        </RouterLink>
      </div>
    </section>
    <section v-if="libraryEmpty && !externalHistory.length" class="mine-library-panel">
      <div class="mine-library-heading"><h3>收藏与观看记录</h3></div>
      <div class="mine-library-empty"><p>还没有收藏或观看记录。发现喜欢的作品后，可以收藏，也可以从这里接着上次的进度观看。</p><RouterLink class="text-button" to="/">去发现动漫</RouterLink></div>
    </section>
    <div v-else-if="!libraryEmpty" class="mine-library-grid">
      <section class="mine-library-panel">
        <div class="mine-library-heading">
          <div><span class="eyebrow">已保存的作品</span><h3 ref="favoritesHeading" tabindex="-1">收藏</h3></div>
          <div class="mine-rail-actions">
            <span class="mine-library-count">{{ favorites.length }} 部</span>
            <div v-if="favorites.length && !favoritesExpanded" class="mine-rail-nav">
              <button type="button" aria-label="向左滑动收藏" title="向左滑动" @click="scrollRail(favoritesRail, -1)">←</button>
              <button type="button" aria-label="向右滑动收藏" title="向右滑动" @click="scrollRail(favoritesRail, 1)">→</button>
            </div>
            <button v-if="showFavoritesAllAction" class="text-button mine-rail-toggle" type="button" @click="toggleFavoritesAll">{{ favoritesExpanded ? '收起' : '查看全部' }}</button>
          </div>
        </div>
        <div v-if="favoritesFailed" class="feed-error feed-retry">
          <span role="status">{{ loadingFavorites ? '正在重新读取收藏。' : '收藏加载失败，请重试。' }}</span>
          <button class="text-button" type="button" :aria-disabled="loadingFavorites || undefined" @click="retryShelf($event, loadFavorites, () => favoritesHeading)">{{ loadingFavorites ? '重试中…' : '重试' }}</button>
        </div>
        <div v-else-if="loadingFavorites" class="feed-skeleton"><span></span><span></span></div>
        <div v-else-if="favorites.length" ref="favoritesRail" class="mine-rail" :class="{ 'is-expanded': favoritesExpanded }">
          <RouterLink v-for="item in favorites" :key="item.id" class="mine-rail-card" :to="`/anime/${item.id}`">
            <img :src="item.cover" :data-bundled-cover="bundledCover(item.title)" :alt="`${item.title} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
            <div class="mine-rail-copy">
              <strong>{{ item.title }}</strong>
              <small>{{ item.meta }}</small>
              <small v-if="item.score !== undefined">★ {{ item.score }}</small>
            </div>
          </RouterLink>
        </div>
        <div v-else class="mine-library-empty"><span class="mine-library-icon" aria-hidden="true">◇</span><p>还没有收藏作品，遇到喜欢的动漫就保存下来。</p><RouterLink class="text-button" to="/">去发现动漫 →</RouterLink></div>
      </section>
      <section class="mine-library-panel" aria-label="作品浏览记录">
        <div class="mine-library-heading">
          <div><span class="eyebrow">最近看过的作品</span><h3 ref="historyHeading" tabindex="-1">观看历史</h3></div>
          <div class="mine-rail-actions">
            <span class="mine-library-count">{{ historyTotal }} 条</span>
            <div v-if="history.length && !historyExpanded" class="mine-rail-nav">
              <button type="button" aria-label="向左滑动观看历史" title="向左滑动" @click="scrollRail(historyRail, -1)">←</button>
              <button type="button" aria-label="向右滑动观看历史" title="向右滑动" @click="scrollRail(historyRail, 1)">→</button>
            </div>
            <button v-if="showHistoryAllAction" class="text-button mine-rail-toggle" type="button" :disabled="loadingHistory || browsingHistoryPending" @click="toggleHistoryAll">{{ historyExpanded ? '收起' : '查看全部' }}</button>
            <button v-if="historyTotal && !historyFailed" class="text-button" type="button" aria-haspopup="dialog" :aria-disabled="loadingHistory || browsingHistoryPending" @click="openHistoryConfirmation($event, 'browsing')">清空浏览记录</button>
          </div>
        </div>
        <div v-if="historyFailed" class="feed-error feed-retry">
          <span role="status">{{ loadingHistory ? '正在重新读取观看记录。' : '观看记录加载失败，请重试。' }}</span>
          <button class="text-button" type="button" :aria-disabled="loadingHistory || undefined" @click="retryShelf($event, loadHistory, () => historyHeading)">{{ loadingHistory ? '重试中…' : '重试' }}</button>
        </div>
        <div v-else-if="loadingHistory && !history.length" class="feed-skeleton"><span></span><span></span></div>
        <div v-else-if="history.length" ref="historyRail" class="mine-rail" :class="{ 'is-expanded': historyExpanded }">
          <article v-for="item in history" :key="item.id" class="mine-rail-card">
            <RouterLink class="mine-history-link" :to="`/anime/${item.id}`">
              <img :src="item.cover" :data-bundled-cover="bundledCover(item.title)" :alt="`${item.title} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
              <div class="mine-rail-copy">
                <strong>{{ item.title }}</strong>
                <small>{{ item.meta }}</small>
                <small v-if="item.score !== undefined">★ {{ item.score }}</small>
              </div>
            </RouterLink>
            <button class="text-button" type="button" data-history-remove :aria-disabled="loadingHistory || browsingHistoryPending" :aria-label="`删除《${item.title}》的浏览记录`" @click="deleteBrowsingHistory($event.currentTarget as HTMLElement, item.id)">删除记录</button>
          </article>
        </div>
        <div v-else class="mine-library-empty"><span class="mine-library-icon" aria-hidden="true">◷</span><p>看过的动漫和作品详情会记录在这里。</p><RouterLink class="text-button" to="/">开始浏览 →</RouterLink></div>
      </section>
    </div>
    <p v-if="browsingHistoryNotice" role="status">{{ browsingHistoryNotice }}</p>
    <p v-if="browsingHistoryError" role="alert">{{ browsingHistoryError }}</p>
    <section v-if="externalHistory.length" class="mine-library-panel" aria-label="外部观看记录">
      <div class="mine-library-heading">
        <div><span class="eyebrow">仅保存在本机</span><h3>外部观看记录</h3></div>
        <span class="mine-library-count">{{ externalHistory.length }} 条</span>
        <button class="secondary-button" type="button" aria-haspopup="dialog" :aria-disabled="historyMutationPending" @click="openHistoryConfirmation($event, 'external')">清空外部记录</button>
      </div>
      <div ref="externalHistoryRail" class="mine-rail mine-rail-continue">
        <div v-for="item in externalHistory" :key="item.key" class="mine-rail-card mine-continue-card">
        <RouterLink :to="externalWatchLocation(item)">
          <img :src="item.coverUrl || placeholderCover" :alt="`${item.title} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
          <div class="mine-rail-copy">
            <strong>{{ item.title }}</strong>
            <small>{{ item.episodeTitle }} · {{ item.completed ? '已看完' : `已观看 ${Math.floor(item.positionSeconds / 60)} 分钟` }}</small>
            <progress :value="item.positionSeconds" :max="Math.max(item.durationSeconds, 1)"></progress>
          </div>
        </RouterLink>
        <button class="secondary-button" type="button" data-external-history-remove :aria-disabled="historyMutationPending" :aria-label="`删除 ${item.title} 的外部观看记录`" @click="deleteExternalHistory($event.currentTarget as HTMLElement, item.key)">删除记录</button>
        </div>
      </div>
    </section>
    <section class="mine-library-panel" aria-label="外部观看记录备份">
      <div class="mine-library-heading"><h3 ref="historyBackupHeading" tabindex="-1">观看记录备份</h3></div>
      <p>备份与恢复本机外部观看记录，不包含订阅规则。较旧的记录不会覆盖较新的进度。</p>
      <div class="mine-rail-actions">
        <button class="secondary-button" type="button" :disabled="!externalHistory.length" @click="downloadHistoryBackup">导出观看记录</button>
        <button class="secondary-button" type="button" :disabled="historyMutationPending" @click="historyBackupInput?.click()">导入观看记录</button>
        <input ref="historyBackupInput" type="file" accept=".json,application/json" aria-label="观看记录备份文件" hidden @change="importHistoryBackup" />
      </div>
      <p v-if="externalHistoryNotice" role="status">{{ externalHistoryNotice }}</p>
      <p v-if="historyMutationPending" role="status">正在保存观看记录变更…</p>
      <p v-if="externalHistoryError" role="alert">{{ externalHistoryError }}</p>
    </section>
    <dialog ref="historyConfirmation" class="history-confirmation" aria-labelledby="history-confirmation-title" aria-describedby="history-confirmation-description"
      @cancel.prevent="closeHistoryConfirmation" @keydown.enter="$event.repeat && $event.preventDefault()">
      <h3 id="history-confirmation-title">{{ historyToClear === 'external' ? '清空外部记录？' : '清空浏览记录？' }}</h3>
      <p id="history-confirmation-description">{{ historyToClear === 'external'
        ? '将删除本机的全部外部观看记录。来源订阅会保留。'
        : '将删除全部作品浏览记录。收藏、继续观看进度和外部观看记录会保留。' }}</p>
      <div class="history-confirmation-actions">
        <button type="button" class="secondary-button" autofocus @click="closeHistoryConfirmation">取消</button>
        <button type="button" class="history-clear-button" @click="confirmHistoryClear">确认清空</button>
      </div>
    </dialog>
    <section aria-label="个人设置">
      <div class="section-heading"><h3>设置</h3></div>
      <div v-if="!desktopMode" class="settings-list personal-settings-list">
      <RouterLink class="settings-entry" to="/mine/model-config"><span class="settings-entry-icon" aria-hidden="true">✦</span><span class="settings-entry-copy"><strong>模型配置</strong><small>选择 AI 模型，调整回答方式。</small></span><span class="settings-entry-arrow" aria-hidden="true">→</span></RouterLink>
      <RouterLink class="settings-entry" to="/mine/import-request"><span class="settings-entry-icon" aria-hidden="true">入</span><span class="settings-entry-copy"><strong>申请导入作品</strong><small>提交作品网址，审核后加入片库。</small></span><span class="settings-entry-arrow" aria-hidden="true">→</span></RouterLink>
      <RouterLink class="settings-entry" to="/mine/feedback"><span class="settings-entry-icon" aria-hidden="true">⌁</span><span class="settings-entry-copy"><strong>问题反馈</strong><small>告诉我们遇到的问题，帮助完善你的使用体验。</small></span><span class="settings-entry-arrow" aria-hidden="true">→</span></RouterLink>
      </div>
      <SubscriptionManager />
    </section>
  </div>
</template>

<style scoped>
.mine-history-link {
  display: grid;
  gap: 8px;
}
.mine-library-panel button[aria-disabled="true"]:not(.feed-retry button) {
  cursor: not-allowed;
  opacity: .6;
}
.history-confirmation {
  box-sizing: border-box;
  width: min(26rem, calc(100% - 32px));
  max-height: calc(100dvh - 32px);
  overflow: auto;
  padding: clamp(16px, 4vw, 24px);
  border: 1px solid var(--sanye-line);
  border-radius: 5px 15px 5px 15px;
  background: var(--sanye-night);
  color: var(--sanye-ink);
}
.history-confirmation::backdrop { background: rgb(7 14 24 / 68%); }
.history-confirmation h3 { margin: 0; font-size: 1.25rem; }
.history-confirmation p { margin: 10px 0 20px; line-height: 1.6; }
.history-confirmation-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.history-confirmation-actions button { min-height: 44px; }
.history-clear-button {
  padding: 10px 15px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: var(--sanye-primary);
  color: #fff7ea;
  font-weight: 700;
  cursor: pointer;
}
.history-clear-button:hover { background: var(--sanye-primary-hover); }
</style>
