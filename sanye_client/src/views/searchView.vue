<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { searchApi, searchAllSavedSubscriptions, type ExternalSearchHit, type AggregateSourceStatus } from '@/api/search'
import { requestExternalPreview } from '@/api/externalPreview'
import { isAbortError, resolveAssetUrl } from '@/api/http'
import { animeCatalogMap } from '@/data/animeCatalog'
import { matchBundledWork as findBundledWork, searchBundledCatalog } from '@/data/bundledSearch'
import { bundledCover, placeholderCover } from '@/data/coverFallback'
import { titleKey } from '@/data/titleKey'
import { desktopMode } from '@/desktop'
import { parsePlaybackLine } from '@/video/playbackLines'
import { activeSubscription, subscriptionCacheKey, subscriptionState } from '@/subscriptions'

const route = useRoute()
const router = useRouter()
const keyword = ref(String(route.query.keyword ?? ''))
const chips = ['全部', '原创动画', '电视动画', '剧场版', '网络动画'] as const
const chip = computed(() => !activeSubscription() && chips.includes(route.query.type as typeof chips[number]) ? String(route.query.type) : '全部')
const externalResults = ref<ExternalSearchHit[]>([])
const resultsPanel = ref<HTMLElement | null>(null)
const aggregate = computed(() => route.query.scope === 'saved')
const sourceStatuses = ref<AggregateSourceStatus[]>([])
const externalLoading = ref(false)
const externalSupplementLoading = ref(false)
const externalError = ref(false)
const externalNotice = ref('')
let externalController: AbortController | null = null
let previewPrefetchController: AbortController | null = null
let previewPrefetchIdle: number | null = null
let previewPrefetchUsesTimeout = false
let previewPrefetchSignature = ''
const coverFallbackTimers = new Map<HTMLImageElement, number>()
const coverWatchObservers = new Map<HTMLImageElement, IntersectionObserver>()

const fallbackCover = placeholderCover

