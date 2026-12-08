<script setup lang="ts">
import SubscriptionManager from '../components/subscriptionManager.vue'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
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
const continueWatching = ref<ContinueWatchingItem[]>([])
const externalHistory = ref(readExternalWatchHistory())
const externalHistoryError = ref('')
const externalHistoryNotice = ref('')
const historyMutationPending = ref(false)
const historyBackupInput = ref<HTMLInputElement | null>(null)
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
async function deleteExternalHistory(key?: string) {
  if (historyMutationPending.value) return
  if (key === undefined && !window.confirm('清空本机全部外部观看记录？此操作不会删除来源订阅。')) return
  historyMutationPending.value = true
  try {
    externalHistoryError.value = await removeExternalWatchHistory(key) ? '' : '记录未能删除，请检查浏览器存储权限后重试。'
    externalHistory.value = readExternalWatchHistory()
  } finally { historyMutationPending.value = false }
}
const loadingFavorites = ref(false)
const loadingHistory = ref(false)
const loadingContinueWatching = ref(true)
const favoritesFailed = ref(false)
const historyFailed = ref(false)
const continueWatchingFailed = ref(false)
const historyExpanded = ref(false)
const favoritesExpanded = ref(false)
const favoritesRail = ref<HTMLElement | null>(null)
const historyRail = ref<HTMLElement | null>(null)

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
  loadingFavorites.value = true
  favoritesFailed.value = false
  try {
    const result = await favoriteApi.list(1, favoritesExpanded.value ? SHELF_EXPANDED_SIZE : SHELF_PAGE_SIZE)
    favorites.value = result.items.filter((item) => isSupportedAnimeId(item.anime.id)).map(toEntry)
  } catch {
    favoritesFailed.value = true
    favorites.value = []
  } finally {
    loadingFavorites.value = false
  }
}

/** 加载观看历史列表，失败时保留独立错误状态。 */
async function loadHistory() {
  loadingHistory.value = true
  historyFailed.value = false
  try {
    const result = await favoriteApi.history(1, historyExpanded.value ? SHELF_EXPANDED_SIZE : SHELF_PAGE_SIZE)
    history.value = result.items.filter((item) => isSupportedAnimeId(item.anime.id)).map(toEntry)
  } catch {
    historyFailed.value = true
    history.value = []
  } finally {
    loadingHistory.value = false
  }
}

async function loadContinueWatching() {
  loadingContinueWatching.value = true
  continueWatchingFailed.value = false
  try {
    // 接口结构异常（例如成功响应里没有数组）时不能把页面渲染带崩，按“没有进度”处理。
    const items = await favoriteApi.continueWatching(20)
    continueWatching.value = items.filter(item =>
      Number.isFinite(item.animeId) && Number.isFinite(item.episodeId) && item.animeId > 0 && item.episodeId > 0)
  }
  catch { continueWatchingFailed.value = true; continueWatching.value = [] }
  finally { loadingContinueWatching.value = false }
}

/** 全部读取成功且没有内容时，只保留一个发现入口；读取失败仍在各自区域提供重试。 */
const libraryEmpty = computed(() => !loadingFavorites.value && !loadingHistory.value && !loadingContinueWatching.value
  && !favoritesFailed.value && !historyFailed.value && !continueWatchingFailed.value
  && !favorites.value.length && !history.value.length && !continueWatching.value.length)

