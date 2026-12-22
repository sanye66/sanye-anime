<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { animeApi } from '@/api/anime'
import { favoriteApi } from '@/api/favorite'
import { isAbortError, resolveAssetUrl } from '@/api/http'
import { handleCoverFallback, placeholderCover } from '@/data/coverFallback'
import type { AnimeCard } from '@/api/types'
import { animeCatalog, animeCatalogMap } from '@/data/animeCatalog'
import {
  compareCatalogEntries,
  dedupeCatalogEntries,
  inferCatalogIdentity,
  type CatalogKind,
  type CatalogSort,
} from '@/data/catalogDiscovery'

type YearFilter = '全部年份' | '2026' | '2025' | '2024' | '2023' | '2022及更早'
type KindFilter = '全部形态' | '正篇' | '特别篇' | '剧场版'
const languageLabels: Record<string, string> = {
  ja: '日语',
  zh: '中文',
  en: '英语',
  ko: '韩语',
}
const languageValuePattern = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/
const broadcastQuarterPattern = /^\d{4}-Q[1-4]$/

interface RepoCard {
  id: string
  title: string
  meta: string
  tags: string[]
  score?: number
  cover: string
  finished: boolean
  displayOnly: boolean
  catalogOrder: number
}

const route = useRoute()
const router = useRouter()
const retrying = ref(false)
const retryButton = ref<HTMLButtonElement>()
const repositoryResult = ref<HTMLDivElement>()
const typeOptions = ['全部类型', '原创动画', '电视动画', '剧场版', '网络动画'] as const
const statusOptions = ['全部状态', '连载中', '已完结'] as const
const yearOptions: YearFilter[] = ['全部年份', '2026', '2025', '2024', '2023', '2022及更早']
const kindOptions: KindFilter[] = ['全部形态', '正篇', '特别篇', '剧场版']
const kindByLabel: Record<Exclude<KindFilter, '全部形态'>, CatalogKind> = {
  正篇: 'main',
  特别篇: 'special',
  剧场版: 'movie',
}
const sortOptions: { value: CatalogSort; label: string }[] = [
  { value: 'catalog', label: '目录顺序' },
  { value: 'newest', label: '年份最新' },
  { value: 'score', label: '评分最高' },
  { value: 'title', label: '标题顺序' },
]

function queryValue(name: string): string {
  const value = route.query[name]
  return typeof value === 'string' ? value : ''
}

function initialYear(): YearFilter {
  if (queryValue('yearBefore') === '2022') return '2022及更早'
  const year = queryValue('year') as YearFilter
  return yearOptions.includes(year) ? year : '全部年份'
}

function initialPage(): number {
  const value = Number(queryValue('page'))
  return Number.isInteger(value) && value > 0 ? value : 1
}

function initialKind(): KindFilter {
  const value = queryValue('kind')
  return (Object.entries(kindByLabel).find(([, kind]) => kind === value)?.[0] as KindFilter | undefined) ?? '全部形态'
}

function initialSeason(): string {
  const value = Number(queryValue('season'))
  return Number.isInteger(value) && value > 0 && value <= 100 ? String(value) : '全部季度'
}

function initialLanguage(): string {
  const value = queryValue('language').toLowerCase()
  return languageValuePattern.test(value) ? value : '全部语言'
}

function initialBroadcastQuarter(): string {
  const value = queryValue('broadcastQuarter').toUpperCase()
  return broadcastQuarterPattern.test(value) ? value : '全部播出季度'
}

function languageLabel(value?: string): string {
  if (!value) return '语言未知'
  return languageLabels[value] ?? value
}

function broadcastQuarterLabel(value: string): string {
  return `${value.slice(0, 4)} 年 Q${value.slice(-1)}`
}

const keyword = ref(queryValue('keyword'))
const selectedType = ref(typeOptions.includes(queryValue('type') as typeof typeOptions[number]) ? queryValue('type') : '全部类型')
const selectedStatus = ref(statusOptions.includes(queryValue('status') as typeof statusOptions[number]) ? queryValue('status') : '全部状态')
const selectedTag = ref('全部标签')
const selectedYear = ref<YearFilter>(initialYear())
const selectedKind = ref<KindFilter>(initialKind())
const selectedSeason = ref(initialSeason())
const selectedLanguage = ref(initialLanguage())
const selectedBroadcastQuarter = ref(initialBroadcastQuarter())
const catalogSort = ref<CatalogSort>(sortOptions.some(option => option.value === queryValue('sort'))
  ? queryValue('sort') as CatalogSort
  : 'catalog')
