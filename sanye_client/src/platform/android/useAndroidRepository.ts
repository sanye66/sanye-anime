import { computed, ref } from 'vue'
import { titleKey } from '../../data/titleKey'
import {
  activeSubscriptionContent,
  activeSubscriptionScope,
  activeSubscriptionSourceIndex,
} from '../../subscriptions'
import { androidRepository } from './repository'
import {
  androidSource,
  sourceHitKey,
  type SourceHit,
  type SourceSearchResult,
} from './source'

interface RepositoryOptions {
  hasSubscription: () => boolean
  openHit: (hit: SourceHit) => void
}

export function useAndroidRepository(options: RepositoryOptions) {
  const repositoryHits = ref<SourceHit[]>([])
  const repositoryLoading = ref(false)
  const repositoryMoreLoading = ref(false)
  const repositoryNextPages = ref<Record<number, number>>({})
  const repositoryIsDirectory = ref(false)
  const repositoryTruncated = ref(false)
  const repositoryDisplayLimit = ref(40)
  const repositoryQuery = ref('')
  const repositoryOrder = ref<'source' | 'title'>('source')
  const repositorySortOpen = ref(false)
  const repositoryError = ref('')
  const repositoryMoreFailed = ref(false)
  const repositoryCache = new Map<string, {
    hits: SourceHit[]
    nextPages: Record<number, number>
    directory: boolean
    truncated: boolean
    limit: number
    expires: number
  }>()
  let repositoryRequest = 0

  const repositoryEntries = computed(() => {
    const ranked = [...repositoryHits.value].filter(hit => hit.kind !== 'resource')
      .filter(hit => hit.title.toLocaleLowerCase().includes(repositoryQuery.value.trim().toLocaleLowerCase()))
      .sort((a, b) => repositoryOrder.value === 'title'
        ? a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
        : 0)
    const seen = new Set<string>()
    return ranked.filter(hit => {
      const key = titleKey(hit.title) || hit.sourceUrl
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  })
  const displayedRepositoryEntries = computed(() => repositoryEntries.value.slice(0, repositoryDisplayLimit.value))
  const repositoryHasNextPage = computed(() => Object.keys(repositoryNextPages.value).length > 0)

  async function showMoreRepository() {
    if (repositoryLoading.value) return
    if (repositoryDisplayLimit.value < repositoryEntries.value.length) {
      repositoryDisplayLimit.value += 40
      const cached = repositoryCache.get(activeSubscriptionScope())
      if (cached) cached.limit = repositoryDisplayLimit.value
      return
    }
    if (repositoryHasNextPage.value) await loadRepository(false, true)
  }

  async function loadRepository(refresh = false, more = false) {
    const content = activeSubscriptionContent()
    const scope = activeSubscriptionScope()
    const request = ++repositoryRequest
    if (!content) {
      repositoryLoading.value = false
      repositoryMoreLoading.value = false
      repositoryMoreFailed.value = false
      repositoryError.value = options.hasSubscription() ? '来源未就绪，请重试。' : ''
      return
    }
    repositoryLoading.value = true
    repositoryMoreLoading.value = more
    repositoryMoreFailed.value = false
    repositoryError.value = ''
    const cached = repositoryCache.get(scope)
    if (!refresh && !more && cached && cached.expires > Date.now()) {
      repositoryHits.value = [...cached.hits]
      repositoryNextPages.value = { ...cached.nextPages }
      repositoryIsDirectory.value = cached.directory
      repositoryTruncated.value = cached.truncated
      repositoryDisplayLimit.value = cached.limit
      repositoryLoading.value = false
      return
    }
    if (refresh || !more) {
      repositoryNextPages.value = {}
      repositoryTruncated.value = false
      repositoryDisplayLimit.value = 40
    }
    const publish = (result: SourceSearchResult) => {
      if (request !== repositoryRequest || activeSubscriptionScope() !== scope) return
      const merged = new Map(repositoryHits.value.map(hit => [sourceHitKey(hit), hit]))
      for (const hit of result.hits) merged.set(sourceHitKey(hit), hit)
      repositoryHits.value = [...merged.values()]
    }
    let repositoryComplete = false
    try {
      const capabilities = await androidRepository.capabilities(content, activeSubscriptionSourceIndex())
      if (request !== repositoryRequest || activeSubscriptionScope() !== scope) return
      const declared = capabilities.filter(capability => capability.repository && capability.search)
      repositoryIsDirectory.value = declared.length > 0
      if (declared.length) {
        if (!more && request === repositoryRequest && activeSubscriptionScope() === scope) repositoryHits.value = []
        const pending = declared.slice(0, 8)
          .filter(capability => !more || repositoryNextPages.value[capability.sourceIndex])
        let cursor = 0
        let failures = 0
        const read = async () => {
          while (cursor < pending.length && request === repositoryRequest && activeSubscriptionScope() === scope) {
            const capability = pending[cursor++]!
            try {
              const page = await androidRepository.readPage({
                content,
                sourceIndex: capability.sourceIndex,
                page: more ? repositoryNextPages.value[capability.sourceIndex] : 1,
              })
              if (request !== repositoryRequest || activeSubscriptionScope() !== scope) return
              publish({ hits: page.hits, warnings: page.warnings })
              if (page.truncated) repositoryTruncated.value = true
              if (page.warnings?.length) repositoryError.value = '部分来源暂不可用，可重试。'
              if (page.hasMore && page.nextPage) repositoryNextPages.value[capability.sourceIndex] = page.nextPage
              else delete repositoryNextPages.value[capability.sourceIndex]
            } catch {
              failures++
            }
          }
        }
        await Promise.all([read(), read()])
        if (failures && request === repositoryRequest) {
          repositoryMoreFailed.value = more
          repositoryError.value = more ? '下一页读取失败，请重试。'
            : repositoryHits.value.length ? '部分来源未返回' : '目录读取失败，请重试'
        }
        if (more && failures < pending.length && request === repositoryRequest && activeSubscriptionScope() === scope) {
          repositoryDisplayLimit.value += 40
        }
        repositoryComplete = failures === 0 && !repositoryError.value
      } else {
        if (more) return
        const result = await androidSource.search({ keyword: '动漫', refresh, background: true }, publish)
        publish(result)
        if (result.warnings?.length && request === repositoryRequest) repositoryError.value = '部分来源暂不可用，可重试。'
        repositoryComplete = !result.warnings?.length
          && (!result.total || result.completed === undefined || result.completed >= result.total)
      }
      if (request !== repositoryRequest) return
      if (!repositoryEntries.value.length && !repositoryError.value) repositoryError.value = '暂无作品，试试搜索。'
    } catch (cause) {
      if (request === repositoryRequest && (cause as { code?: string })?.code !== 'E_SEARCH_CANCELLED') {
        repositoryMoreFailed.value = more
        repositoryError.value = more ? '下一页读取失败，请重试。' : '订阅作品读取失败，请重试或搜索具体作品名。'
      }
    } finally {
      if (request === repositoryRequest && activeSubscriptionScope() === scope) {
        repositoryLoading.value = false
        repositoryMoreLoading.value = false
        if (repositoryComplete && repositoryHits.value.length && !repositoryError.value) {
          repositoryCache.delete(scope)
          repositoryCache.set(scope, {
            hits: [...repositoryHits.value],
            nextPages: { ...repositoryNextPages.value },
            directory: repositoryIsDirectory.value,
            truncated: repositoryTruncated.value,
            limit: repositoryDisplayLimit.value,
            expires: Date.now() + 5 * 60_000,
          })
          if (repositoryCache.size > 4) repositoryCache.delete(repositoryCache.keys().next().value!)
        }
      }
    }
  }

  function openRepositoryHit(hit: SourceHit) {
    options.openHit(hit)
  }

  function resetRepository() {
    repositoryRequest++
    repositoryHits.value = []
    repositoryNextPages.value = {}
    repositoryIsDirectory.value = false
    repositoryTruncated.value = false
    repositoryLoading.value = false
    repositoryMoreLoading.value = false
    repositoryMoreFailed.value = false
    repositoryError.value = ''
  }

  return {
    repositoryHits,
    repositoryLoading,
    repositoryMoreLoading,
    repositoryNextPages,
    repositoryIsDirectory,
    repositoryTruncated,
    repositoryDisplayLimit,
    repositoryQuery,
    repositoryOrder,
    repositorySortOpen,
    repositoryError,
    repositoryMoreFailed,
    repositoryEntries,
    displayedRepositoryEntries,
    repositoryHasNextPage,
    showMoreRepository,
    loadRepository,
    openRepositoryHit,
    resetRepository,
  }
}
