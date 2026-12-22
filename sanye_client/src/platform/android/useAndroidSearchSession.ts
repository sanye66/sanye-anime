import { computed, ref, watch as watchValue, type Ref } from 'vue'
import { activeSubscriptionContent, activeSubscriptionScope, subscriptionState } from '../../subscriptions'
import { searchBundledCatalog } from '../../data/bundledSearch'
import type { AggregateSourceState } from './aggregateSearch'
import { probeInlineMedia } from './inlineMediaLoader'
import { recentSearches, rememberSearch, clearRecentSearches, removeRecentSearch } from './searchMemory'
import { createSearchVersionChecks } from './searchVersions'
import { androidSource, sourceHitKey, type SourceContext, type SourceHit, type SourcePreview, type SourceSearchResult } from './source'

interface AndroidSearchSessionOptions {
  usingSubscription: Readonly<Ref<boolean>>
  repositoryHits: Ref<SourceHit[]>
  sourceError: Ref<string>
  withNativeTimeout<T>(promise: Promise<T>, ms: number): Promise<T>
  fetchPreview(url: string, fresh: boolean, context?: SourceContext): Promise<SourcePreview>
  warmTopHit(hits: SourceHit[]): Promise<void>
  isSearchPage(): boolean
  onSearchStart(): void
}