const page = ref(initialPage())
const size = 12
const items = ref<RepoCard[]>([])
const total = ref(0)
const totalPages = ref(0)
const loading = ref(false)
const error = ref(false)
const fallback = ref(false)
const collectedIds = ref<string[]>([])
const collectionPending = ref<string[]>([])
const collectionError = ref(false)
let requestController: AbortController | null = null

const tagOptions = computed(() => ['全部标签', ...new Set(animeCatalog.flatMap(anime => anime.tags))])
const seasonOptions = ['全部季度', ...new Set(animeCatalog
  .map(anime => inferCatalogIdentity({ id: anime.slug, title: anime.title, type: anime.type, tags: anime.tags }))
  .filter(identity => identity.kind === 'main' && identity.season > 0)
  .map(identity => identity.season)
  .sort((left, right) => left - right)
  .map(String))]
const languageOptions = computed(() => ['全部语言', ...new Set(animeCatalog.map(anime => anime.language).filter(Boolean))]
  .sort((left, right) => languageLabel(left).localeCompare(languageLabel(right), 'zh-CN')))
const broadcastQuarterOptions = computed(() => ['全部播出季度', ...new Set(animeCatalog
  .filter(anime => anime.broadcastYear && anime.broadcastQuarter)
  .map(anime => `${anime.broadcastYear}-Q${anime.broadcastQuarter}`)
  .sort()
  .reverse())])
const hasFilters = computed(() => Boolean(keyword.value.trim()) || selectedType.value !== '全部类型' || selectedStatus.value !== '全部状态'
  || selectedTag.value !== '全部标签' || selectedYear.value !== '全部年份' || selectedKind.value !== '全部形态'
  || selectedSeason.value !== '全部季度' || selectedLanguage.value !== '全部语言'
  || selectedBroadcastQuarter.value !== '全部播出季度' || catalogSort.value !== 'catalog')

/** 将目录筛选和页码写入 URL，刷新、分享和前后导航都恢复同一状态。 */
function syncRepositoryQuery() {
  const query = { ...route.query }
  const assign = (name: string, value?: string) => {
    if (value) query[name] = value
    else delete query[name]
  }
  assign('type', selectedType.value === '全部类型' ? undefined : selectedType.value)
  assign('status', selectedStatus.value === '全部状态' ? undefined : selectedStatus.value)
  assign('tag', selectedTag.value === '全部标签' ? undefined : selectedTag.value)
  assign('kind', selectedKind.value === '全部形态' ? undefined : kindByLabel[selectedKind.value])
  assign('season', selectedSeason.value === '全部季度' ? undefined : selectedSeason.value)
  assign('language', selectedLanguage.value === '全部语言' ? undefined : selectedLanguage.value)
  assign('broadcastQuarter', selectedBroadcastQuarter.value === '全部播出季度' ? undefined : selectedBroadcastQuarter.value)
  assign('sort', catalogSort.value === 'catalog' ? undefined : catalogSort.value)
  if (selectedYear.value === '全部年份') {
    delete query.year
    delete query.yearBefore
  } else if (selectedYear.value === '2022及更早') {
    delete query.year
    query.yearBefore = '2022'
  } else {
    query.year = selectedYear.value
    delete query.yearBefore
  }
  assign('page', page.value > 1 ? String(page.value) : undefined)
  void router.replace({ query })
}

