import { onBeforeUnmount, ref } from 'vue'
import { animeApi } from '@/api/anime'
import { isAbortError, resolveAssetUrl } from '@/api/http'
import type { AnimeCard } from '@/api/types'
import { animeCatalogMap, compareAnimeCatalogOrder } from '@/data/animeCatalog'
import { placeholderCover } from '@/data/coverFallback'

export interface ShelfCard {
  slug: string
  title: string
  meta: string
  cover: string
  tone: string
  episode: string
  tag?: string
}

const tones = ['coral', 'blue', 'gold', 'pink', 'violet', 'teal']
const HOME_FEED_CACHE_MS = 30_000

interface HomeFeedSnapshot {
  recent: ShelfCard[]
  popular: ShelfCard[]
  imported: ShelfCard[]
  expiresAt: number
}

let homeFeedCache: HomeFeedSnapshot | null = null

/** 按正式片库顺序排列首页卡片，并重新分配展示色调。 */
function sortShelfCards(cards: ShelfCard[]): ShelfCard[] {
  return [...cards]
    .sort((left, right) => compareAnimeCatalogOrder(left.slug, right.slug))
    .map((card, index) => ({ ...card, tone: tones[index % tones.length] }))
}

/** 将服务端目录卡片转换为首页货架卡片。 */
function toShelfCard(card: AnimeCard, index: number): ShelfCard {
  // 将后端卡片转换为首页货架需要的展示字段，并为卡片分配循环色调。
  const local = animeCatalogMap[String(card.id)]
  return {
    slug: String(card.id),
    title: local?.title ?? card.title,
    meta: card.updateText ?? card.type,
    // 缺封面时用通用占位图，不能借用其他作品的封面冒充。
    cover: resolveAssetUrl(local?.cover) ?? resolveAssetUrl(card.coverUrl && !card.coverUrl.includes('anime-placeholder') ? card.coverUrl : undefined) ?? placeholderCover,
    tone: tones[index % tones.length],
    episode: card.status,
    tag: card.score !== undefined ? `★ ${card.score}` : undefined,
  }
}

/** 提供首页近期/热门数据、加载状态和可重试动作。 */
export function useHomeFeed() {
  const loading = ref(!homeFeedCache)
  const error = ref(false)
  const recent = ref<ShelfCard[]>(homeFeedCache?.recent ?? [])
  const popular = ref<ShelfCard[]>(homeFeedCache?.popular ?? [])
  const imported = ref<ShelfCard[]>(homeFeedCache?.imported ?? [])
  let requestController: AbortController | null = null

  /** 用同一份不可变快照同时更新页面和短时导航缓存。 */
  function publish(snapshot: Omit<HomeFeedSnapshot, 'expiresAt'>) {
    recent.value = snapshot.recent
    popular.value = snapshot.popular
    imported.value = snapshot.imported
    homeFeedCache = { ...snapshot, expiresAt: Date.now() + HOME_FEED_CACHE_MS }
  }

  /** 请求首页聚合并在失败时保留可重试错误态。 */
  async function load() {
    // 返回首页时先复用短时快照，避免路由切换让本地片库重新进入骨架屏。
    if (homeFeedCache) {
      recent.value = homeFeedCache.recent
      popular.value = homeFeedCache.popular
      imported.value = homeFeedCache.imported
      if (homeFeedCache.expiresAt > Date.now()) {
        loading.value = false
        error.value = false
        return
      }
    }
    requestController?.abort()
    const controller = new AbortController()
    requestController = controller
    loading.value = !homeFeedCache
    error.value = false
    try {
      const data = await animeApi.home('FEATURED', { signal: controller.signal })
      // 兼容服务端 section key 的大小写差异，缺失区块按空列表处理。
      const pick = (key: string) =>
        data.sections.find((section) => section.key.toLowerCase().includes(key))?.anime ?? []
      // 导入作品没有评分或排期时由独立区块承接，避免被首页原有筛选规则隐藏。
      publish({
        recent: sortShelfCards(pick('recent').map(toShelfCard)),
        popular: sortShelfCards(pick('popular').map(toShelfCard)).slice(0, 3),
        imported: pick('imported').map(toShelfCard),
      })
    } catch (cause) {
      if (isAbortError(cause)) return
      error.value = true
      // 保留上一次成功快照；首次失败时由页面立即使用随包目录，不把可用内容清空。
    } finally {
      if (requestController === controller) {
        requestController = null
        loading.value = false
      }
    }
  }

  onBeforeUnmount(() => requestController?.abort())

  void load()

  return { loading, error, recent, popular, imported, retry: load }
}