/** 历史记录在横向货架与完整列表之间切换，展开时补足更多分页数据。 */
function toggleHistoryAll() {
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
    <section class="section-heading"><div><span class="eyebrow">收藏与观看记录</span><h2>我的空间</h2></div></section>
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
        <div><span class="eyebrow">接着上次的进度</span><h3>继续观看</h3></div>
        <span class="mine-library-count">{{ continueWatching.length }} 条</span>
      </div>
      <div v-if="loadingContinueWatching" class="feed-skeleton"><span></span><span></span></div>
      <div v-else-if="continueWatchingFailed" class="mine-library-empty"><p>观看进度加载失败，请重试。</p><button class="text-button" type="button" @click="void loadContinueWatching()">重试</button></div>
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
          <div><span class="eyebrow">已保存的作品</span><h3>收藏</h3></div>
          <div class="mine-rail-actions">
            <span class="mine-library-count">{{ favorites.length }} 部</span>
            <div v-if="favorites.length && !favoritesExpanded" class="mine-rail-nav">
              <button type="button" aria-label="向左滑动收藏" title="向左滑动" @click="scrollRail(favoritesRail, -1)">←</button>
              <button type="button" aria-label="向右滑动收藏" title="向右滑动" @click="scrollRail(favoritesRail, 1)">→</button>
            </div>
            <button v-if="showFavoritesAllAction" class="text-button mine-rail-toggle" type="button" @click="toggleFavoritesAll">{{ favoritesExpanded ? '收起' : '查看全部' }}</button>
          </div>
        </div>
        <div v-if="loadingFavorites" class="feed-skeleton"><span></span><span></span></div>
        <div v-else-if="favoritesFailed" class="mine-library-empty"><p>收藏加载失败，请重试。</p><button class="text-button" type="button" @click="void loadFavorites()">重试</button></div>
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
      <section class="mine-library-panel">
        <div class="mine-library-heading">
          <div><span class="eyebrow">最近看过的作品</span><h3>观看历史</h3></div>
          <div class="mine-rail-actions">
            <span class="mine-library-count">{{ history.length }} 条</span>
            <div v-if="history.length && !historyExpanded" class="mine-rail-nav">
              <button type="button" aria-label="向左滑动观看历史" title="向左滑动" @click="scrollRail(historyRail, -1)">←</button>
              <button type="button" aria-label="向右滑动观看历史" title="向右滑动" @click="scrollRail(historyRail, 1)">→</button>
            </div>
            <button v-if="showHistoryAllAction" class="text-button mine-rail-toggle" type="button" @click="toggleHistoryAll">{{ historyExpanded ? '收起' : '查看全部' }}</button>
          </div>
        </div>
        <div v-if="loadingHistory" class="feed-skeleton"><span></span><span></span></div>
        <div v-else-if="historyFailed" class="mine-library-empty"><p>观看记录加载失败，请重试。</p><button class="text-button" type="button" @click="void loadHistory()">重试</button></div>
        <div v-else-if="history.length" ref="historyRail" class="mine-rail" :class="{ 'is-expanded': historyExpanded }">
          <RouterLink v-for="item in history" :key="item.id" class="mine-rail-card" :to="`/anime/${item.id}`">
            <img :src="item.cover" :data-bundled-cover="bundledCover(item.title)" :alt="`${item.title} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
            <div class="mine-rail-copy">
              <strong>{{ item.title }}</strong>
              <small>{{ item.meta }}</small>
              <small v-if="item.score !== undefined">★ {{ item.score }}</small>
            </div>
          </RouterLink>
        </div>
        <div v-else class="mine-library-empty"><span class="mine-library-icon" aria-hidden="true">◷</span><p>看过的动漫和作品详情会记录在这里。</p><RouterLink class="text-button" to="/">开始浏览 →</RouterLink></div>
      </section>
    </div>
    <section v-if="externalHistory.length" class="mine-library-panel" aria-label="外部观看记录">
      <div class="mine-library-heading">
        <div><span class="eyebrow">仅保存在本机</span><h3>外部观看记录</h3></div>
        <span class="mine-library-count">{{ externalHistory.length }} 条</span>
        <button class="secondary-button" type="button" :disabled="historyMutationPending" @click="deleteExternalHistory()">清空外部记录</button>
      </div>
      <div class="mine-rail mine-rail-continue">
        <div v-for="item in externalHistory" :key="item.key" class="mine-rail-card mine-continue-card">
        <RouterLink :to="externalWatchLocation(item)">
          <img :src="item.coverUrl || placeholderCover" :alt="`${item.title} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
          <div class="mine-rail-copy">
            <strong>{{ item.title }}</strong>
            <small>{{ item.episodeTitle }} · {{ item.completed ? '已看完' : `已观看 ${Math.floor(item.positionSeconds / 60)} 分钟` }}</small>
            <progress :value="item.positionSeconds" :max="Math.max(item.durationSeconds, 1)"></progress>
          </div>
        </RouterLink>
        <button class="secondary-button" type="button" :disabled="historyMutationPending" :aria-label="`删除 ${item.title} 的外部观看记录`" @click="deleteExternalHistory(item.key)">删除记录</button>
        </div>
      </div>
    </section>
    <section class="mine-library-panel" aria-label="外部观看记录备份">
      <div class="mine-library-heading"><h3>观看记录备份</h3></div>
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