const routeStateKey = computed(() => [
  route.query.keyword,
  route.query.type,
  route.query.status,
  route.query.tag,
  route.query.kind,
  route.query.season,
  route.query.language,
  route.query.broadcastQuarter,
  route.query.year,
  route.query.yearBefore,
  route.query.sort,
  route.query.page,
].join('|'))
/** 从 URL 应用可恢复状态，非法值回到稳定默认值而不是污染请求。 */
function applyRepositoryQuery() {
  keyword.value = queryValue('keyword')
  selectedType.value = typeOptions.includes(queryValue('type') as typeof typeOptions[number]) ? queryValue('type') : '全部类型'
  selectedStatus.value = statusOptions.includes(queryValue('status') as typeof statusOptions[number]) ? queryValue('status') : '全部状态'
  const tag = queryValue('tag')
  selectedTag.value = tag && tagOptions.value.includes(tag) ? tag : '全部标签'
  selectedYear.value = initialYear()
  selectedKind.value = initialKind()
  selectedSeason.value = initialSeason()
  selectedLanguage.value = initialLanguage()
  selectedBroadcastQuarter.value = initialBroadcastQuarter()
  catalogSort.value = sortOptions.some(option => option.value === queryValue('sort'))
    ? queryValue('sort') as CatalogSort
    : 'catalog'
  page.value = initialPage()
}

/** 同时清除关键词和筛选，回到完整片库。 */
function resetFilters() {
  selectedType.value = '全部类型'
  selectedStatus.value = '全部状态'
  selectedTag.value = '全部标签'
  selectedYear.value = '全部年份'
  selectedKind.value = '全部形态'
  selectedSeason.value = '全部季度'
  selectedLanguage.value = '全部语言'
  selectedBroadcastQuarter.value = '全部播出季度'
  catalogSort.value = 'catalog'
  page.value = 1
  const query = { ...route.query }
  for (const key of ['keyword', 'type', 'status', 'tag', 'kind', 'season', 'language', 'broadcastQuarter',
    'year', 'yearBefore', 'sort', 'page']) delete query[key]
  void router.replace({ query })
}

type SelectFilter = 'type' | 'status' | 'tag' | 'kind' | 'season' | 'language' | 'broadcastQuarter' | 'year' | 'sort'

/** 用户选择筛选后只提交一次 URL 变更；URL 监听负责唯一一次数据加载。 */
function changeFilter(name: SelectFilter, event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (name === 'type') selectedType.value = value
  else if (name === 'status') selectedStatus.value = value
  else if (name === 'tag') selectedTag.value = value
  else if (name === 'kind') selectedKind.value = value as KindFilter
  else if (name === 'season') selectedSeason.value = value
  else if (name === 'language') selectedLanguage.value = value
  else if (name === 'broadcastQuarter') selectedBroadcastQuarter.value = value
  else if (name === 'year') selectedYear.value = value as YearFilter
  else catalogSort.value = value as CatalogSort
  page.value = 1
  syncRepositoryQuery()
}

/** 将 API 作品卡片转换为仓库卡片展示模型。 */
function toRepoCard(card: AnimeCard): RepoCard {
  const local = animeCatalogMap[String(card.id)]
  const language = languageLabel(card.language ?? local?.language)
  const broadcast = card.broadcastYear && card.broadcastQuarter
    ? `Q${card.broadcastQuarter}`
    : local?.broadcastQuarter
      ? `Q${local.broadcastQuarter}`
      : ''
  return {
    id: String(card.id),
    title: local?.title ?? card.title,
    meta: `${card.year ?? ''} · ${language}${broadcast ? ` · ${broadcast}` : ''} · ${card.type} · ${card.updateText ?? ''}`,
    tags: card.tags ?? [],
    score: card.score,
    cover: resolveAssetUrl(local?.cover) ?? resolveAssetUrl(card.coverUrl && !card.coverUrl.includes('anime-placeholder') ? card.coverUrl : undefined) ?? placeholderCover,
    finished: card.updateText === '已完结',
    displayOnly: local?.provenance.rightsStatus === 'display-only',
    catalogOrder: local?.seriesOrder ?? 10000,
  }
}

/** 远端等待或失败时仍用随包目录提供可浏览、可进入详情的本地结果。 */
function localRepositoryCards(): RepoCard[] {
  return filteredLocal.value.map((anime) => ({
    id: anime.slug,
    title: anime.title,
    meta: `${anime.releaseYear} · ${languageLabel(anime.language)}${anime.broadcastQuarter ? ` · Q${anime.broadcastQuarter}` : ''} · ${anime.meta}`,
    tags: anime.tags.slice(0, 3),
    score: anime.popularity,
    cover: anime.cover,
    finished: anime.status === '已完结',
    displayOnly: anime.provenance.rightsStatus === 'display-only',
    catalogOrder: anime.seriesOrder,
  }))
}