/** 搜索框也接受樱花动漫搜索页 URL，并直接提取其中的 keyword。 */
function normalizeSearchInput(value: string): string {
  const trimmed = value.trim()
  if (!/^https?:\/\//i.test(trimmed)) return trimmed
  try {
    const url = new URL(trimmed)
    if (/^(www\.)?yhdmtv\.cc$/i.test(url.hostname) && url.pathname === '/search/index.html') {
      return url.searchParams.get('keyword')?.trim() ?? ''
    }
  } catch {
    return trimmed
  }
  return trimmed
}

const query = computed(() => normalizeSearchInput(String(route.query.keyword ?? '')))
const filteredBundledResults = computed(() => {
  const results = searchBundledCatalog(query.value)
  return chip.value === '全部'
    ? results
    : results.filter(work => animeCatalogMap[work.id]?.type === chip.value)
})
const filteredExternalResults = computed(() => aggregate.value || activeSubscription() || chip.value === '全部'
  ? externalResults.value
  : externalResults.value.filter((anime) => anime.type === chip.value))
type GroupedExternalSearchHit = ExternalSearchHit & { variants: ExternalSearchHit[] }
const displayedExternalResults = computed<GroupedExternalSearchHit[]>(() => {
  const results = filteredExternalResults.value
  if (!aggregate.value) return results.map(hit => ({ ...hit, variants: [hit] }))
  const groups = new Map<string, GroupedExternalSearchHit>()
  for (const [index, hit] of results.entries()) {
    if (hit.kind === 'resource') {
      groups.set(`resource:${hit.sourceUrl}:${index}`, { ...hit, variants: [hit] })
      continue
    }
    const key = `web:${titleKey(hit.title) || hit.sourceUrl}`
    const current = groups.get(key)
    if (current) current.variants.push(hit)
    else groups.set(key, { ...hit, variants: [hit] })
  }
  return [...groups.values()]
})

function aggregateSourceNames(group: GroupedExternalSearchHit): string {
  const names = group.variants.map(hit => hit.sourceName
    || (() => { try { return new URL(hit.sourceUrl).hostname } catch { return '来源未知' } })())
  return [...new Set(names)].join(' · ')
}

function chooseAggregateSource(event: Event, group: GroupedExternalSearchHit): void {
  const index = Number((event.target as HTMLSelectElement).value)
  const selected = group.variants[index]
  if (selected) void router.push(watchLocation(selected))
}

/** 直接观看入口携带同一部作品的其他来源页，供站内播放器补齐备用线路。 */
function watchLocation(hit: ExternalSearchHit) {
  const sources = [...new Set([hit.sourceUrl, ...(hit.alternativeSourceUrls ?? [])])]
  return { name: 'externalWatch', query: { sourceUrl: hit.sourceUrl, alternatives: sources.filter(source => source !== hit.sourceUrl).slice(0, 3), keyword: keyword.value, title: hit.title, sourceIndex: hit.sourceIndex, subscription: hit.subscriptionUrl ?? (hit.sourceIndex !== undefined ? activeSubscription()?.url : undefined), aggregate: hit.generation ? 'saved' : undefined, generation: hit.generation } }
}

/**
 * 随包目录里已经导入过同名作品时，优先给站内线路：来源站点的直连地址会失效或防盗链，
 * 而随包线路是本地已验证可播的媒体，标题只差标点也能命中（「你的名字。」与「你的名字」）。
 */
function bundledMatch(hit: ExternalSearchHit) {
  return findBundledWork(hit.title)
}

/**
 * 行内封面：命中随包作品时一律用随包封面。
 *
 * 来源站点的封面会串到别的作品（实测《你的名字是玫瑰》条目挂着《你的名字》海报，
 * 播放页的第一张「相关推荐」海报还会按天轮换），所以站内作品不再采用来源封面。
 */
function hitCover(hit: ExternalSearchHit): string {
  const packaged = bundledMatch(hit)
  return resolveAssetUrl(packaged?.coverUrl)
    ?? resolveAssetUrl(hit.coverUrl)
    ?? bundledCover(hit.title)
    ?? fallbackCover
}

/** 随包搜索结果优先复用正式目录封面，避免开发态资源路径与发布态路径不一致。 */
function bundledResultCover(id: string | number): string {
  return resolveAssetUrl(animeCatalogMap[String(id)]?.cover) ?? fallbackCover
}

/** 只在来源标题明确写了语言版本时显示标签，未知语言不再显示占位文案。 */
function versionCaption(title: string) {
  const { language } = parsePlaybackLine(title)
  if (language === '国语') return '国语版'
  if (language === '粤语') return '粤语版'
  if (language === '英语') return '英语版'
  if (language === '原声') return '原声版'
  return ''
}

watch(() => route.fullPath, () => {
  keyword.value = String(route.query.keyword ?? '')
  void load()
})
watch(() => aggregate.value ? JSON.stringify(subscriptionState.value.items) : subscriptionCacheKey(), () => { void load() })

function selectChip(type: string): void {
  if (chip.value === type) return
  void router.push({ path: '/search', query: { keyword: route.query.keyword, type: type === '全部' ? undefined : type } })
}

function cancelPreviewPrefetchIdle(): void {
  if (previewPrefetchIdle === null) return
  if (previewPrefetchUsesTimeout) window.clearTimeout(previewPrefetchIdle)
  else window.cancelIdleCallback?.(previewPrefetchIdle)
  previewPrefetchIdle = null
}

/** 结果先上屏，再在浏览器空闲时准备前两条可播放来源的详情和选集。 */
function warmExternalPreviews(results: ExternalSearchHit[]): void {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (connection?.saveData) {
    previewPrefetchController?.abort()
    cancelPreviewPrefetchIdle()
    previewPrefetchSignature = ''
    return
  }
  const candidates = results
    .filter(hit => hit.kind !== 'resource' && !bundledMatch(hit))
    .slice(0, 2)
  const signature = candidates.map(hit => `${hit.sourceIndex ?? ''}\u0000${hit.sourceUrl}`).join('\u0001')
  if (!candidates.length) {
    previewPrefetchController?.abort()
    cancelPreviewPrefetchIdle()
    previewPrefetchSignature = ''
    return
  }
  if (signature === previewPrefetchSignature && previewPrefetchController && !previewPrefetchController.signal.aborted) return
  previewPrefetchController?.abort()
  cancelPreviewPrefetchIdle()
  previewPrefetchSignature = signature
  const controller = new AbortController()
  previewPrefetchController = controller
  const warm = () => {
    previewPrefetchIdle = null
    if (controller.signal.aborted) return
    void (async () => {
      for (const hit of candidates) {
        if (controller.signal.aborted) return
        const subscription = hit.sourceIndex !== undefined ? activeSubscription() : undefined
        await requestExternalPreview({
          sourceUrl: hit.sourceUrl,
          subscriptionUrl: hit.subscriptionUrl ?? subscription?.url,
          sourceIndex: hit.sourceIndex,
          context: hit.generation && hit.subscriptionUrl && hit.sourceIndex !== undefined ? { subscriptionUrl: hit.subscriptionUrl, sourceIndex: hit.sourceIndex, generation: hit.generation } : undefined,
          title: hit.title,
          options: { signal: controller.signal, timeout: 20_000, retries: 0 },
        }).catch(() => {})
      }
    })().finally(() => {
      if (previewPrefetchController === controller) previewPrefetchController = null
    })
  }
  if (typeof window.requestIdleCallback === 'function') {
    previewPrefetchUsesTimeout = false
    previewPrefetchIdle = window.requestIdleCallback(warm, { timeout: 1_500 })
  } else {
    previewPrefetchUsesTimeout = true
    previewPrefetchIdle = window.setTimeout(warm, 240)
  }
}

/** 搜索页只展示外部来源候选：片库作品改在番剧仓库里按标题查找。 */
async function load(): Promise<void> {
  const queryText = query.value
  externalController?.abort()
  externalResults.value = []
  sourceStatuses.value = []
  externalError.value = false
  externalNotice.value = ''
  externalLoading.value = false
  externalSupplementLoading.value = false
  if (queryText) await loadExternal(queryText)
}

async function loadExternal(queryText: string): Promise<void> {
  externalController?.abort()
  previewPrefetchController?.abort()
  previewPrefetchSignature = ''
  cancelPreviewPrefetchIdle()
  const controller = new AbortController()
  externalController = controller
  externalLoading.value = true
  externalSupplementLoading.value = !activeSubscription()
  externalError.value = false
  const options = { signal: controller.signal, timeout: activeSubscription() ? 40_000 : 18_000, retries: 0 }
  if (aggregate.value) {
    await searchAllSavedSubscriptions(queryText, (hits, states) => {
      if (externalController !== controller || controller.signal.aborted) return
      externalResults.value = hits
      sourceStatuses.value = states
      externalLoading.value = !hits.length && states.some(state => state.status === 'loading' || state.status === 'queued')
      externalSupplementLoading.value = states.some(state => state.status === 'loading' || state.status === 'queued')
    }, { signal: controller.signal, timeout: 15_000, retries: 0 })
    if (externalController === controller && !controller.signal.aborted) {
      externalLoading.value = false
      externalSupplementLoading.value = false
      externalError.value = sourceStatuses.value.length > 0 && sourceStatuses.value.every(state =>
        state.status === 'error' || state.status === 'invalid' || state.status === 'timeout')
      externalController = null
    }
    return
  }
  const type = chip.value === '全部' ? undefined : chip.value
  const completeRequest = searchApi.external(queryText, 20, type, options)
    .then((value) => ({ value, error: null as unknown }))
    .catch((error: unknown) => ({ value: null, error }))
  const preferredRequest = activeSubscription() ? completeRequest : searchApi.externalPreferred(queryText, 20, type, options)
    .then((value) => ({ value, error: null as unknown }))
    .catch((error: unknown) => ({ value: null, error }))
  let completeDisplayed = false
  const [preferred, complete] = await Promise.all([
    preferredRequest.then((result) => {
      if (externalController === controller && !controller.signal.aborted && result.value?.length && !completeDisplayed) {
        externalResults.value = result.value
        externalLoading.value = false
        warmExternalPreviews(result.value)
      }
      return result
    }),
    completeRequest.then((result) => {
      // 空响应要等优先来源结束，避免先显示无结果并允许重复提交。
      if (externalController === controller && !controller.signal.aborted && result.value?.length) {
        completeDisplayed = true
        const focused = document.activeElement
        const focusedResult = resultsPanel.value?.contains(focused) && focused?.closest('.external-result-row')
        externalResults.value = result.value
        if (focusedResult) void nextTick(() => {
          if (!focused?.isConnected && document.activeElement === document.body) resultsPanel.value?.focus()
        })
        warmExternalPreviews(result.value)
        externalLoading.value = false
        externalSupplementLoading.value = false
      }
      return result
    }),
  ])
  if (externalController === controller && !controller.signal.aborted) {
    externalLoading.value = false
    externalSupplementLoading.value = false
    externalController = null
    externalError.value = !preferred.value && !complete.value
      && !isAbortError(preferred.error) && !isAbortError(complete.error)
  }
}

/** 重新搜索时同步 URL，便于返回和刷新后保持同一关键词。 */
function submitSearch(): void {
  const routeKeyword = String(route.query.keyword ?? '')
  if (keyword.value.trim() !== routeKeyword) {
    void router.push({ path: '/search', query: { keyword: keyword.value.trim(), type: chip.value === '全部' ? undefined : chip.value, scope: aggregate.value ? 'saved' : undefined } })
    return
  }
  if (externalLoading.value || externalSupplementLoading.value) return
  void load()
}

function clearCoverFallbackTimer(image: HTMLImageElement): void {
  const timer = coverFallbackTimers.get(image)
  if (timer !== undefined) window.clearTimeout(timer)
  coverFallbackTimers.delete(image)
  coverWatchObservers.get(image)?.disconnect()
  coverWatchObservers.delete(image)
}

function applyCoverFallback(image: HTMLImageElement): void {
  if (image.dataset.fallbackApplied) return
  image.dataset.fallbackApplied = 'true'
  image.src = fallbackCover
}

function cancelExternalSearch(): void {
  if (!aggregate.value || (!externalLoading.value && !externalSupplementLoading.value)) return
  externalController?.abort()
  externalController = null
  externalLoading.value = false
  externalSupplementLoading.value = false
  externalError.value = false
  externalNotice.value = '已取消搜索'
  sourceStatuses.value = sourceStatuses.value.map(source => source.status === 'loading' || source.status === 'queued'
    ? { ...source, status: 'cancelled' }
    : source)
}

/** 封面失败时的降级顺序：随包同名精修封面 → 通用占位图。 */
function degradeCover(image: HTMLImageElement): void {
  const bundled = image.dataset.bundledCover
  if (bundled && image.src !== bundled) {
    delete image.dataset.fallbackApplied
    image.src = bundled
    return
  }
  applyCoverFallback(image)
}

/** 图片 CDN 持续挂起时主动回退，不能只依赖不会触发的 error 事件。 */
function watchCover(element: unknown): void {
  if (!(element instanceof HTMLImageElement)) return
  clearCoverFallbackTimer(element)
  if (element.src !== fallbackCover) delete element.dataset.fallbackApplied
  if (element.complete) {
    if (!element.naturalWidth) degradeCover(element)
    return
  }
  const requestedSrc = element.src
  const armTimeout = () => {
    if (coverFallbackTimers.has(element)) return
    const timer = window.setTimeout(() => {
      coverFallbackTimers.delete(element)
      if (element.isConnected && element.src === requestedSrc
        && (!element.complete || !element.naturalWidth)) {
        degradeCover(element)
      }
    }, 5_000)
    coverFallbackTimers.set(element, timer)
  }
  // 浏览器原生 lazy 图片在进入视口前本来就不会发请求，不能从挂载时刻开始计超时。
  if (element.loading === 'lazy' && typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      if (coverWatchObservers.get(element) === observer) coverWatchObservers.delete(element)
      armTimeout()
    }, { rootMargin: '600px' })
    coverWatchObservers.set(element, observer)
    observer.observe(element)
    return
  }
  armTimeout()
}