export function useAndroidSearchSession({
  usingSubscription, repositoryHits, sourceError, withNativeTimeout, fetchPreview, warmTopHit, isSearchPage, onSearchStart,
}: AndroidSearchSessionOptions) {
  const sourceKeyword = ref('')
  const sourceHits = ref<SourceHit[]>([])
  const searchSourceFilter = ref('')
  const bundledSearchResults = computed(() => searchBundledCatalog(sourceKeyword.value))
  let searchRequest = 0
  let searchTimer: ReturnType<typeof setTimeout> | null = null
  /** 列表对应的关键词，同词刷新时保留列表直到新结果到达。 */
  let lastHitsKeyword = ''
  let searchInFlightKeyword = ''

  const searchLoading = ref(false)
  const searchProgress = ref('')
  const searchNotice = ref('')
  const showingPreviousSearchResults = ref(false)
  const searchScope = ref<'current' | 'all'>('current')
  const searchSourceUnavailable = computed(() => searchScope.value === 'current' && usingSubscription.value
    && (subscriptionState.value.sourceSelectionRequired || !activeSubscriptionContent()))
  const aggregateStates = ref<AggregateSourceState[]>([])
  let aggregateController: AbortController | undefined
  function searchScopeKey() { return searchScope.value === 'all' ? `${activeSubscriptionScope()}\u0000all` : activeSubscriptionScope() }
  function cancelAggregate() {
    aggregateController?.abort()
    aggregateController = undefined
  }

  function clearSearchTimer() {
    if (searchTimer === null) return
    clearTimeout(searchTimer)
    searchTimer = null
  }

  function invalidateRequest() {
    searchRequest++
    searchLoading.value = false
    searchInFlightKeyword = ''
  }

  function clearSearchResults() {
    lastHitsKeyword = ''
    sourceHits.value = []
    aggregateStates.value = []
    searchSourceFilter.value = ''
    searchNotice.value = ''
    showingPreviousSearchResults.value = false
    sourceError.value = ''
  }

  function cancelAggregateSearch() {
    searchNotice.value = '已取消搜索'
    sourceError.value = ''
    cancelAggregate()
  }
  /** 是否真的搜过：没搜过就不该显示「没有找到匹配作品」。 */
  const sourceSearched = ref(false)

  const recentKeywords = ref(recentSearches(activeSubscriptionScope()))
  function clearSearchMemory() { clearRecentSearches(activeSubscriptionScope()); recentKeywords.value = [] }
  function removeSearchMemory(word: string) { recentKeywords.value = removeRecentSearch(activeSubscriptionScope(), word) }

  const rejectedSearchVersions = ref(new Set<string>())
  const verifiedSearchVersions = ref(new Set<string>())
  const searchVersionChecks = createSearchVersionChecks({
    preview: options => fetchPreview(options.sourceUrl, false, options.sourceContext),
    resolve: (url, context) => androidSource.resolve(url, context),
    probe: options => probeInlineMedia(options.url, options.mimeType, options.headers),
    onResult(result) {
      if (result.playbackVerified) {
        verifiedSearchVersions.value = new Set([...verifiedSearchVersions.value, result.key])
      }
      if (result.status !== 'unsupported') return
      rejectedSearchVersions.value = new Set(searchVersionChecks.rejectedKeys)
    },
  })

  /**
   * 第一次检索最容易撞上来源冷启动（线程/连接刚建立）而单次超时：
   * 静默隔 350ms 重试一次，仍然失败才把错误交给界面。
   * 两次都加 JS 侧期限（VQ-61）：原生 15s 兜底之外再守一道，避免接口永久悬空时按钮一直禁用。
   */
  async function requestHits(keyword: string, request: number, progress: (result: SourceSearchResult) => void): Promise<SourceSearchResult> {
    if (searchScope.value === 'all') {
      aggregateController = new AbortController()
      return androidSource.aggregateSearch({ keyword, signal: aggregateController.signal }, result => {
        if (request !== searchRequest) return
        aggregateStates.value = result.sources
        progress(result)
      })
    }
    if (activeSubscriptionContent()) return await withNativeTimeout(androidSource.search({ keyword }, progress), 13_000)
    try { return await withNativeTimeout(androidSource.search({ keyword }, progress), 15_000) }
    catch (cause) {
      if ((cause as { code?: string })?.code === 'E_SEARCH_CANCELLED' || request !== searchRequest) return { hits: [] }
      await new Promise((resolve) => setTimeout(resolve, 350))
      if (request !== searchRequest) return { hits: [] }
      return await withNativeTimeout(androidSource.search({ keyword }, progress), 15_000)
    }
  }

  /** 输入即搜：停止输入 280ms 后自动检索；同一关键词不重复打来源。 */
  watchValue(sourceKeyword, (value, previous) => {
    const keyword = value.trim().toLocaleLowerCase()
    if (keyword === previous.trim().toLocaleLowerCase()) return
    cancelAggregate()
    clearSearchTimer()
    invalidateRequest()
    clearSearchResults()
    sourceSearched.value = false
    searchProgress.value = ''
    searchVersionChecks.cancel()
    if (!keyword) return
    searchTimer = setTimeout(() => { searchTimer = null; void searchSources() }, 280)
  }, { flush: 'sync' })

  watchValue(searchScope, () => {
    cancelAggregate()
    invalidateRequest()
    clearSearchResults()
    searchVersionChecks.cancel()
    if (sourceKeyword.value.trim()) void searchSources()
  })

  async function searchSources() {
    clearSearchTimer()
    const keyword = sourceKeyword.value.trim()
    if (!keyword) return
    if (searchSourceUnavailable.value) {
      sourceError.value = bundledSearchResults.value.length
        ? '在线来源未就绪，随包线路仍可查看。'
        : '来源未就绪，请重新选择。'
      sourceSearched.value = true
      return
    }
    const normalizedKeyword = keyword.toLocaleLowerCase()
    const cacheKey = `${searchScopeKey()}\u0000${normalizedKeyword}`
    // 同一个词复用在途请求，换词后忽略旧请求的结果。
    if (searchLoading.value && cacheKey === searchInFlightKeyword) return
    cancelAggregate()
    aggregateStates.value = []
    searchNotice.value = ''
    showingPreviousSearchResults.value = searchScope.value === 'all' && cacheKey === lastHitsKeyword && sourceHits.value.length > 0
    const request = ++searchRequest
    searchInFlightKeyword = cacheKey
    searchLoading.value = true
    searchProgress.value = '正在搜索来源…'
    sourceError.value = ''
    sourceSearched.value = true
    // 主动检索也是封面重试边界：网络恢复后不能因为本会话曾失败一次就永久停在占位图。
    onSearchStart()
    recentKeywords.value = rememberSearch(activeSubscriptionScope(), keyword)
    // 连点两次搜索时不要先把上一次的结果清空：清空 + 来源请求排队会让界面看起来“搜不到”。
    if (cacheKey !== lastHitsKeyword) {
      searchVersionChecks.cancel()
      verifiedSearchVersions.value = new Set()
      sourceHits.value = []
      searchSourceFilter.value = ''
    }
    const currentHits = new Map<string, SourceHit>()
    const publish = (result: SourceSearchResult) => {
      if (request !== searchRequest || `${searchScopeKey()}\u0000${sourceKeyword.value.trim().toLocaleLowerCase()}` !== cacheKey) return
      const hits = result.hits
      for (const hit of hits) currentHits.set(sourceHitKey(hit), hit)
      if (sourceKeyword.value.trim().toLocaleLowerCase() === normalizedKeyword) {
        // 同一关键词的空结果（来源抖动或竞速超时）保留上一次的结果，而不是直接显示“没有找到”。
        if (hits.length || !sourceHits.value.length) {
          if (searchScope.value === 'all' && hits.length) { sourceHits.value = []; showingPreviousSearchResults.value = false }
          const merged = new Map(sourceHits.value.map(hit => [sourceHitKey(hit), hit]))
          for (const hit of hits) merged.set(sourceHitKey(hit), hit)
          sourceHits.value = [...merged.values()]
          lastHitsKeyword = cacheKey
        }
        if (searchScope.value === 'current') warmTopHit(sourceHits.value)
      }
      searchProgress.value = result.total ? `搜索中 ${result.completed ?? 0}/${result.total}` : '搜索中…'
    }
    try {
      const result = await requestHits(keyword, request, publish)
      if (request !== searchRequest || `${searchScopeKey()}\u0000${sourceKeyword.value.trim().toLocaleLowerCase()}` !== cacheKey) return
      publish(result)
      if (!result.warnings?.length && (!result.total || result.completed === result.total)) {
        showingPreviousSearchResults.value = false
        sourceHits.value = [...currentHits.values()]
        lastHitsKeyword = cacheKey
      }
      // 搜索先展示，后台最多两项核查；检查只更新提示，不删除已展示的作品。
      // 首条预热优先；离开搜索或更换关键词后，旧任务不再入队。
      if (searchScope.value === 'current') void warmTopHit(sourceHits.value).then(() => {
        if (request === searchRequest && isSearchPage() && `${searchScopeKey()}\u0000${sourceKeyword.value.trim().toLocaleLowerCase()}` === cacheKey) {
          void searchVersionChecks.enqueue(result.hits.filter(hit => hit.kind !== 'resource'))
        }
      })
      if (searchScope.value === 'current' && usingSubscription.value) {
        const merged = new Map(repositoryHits.value.map(hit => [sourceHitKey(hit), hit]))
        for (const hit of result.hits) merged.set(sourceHitKey(hit), hit)
        repositoryHits.value = [...merged.values()].slice(0, 200)
      }
      if (searchScope.value === 'all' && aggregateStates.value.some(state => state.status === 'cancelled')) {
        searchNotice.value = '已取消搜索'
        sourceError.value = ''
      } else if (result.warnings?.length) {
        const allUnavailable = aggregateStates.value.length > 0 && aggregateStates.value.every(({ status }) =>
          status === 'failed' || status === 'invalid' || status === 'timeout')
        sourceError.value = allUnavailable
          ? bundledSearchResults.value.length ? '所有在线来源暂不可用，随包线路仍可查看。' : '所有在线来源暂不可用，可重新搜索。'
          : '部分来源暂不可用，可重试。'
      }
    }
    catch {
      if (request === searchRequest && `${searchScopeKey()}\u0000${sourceKeyword.value.trim().toLocaleLowerCase()}` === cacheKey) sourceError.value = bundledSearchResults.value.length
        ? '在线来源暂不可用，随包线路仍可查看。'
        : '搜索失败，请检查网络后重试。'
    }
    // 只有最新一次请求能收掉「读取中」：被取代的旧请求结束时不能把新请求的状态一起清掉。
    finally { if (request === searchRequest) { searchLoading.value = false; searchProgress.value = ''; searchInFlightKeyword = '' } }
  }

  function resetSearchForSubscription() {
    cancelAggregate()
    invalidateRequest()
    clearSearchResults()
    searchVersionChecks.reset()
    rejectedSearchVersions.value = new Set()
    verifiedSearchVersions.value = new Set()
    recentKeywords.value = recentSearches(activeSubscriptionScope())
    searchProgress.value = ''
    sourceSearched.value = false
  }

  function leaveSearch() {
    clearSearchTimer()
    if (aggregateController) {
      cancelAggregate()
      invalidateRequest()
    }
    searchVersionChecks.cancel()
  }

  function disposeSearch() {
    cancelAggregate()
    invalidateRequest()
    searchVersionChecks.cancel()
    clearSearchTimer()
  }

  return {
    sourceKeyword,
    sourceHits,
    bundledSearchResults,
    searchSourceFilter,
    searchLoading,
    searchProgress,
    searchScope,
    searchSourceUnavailable,
    searchNotice,
    showingPreviousSearchResults,
    aggregateStates,
    sourceSearched,
    recentKeywords,
    rejectedSearchVersions,
    verifiedSearchVersions,
    searchSources,
    cancelAggregateSearch,
    cancelSearchVersionChecks: searchVersionChecks.cancel,
    clearSearchMemory,
    removeSearchMemory,
    resetSearchForSubscription,
    leaveSearch,
    disposeSearch,
  }
}