/** 按当前筛选条件加载仓库列表，失败时切换本地数据筛选。 */
async function load(): Promise<void> {
  requestController?.abort()
  const controller = new AbortController()
  requestController = controller
  loading.value = true
  error.value = false
  const localItems = localRepositoryCards()
  items.value = localItems
  total.value = localItems.length
  totalPages.value = Math.ceil(localItems.length / size)
  fallback.value = true
  const yearValue = Number(selectedYear.value)
  try {
    const result = await animeApi.list({
      keyword: keyword.value.trim() || undefined,
      type: selectedType.value === '全部类型' ? undefined : selectedType.value,
      status: selectedStatus.value === '全部状态' ? undefined : selectedStatus.value,
      tag: selectedTag.value === '全部标签' ? undefined : selectedTag.value,
      kind: selectedKind.value === '全部形态' ? undefined : kindByLabel[selectedKind.value],
      season: selectedSeason.value === '全部季度' ? undefined : Number(selectedSeason.value),
      language: selectedLanguage.value === '全部语言' ? undefined : selectedLanguage.value,
      broadcastYear: selectedBroadcastQuarter.value === '全部播出季度'
        ? undefined
        : Number(selectedBroadcastQuarter.value.slice(0, 4)),
      broadcastQuarter: selectedBroadcastQuarter.value === '全部播出季度'
        ? undefined
        : Number(selectedBroadcastQuarter.value.slice(-1)),
      year: Number.isFinite(yearValue) ? yearValue : undefined,
      yearBefore: selectedYear.value === '2022及更早' ? 2022 : undefined,
      sort: catalogSort.value,
      page: 1,
      size: 50,
    }, { signal: controller.signal })
    const merged = new Map(localItems.map(item => [item.id, item]))
    for (const item of result.items.map(toRepoCard)) merged.set(item.id, item)
    items.value = [...merged.values()]
    total.value = items.value.length
    totalPages.value = Math.ceil(items.value.length / size)
    fallback.value = false
  } catch (cause) {
    if (isAbortError(cause)) return
    fallback.value = true
    error.value = true
    items.value = localItems
    total.value = items.value.length
    totalPages.value = Math.ceil(items.value.length / size)
  } finally {
    if (requestController === controller) {
      requestController = null
      loading.value = false
    }
  }
}

async function retryRepository() {
  if (retrying.value) return
  retrying.value = true
  await load()
  const restoreFocus = !error.value && !loading.value && document.activeElement === retryButton.value
  retrying.value = false
  if (restoreFocus) {
    await nextTick()
    repositoryResult.value?.focus({ preventScroll: true })
  }
}

/** 每个季度直接作为独立卡片，并按目录统一定义的系列、正篇、Part 和特别篇顺序展示。 */
const repositoryCards = computed(() => {
  return dedupeCatalogEntries(items.value)
    .sort((left, right) => catalogSort.value === 'catalog' && left.catalogOrder !== right.catalogOrder
      ? left.catalogOrder - right.catalogOrder
      : compareCatalogEntries(left, right, catalogSort.value))
})
const visibleRepositoryCards = computed(() => repositoryCards.value.slice((page.value - 1) * size, page.value * size))

const filteredLocal = computed(() => {
  const normalizedKeyword = keyword.value.trim().toLowerCase()
  return animeCatalog.filter((anime) => {
    const matchesKeyword =
      !normalizedKeyword ||
      [anime.title, anime.subtitle, anime.description, ...anime.tags].join(' ').toLowerCase().includes(normalizedKeyword)
    const matchesType = selectedType.value === '全部类型' || anime.type === selectedType.value
    const matchesStatus = selectedStatus.value === '全部状态' || anime.status === selectedStatus.value
    const matchesTag = selectedTag.value === '全部标签' || anime.tags.includes(selectedTag.value)
    const identity = inferCatalogIdentity({ id: anime.slug, title: anime.title, type: anime.type, tags: anime.tags })
    const matchesKind = selectedKind.value === '全部形态' || identity.kind === kindByLabel[selectedKind.value]
    const matchesSeason = selectedSeason.value === '全部季度' || identity.season === Number(selectedSeason.value)
    const matchesLanguage = selectedLanguage.value === '全部语言' || anime.language === selectedLanguage.value
    const matchesBroadcastQuarter = selectedBroadcastQuarter.value === '全部播出季度'
      || `${anime.broadcastYear}-Q${anime.broadcastQuarter}` === selectedBroadcastQuarter.value
    const matchesYear =
      selectedYear.value === '全部年份' ||
      (selectedYear.value === '2022及更早' ? anime.releaseYear <= 2022 : anime.releaseYear === Number(selectedYear.value))
    return matchesKeyword && matchesType && matchesStatus && matchesTag && matchesKind && matchesSeason
      && matchesLanguage && matchesBroadcastQuarter && matchesYear
  })
})