function handleCoverLoad(event: Event): void {
  clearCoverFallbackTimer(event.currentTarget as HTMLImageElement)
}

/** 外部封面明确加载失败时使用稳定占位图，避免留下破损图片。 */
function handleCoverError(event: Event): void {
  const image = event.currentTarget as HTMLImageElement
  clearCoverFallbackTimer(image)
  degradeCover(image)
}

onBeforeUnmount(() => {
  externalController?.abort()
  cancelPreviewPrefetchIdle()
  for (const timer of coverFallbackTimers.values()) window.clearTimeout(timer)
  coverFallbackTimers.clear()
  for (const observer of coverWatchObservers.values()) observer.disconnect()
  coverWatchObservers.clear()
})

void load()
</script>

<template>
  <div class="page-stack search-page">
    <section class="search-panel">
      <form class="large-search" role="search" @submit.prevent="submitSearch">
        <svg class="large-search-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.4" />
          <path d="m15.7 15.7 4.1 4.1" />
        </svg>
        <input v-model="keyword" aria-label="搜索作品" placeholder="输入作品名称" autofocus />
        <button type="submit" class="search-submit" :disabled="!keyword.trim()">搜索</button>
      </form>
      <label class="search-scope">搜索范围
        <select aria-label="搜索范围" :value="aggregate ? 'saved' : 'current'" @change="router.push({ path: '/search', query: { keyword: keyword.trim(), scope: ($event.target as HTMLSelectElement).value === 'saved' ? 'saved' : undefined } })">
          <option value="current">当前来源</option>
          <option value="saved">全部已保存来源</option>
        </select>
      </label>
      <div v-if="!aggregate && !activeSubscription()" class="filter-row">
        <button
          v-for="item in chips"
          :key="item"
          type="button"
          class="filter-chip"
          :class="{ 'is-active': chip === item }"
          :aria-pressed="chip === item"
          @click="selectChip(item)"
        >
          {{ item }}
        </button>
      </div>
    </section>

    <section ref="resultsPanel" class="search-results" aria-label="搜索结果" tabindex="-1" :aria-busy="externalLoading">
      <div v-if="aggregate" role="status" aria-label="来源搜索状态">
        <p v-if="!sourceStatuses.length && !externalLoading" class="muted">暂无可搜索的已保存来源，请先添加订阅。</p>
        <p v-for="source in sourceStatuses" :key="`${source.subscriptionUrl}:${source.sourceIndex}`" class="muted">{{ source.sourceName }}：{{ ({ queued: '等待搜索', loading: '正在搜索', success: `找到 ${source.count} 条`, empty: '没有匹配', error: '搜索失败，可重试', invalid: '规则或接口契约不兼容', timeout: '搜索超时，可重试', cancelled: '已取消' })[source.status] }}</p>
        <button v-if="sourceStatuses.some(source => source.status === 'error' || source.status === 'invalid' || source.status === 'timeout')" type="button" class="secondary-button" @click="load">重试全部来源</button>
        <button v-if="externalLoading || externalSupplementLoading" type="button" class="secondary-button" @click="cancelExternalSearch">取消搜索</button>
      </div>
      <p v-if="externalNotice" class="muted" role="status">{{ externalNotice }}</p>
      <div v-if="filteredBundledResults.length" class="result-list bundled-result-list" aria-label="随包已有线路">
        <article
          v-for="(work, index) in filteredBundledResults"
          :key="work.id"
          class="result-row external-result-row bundled-result-row"
        >
          <span class="result-rank">{{ String(index + 1).padStart(2, '0') }}</span>
          <img :src="bundledResultCover(work.id)" :data-bundled-cover="bundledResultCover(work.id)" :alt="`${work.title} 封面`" :loading="index < 2 ? 'eager' : 'lazy'" :fetchpriority="index < 2 ? 'high' : 'low'" decoding="async" referrerpolicy="no-referrer" class="search-cover" @error="handleCoverError" />
          <span class="result-copy">
            <strong>{{ work.title }}</strong>
            <span class="tag-list">
              <em>随包线路</em>
              <em>{{ work.lines.length }} 集收录</em>
            </span>
          </span>
          <span class="external-result-actions">
            <RouterLink class="primary-button" :to="`/anime/${work.id}`" :aria-label="`站内观看 ${work.title}`">站内观看</RouterLink>
          </span>
        </article>
      </div>

      <div v-if="externalLoading && !filteredBundledResults.length" class="feed-skeleton" aria-label="正在搜索"><span></span><span></span><span></span></div>
      <p v-else-if="externalLoading" class="muted" role="status">站内线路已显示，正在补充在线来源…</p>

      <div v-if="displayedExternalResults.length" class="result-list">
        <article
          v-for="(anime, index) in displayedExternalResults"
          :key="anime.variants.length > 1 ? `group:${anime.title}` : `${anime.subscriptionUrl ?? ''}:${anime.sourceIndex ?? ''}:${anime.sourceUrl}`"
          class="result-row external-result-row"
        >
          <span class="result-rank">{{ String(index + 1).padStart(2, '0') }}</span>
          <img :ref="watchCover" class="search-cover" :src="hitCover(anime)" :data-bundled-cover="bundledCover(anime.title)" :alt="`${anime.title} 封面`" :loading="index < 2 ? 'eager' : 'lazy'" :fetchpriority="index < 2 ? 'high' : 'low'" decoding="async" referrerpolicy="no-referrer" @load="handleCoverLoad" @error="handleCoverError" />
          <span class="result-copy">
            <strong>{{ anime.title }}</strong>
            <span v-if="anime.sourceName" class="muted">{{ aggregateSourceNames(anime) }}</span>
            <span v-if="anime.type || versionCaption(anime.title)" class="tag-list">
                <em v-if="anime.type">{{ anime.type }}</em>
                <em v-if="versionCaption(anime.title)">{{ versionCaption(anime.title) }}</em>
            </span>
          </span>
          <span class="external-result-actions">
            <a v-if="anime.kind === 'resource'" class="secondary-button" :href="anime.resourceUrl || anime.sourceUrl" target="_blank" rel="noreferrer noopener">打开资源</a>
            <RouterLink v-else class="secondary-button" :to="watchLocation(anime)">直接观看</RouterLink>
            <select
              v-if="aggregate && anime.variants.length > 1"
              class="source-choice"
              :aria-label="`选择 ${anime.title} 的来源`"
              @change="chooseAggregateSource($event, anime)"
            >
              <option v-for="(source, sourceIndex) in anime.variants" :key="`${source.subscriptionUrl}:${source.sourceIndex}:${source.sourceUrl}`" :value="sourceIndex">{{ source.sourceName || `来源 ${sourceIndex + 1}` }}</option>
            </select>
            <RouterLink
              v-if="!desktopMode && anime.kind !== 'resource' && anime.sourceIndex === undefined"
              class="secondary-button"
              :to="{ name: 'importRequest', query: { sourceUrl: anime.sourceUrl } }"
            >申请导入</RouterLink>
          </span>
        </article>
      </div>

      <p v-if="externalSupplementLoading && !externalLoading && filteredExternalResults.length" class="muted" role="status">正在查找更多来源…</p>
      <div v-if="externalError && filteredBundledResults.length && !aggregate" class="feed-error">
        <span role="status">在线来源暂不可用，随包线路仍可查看。</span>
        <RouterLink v-if="subscriptionState.sourceSelectionRequired" class="text-button" to="/mine">选择来源</RouterLink>
        <button v-else type="button" class="text-button" @click="loadExternal(query)">重试在线来源</button>
      </div>

      <div v-if="externalError && !filteredBundledResults.length" class="empty-state">
        <h3>{{ !aggregate && subscriptionState.sourceSelectionRequired ? '请重新选择来源' : '搜索失败' }}</h3>
        <p v-if="!aggregate && subscriptionState.sourceSelectionRequired">订阅中的原来源已变化，选择具体来源后再搜索。</p>
        <RouterLink v-if="!aggregate && subscriptionState.sourceSelectionRequired" class="secondary-button" to="/mine">选择来源</RouterLink>
        <button v-else type="button" class="secondary-button" @click="loadExternal(query)">重试</button>
      </div>

      <div v-else-if="!externalLoading && !filteredBundledResults.length && !filteredExternalResults.length" class="empty-state">
        <h3>{{ query ? '没有找到匹配作品' : '输入作品名称开始搜索' }}</h3>
        <RouterLink v-if="!desktopMode && query" class="primary-button" to="/ai">让 AI 帮我找番</RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.search-scope { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; gap: 12px; margin-top: 16px; color: var(--sanye-muted, #91a0ae); }
.search-scope select { flex: 1 1 180px; min-width: 0; min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--sanye-line, #334252); border-radius: 8px; background: var(--client-surface, #101923); color: var(--sanye-ink, #edf4fb); font: inherit; }
.search-scope select:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.search-results:focus-visible { outline: 2px solid #899565; outline-offset: 3px; }
.source-choice { min-height: 40px; max-width: 150px; padding: 6px 10px; border: 1px solid var(--sanye-line, #334252); border-radius: 8px; background: var(--client-surface, #101923); color: var(--sanye-ink, #edf4fb); font: inherit; }
</style>