/** 登录用户调用收藏接口，匿名用户仅切换本地展示标记。 */
async function toggleCollection(id: string) {
  if (collectionPending.value.includes(id)) return
  if (fallback.value) {
    collectedIds.value = collectedIds.value.includes(id)
      ? collectedIds.value.filter((item) => item !== id)
      : [...collectedIds.value, id]
    return
  }
  const target = !collectedIds.value.includes(id)
  collectionError.value = false
  collectionPending.value = [...collectionPending.value, id]
  collectedIds.value = target
    ? [...collectedIds.value, id]
    : collectedIds.value.filter((item) => item !== id)
  try {
    if (target) {
      await favoriteApi.add(id)
    } else {
      await favoriteApi.remove(id)
    }
  } catch {
    collectionError.value = true
    collectedIds.value = target
      ? collectedIds.value.filter((item) => item !== id)
      : [...collectedIds.value, id]
  } finally {
    collectionPending.value = collectionPending.value.filter((item) => item !== id)
  }
}

/** 判断作品是否已经在当前页面标记收藏。 */
function isCollected(id: string) {
  return collectedIds.value.includes(id)
}

/** 在仓库分页范围内向前翻页。 */
function prevPage() {
  if (page.value > 1) {
    page.value -= 1
    syncRepositoryQuery()
  }
}

/** 在仓库分页范围内向后翻页。 */
function nextPage() {
  if (page.value < totalPages.value) {
    page.value += 1
    syncRepositoryQuery()
  }
}

watch(routeStateKey, () => {
  applyRepositoryQuery()
  void load()
}, { immediate: true })

onBeforeUnmount(() => requestController?.abort())
</script>

<template>
  <div class="page-stack anime-repository-page">
    <section class="section-heading repository-heading">
      <div>
        <span class="eyebrow">作品内容库 · 全部收录</span>
        <h2>番剧仓库</h2>
        <p>集中浏览全部番剧，按关键词、类型、语言、播出季度与年份找到下一部作品。</p>
      </div>
      <div class="repository-summary"><strong>{{ total }}</strong><span>部作品</span></div>
    </section>

    <section class="repository-toolbar" aria-label="番剧筛选工具">
      <label class="repository-select"><span>类型</span><select :value="selectedType" aria-label="按类型筛选" @change="changeFilter('type', $event)"><option v-for="type in typeOptions" :key="type" :value="type">{{ type }}</option></select></label>
      <label class="repository-select"><span>状态</span><select :value="selectedStatus" aria-label="按状态筛选" @change="changeFilter('status', $event)"><option v-for="status in statusOptions" :key="status" :value="status">{{ status }}</option></select></label>
      <label class="repository-select"><span>标签</span><select :value="selectedTag" aria-label="按标签筛选" @change="changeFilter('tag', $event)"><option v-for="tag in tagOptions" :key="tag" :value="tag">{{ tag }}</option></select></label>
      <label class="repository-select"><span>形态</span><select :value="selectedKind" aria-label="按作品形态筛选" @change="changeFilter('kind', $event)"><option v-for="kind in kindOptions" :key="kind" :value="kind">{{ kind }}</option></select></label>
      <label class="repository-select"><span>季序</span><select :value="selectedSeason" aria-label="按作品季序筛选" @change="changeFilter('season', $event)"><option v-for="season in seasonOptions" :key="season" :value="season">{{ season === '全部季度' ? season : `第 ${season} 季` }}</option></select></label>
      <label class="repository-select"><span>语言</span><select :value="selectedLanguage" aria-label="按语言筛选" @change="changeFilter('language', $event)"><option v-for="language in languageOptions" :key="language" :value="language">{{ language === '全部语言' ? language : languageLabel(language) }}</option></select></label>
      <label class="repository-select"><span>播出季度</span><select :value="selectedBroadcastQuarter" aria-label="按播出季度筛选" @change="changeFilter('broadcastQuarter', $event)"><option v-for="quarter in broadcastQuarterOptions" :key="quarter" :value="quarter">{{ quarter === '全部播出季度' ? quarter : broadcastQuarterLabel(quarter) }}</option></select></label>
      <label class="repository-select repository-year"><span>年份</span><select :value="selectedYear" aria-label="按年份筛选" @change="changeFilter('year', $event)"><option v-for="year in yearOptions" :key="year" :value="year">{{ year }}</option></select></label>
      <label class="repository-select"><span>排序</span><select :value="catalogSort" aria-label="作品排序" @change="changeFilter('sort', $event)"><option v-for="option in sortOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
    </section>

    <div ref="repositoryResult" class="repository-result-line" tabindex="-1">
      <span>当前显示 {{ visibleRepositoryCards.length }} / {{ total }} 部作品</span>
      <button v-if="hasFilters" class="text-button" type="button" @click="resetFilters">清除筛选</button>
      <span v-else>完整片库</span>
    </div>

    <div v-if="error || retrying" class="feed-error feed-retry">
      <span role="status">{{ retrying ? '正在重新连接片库。' : items.length ? '远端片库暂不可用，正在显示随包目录。' : '远端片库暂不可用，随包目录也没有匹配作品。' }}</span>
      <button ref="retryButton" type="button" class="text-button" :aria-disabled="retrying || undefined" @click="retryRepository">
        {{ retrying ? '重试中…' : '重试' }}
      </button>
    </div>
    <div v-if="collectionError" class="feed-error" role="status">收藏操作失败，请重试。</div>

    <section v-if="loading && !items.length" class="feed-skeleton" aria-label="正在加载番剧列表"><span></span><span></span><span></span><span></span></section>

    <section v-else-if="items.length" class="repository-grid" aria-label="番剧列表" :aria-busy="loading">
      <article v-for="anime in visibleRepositoryCards" :key="anime.id" class="repository-card">
        <RouterLink class="repository-cover-link" :to="`/anime/${anime.id}`" :aria-label="`查看 ${anime.title} 详情`">
          <img :src="anime.cover" :alt="`${anime.title} 动漫封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
          <span class="cover-shade"></span>
          <span class="repository-status" :class="{ finished: anime.finished }">{{ anime.displayOnly ? '资料展示' : anime.finished ? '已完结' : '连载中' }}</span>
          <span class="repository-popularity">{{ anime.score !== undefined ? `★ ${anime.score}` : '新作' }}</span>
          <span class="cover-play" aria-hidden="true">查看</span>
        </RouterLink>
        <div class="repository-card-body">
          <div class="repository-card-title">
            <div><strong>{{ anime.title }}</strong><span>{{ anime.meta }}</span></div>
            <button class="repository-collect" type="button" :aria-disabled="collectionPending.includes(anime.id) || undefined" :aria-label="isCollected(anime.id) ? `取消收藏 ${anime.title}` : `收藏 ${anime.title}`" :aria-pressed="isCollected(anime.id)" @click="toggleCollection(anime.id)">{{ isCollected(anime.id) ? '已收藏' : '收藏' }}</button>
          </div>
          <div class="repository-tags"><span v-for="tag in anime.tags" :key="tag">{{ tag }}</span></div>
        </div>
      </article>
    </section>

    <section v-else-if="!error" class="repository-empty" aria-live="polite"><span class="mine-library-icon" aria-hidden="true">⌁</span><h3>没有找到匹配作品</h3><p>试试更换关键词、语言、播出季度或年份。</p><button v-if="hasFilters" class="secondary-button" type="button" @click="resetFilters">查看全部作品</button></section>

    <nav v-if="totalPages > 1 && !fallback" class="repository-pagination" aria-label="分页">
      <button type="button" class="secondary-button" :disabled="page <= 1" @click="prevPage">← 上一页</button>
      <span>第 {{ page }} / {{ totalPages }} 页</span>
      <button type="button" class="secondary-button" :disabled="page >= totalPages" @click="nextPage">下一页 →</button>
    </nav>
  </div>
</template>
