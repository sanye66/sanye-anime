<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { animeCatalog, animeCatalogMap, compareAnimeCatalogOrder } from '@/data/animeCatalog'
import { popularDisplayCatalog } from '@/data/displayCatalog'
import { useHomeFeed } from '@/composables/useHomeFeed'
import type { ShelfCard } from '@/composables/useHomeFeed'
import { bundledCover, handleCoverFallback, placeholderCover } from '@/data/coverFallback'
import { desktopMode } from '@/desktop'
import { favoriteApi, type ContinueWatchingItem } from '@/api/favorite'
import {
  continueWatchingLabel,
  continueWatchingPath,
  continueWatchingPercent,
  continueWatchingRemaining,
  continueWatchingTitle,
} from '@/video/continueWatching'

type HeroSlide = {
  slug: string
  title: string
  meta: string
  description: string
}

const heroSlides: HeroSlide[] = [
  {
    slug: '127',
    title: '你的名字',
    meta: '剧场版 · 青春与奇幻',
    description: '素未谋面的泷与三叶在梦中交换了身体。他们循着逐渐模糊的记忆，在黄昏里寻找彼此。',
  },
  {
    slug: '133',
    title: '无职转生',
    meta: '电视动画 · 异世界冒险',
    description: '在剑与魔法的世界重新长大，鲁迪乌斯从一次次相遇和远行里，学习如何过好第二次人生。',
  },
]

const localRecent = animeCatalog
  .filter((anime) => anime.recentRank)
  .sort((left, right) => compareAnimeCatalogOrder(left.slug, right.slug))

const localPopular = animeCatalog
  .filter((anime) => anime.popularRank)
  .sort((left, right) => compareAnimeCatalogOrder(left.slug, right.slug))
  .slice(0, 3)
  .map((anime) => ({ ...anime, tag: `本周热度 ${anime.popularity}%` }))
const displayHighlights = popularDisplayCatalog.slice(0, 8)

const feed = useHomeFeed()
const retryingFeed = ref(false)
const feedRetryButton = ref<HTMLButtonElement>()
const recentHeading = ref<HTMLHeadingElement>()

async function retryFeed() {
  if (retryingFeed.value) return
  retryingFeed.value = true
  await feed.retry()
  const restoreFocus = !feed.error.value && document.activeElement === feedRetryButton.value
  retryingFeed.value = false
  if (restoreFocus) {
    await nextTick()
    recentHeading.value?.focus({ preventScroll: true })
  }
}

/** 将最近导入并入最近更新，导入作品优先展示，并按 slug 去重。 */
const recentAnime = computed<ShelfCard[]>(() => {
  const updatedAnime = feed.recent.value.length
    ? feed.recent.value
    : localRecent.map((anime) => ({
        slug: anime.slug,
        title: anime.title,
        meta: anime.meta,
        cover: anime.cover,
        tone: anime.tone,
        episode: anime.episode,
      }))
  const importedIds = new Set(feed.imported.value.map((anime) => anime.slug))
  return [...feed.imported.value, ...updatedAnime]
    .filter((anime, index, list) => list.findIndex((item) => item.slug === anime.slug) === index)
    .sort((left, right) => {
      const importedOrder = Number(importedIds.has(right.slug)) - Number(importedIds.has(left.slug))
      return importedOrder || compareAnimeCatalogOrder(left.slug, right.slug)
    })
})

const popularAnime = computed<ShelfCard[]>(() =>
  feed.popular.value.length
    ? feed.popular.value
    : localPopular.map((anime) => ({
        slug: anime.slug,
        title: anime.title,
        meta: anime.meta,
        cover: anime.cover,
        tone: anime.tone,
        episode: anime.episode,
        tag: anime.tag,
    })),
)

const collectedAnime = ref<string[]>([])
const collectionError = ref('')
const pendingCollectionTargets = ref(new Map<string, boolean>())
const savedDuringCollectionLoad = new Set<string>()
const continueWatching = ref<ContinueWatchingItem[]>([])
onMounted(async () => {
  void loadContinueWatching()
  if (!desktopMode) return
  try {
    const saved = (await favoriteApi.list(1, 50)).items.map(item => String(item.anime.id))
    collectedAnime.value = [...saved.filter(id => !savedDuringCollectionLoad.has(id)),
      ...collectedAnime.value.filter(id => savedDuringCollectionLoad.has(id))]
  }
  catch { collectionError.value = '收藏状态加载失败' }
})

/** 首页只展示最近几条进度，失败时静默回到普通发现内容。 */
async function loadContinueWatching() {
  try {
    const items = await favoriteApi.continueWatching(6)
    continueWatching.value = items.filter(item =>
      Number.isFinite(item.animeId) && Number.isFinite(item.episodeId) && item.animeId > 0 && item.episodeId > 0)
  } catch {
    continueWatching.value = []
  }
}

/** 继续观看封面优先使用随包素材，缺失时回退到通用封面。 */
function continueCover(item: ContinueWatchingItem): string {
  return animeCatalogMap[String(item.animeId)]?.cover ?? placeholderCover
}
const currentHeroIndex = ref(0)
let heroPointer: { id: number; x: number; y: number } | undefined
let suppressHeroClick = false
const currentHero = computed(() => heroSlides[currentHeroIndex.value])
const currentHeroCover = computed(() => animeCatalogMap[currentHero.value.slug]?.cover ?? placeholderCover)
/** Windows 本地版按作品提交收藏，等待期间保留即时反馈。 */
async function toggleCollection(item: ShelfCard) {
  if (desktopMode) {
    if (pendingCollectionTargets.value.has(item.slug)) return
    const target = !isCollected(item)
    pendingCollectionTargets.value.set(item.slug, target)
    collectionError.value = ''
    try {
      if (target) await favoriteApi.add(item.slug)
      else await favoriteApi.remove(item.slug)
      savedDuringCollectionLoad.add(item.slug)
      collectedAnime.value = target
        ? [...collectedAnime.value.filter(id => id !== item.slug), item.slug]
        : collectedAnime.value.filter(id => id !== item.slug)
    } catch { collectionError.value = '收藏操作失败，请重试' }
    finally { pendingCollectionTargets.value.delete(item.slug) }
    return
  }
  collectedAnime.value = collectedAnime.value.includes(item.title)
    ? collectedAnime.value.filter(title => title !== item.title)
    : [...collectedAnime.value, item.title]
}

/** 判断首页卡片是否已被本地标记收藏。 */
function isCollected(item: ShelfCard) {
  if (!desktopMode) return collectedAnime.value.includes(item.title)
  return pendingCollectionTargets.value.get(item.slug) ?? collectedAnime.value.includes(item.slug)
}

/** 将轮播索引限制在合法范围并切换当前精选。 */
function goToHero(index: number) {
  currentHeroIndex.value = (index + heroSlides.length) % heroSlides.length
}

/** 切换到下一张首页精选。 */
function showNextHero() {
  goToHero(currentHeroIndex.value + 1)
}

/** 切换到上一张首页精选。 */
function showPreviousHero() {
  goToHero(currentHeroIndex.value - 1)
}

function handleHeroPointerDown(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  suppressHeroClick = false
  heroPointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
}

function cancelHeroDrag() {
  heroPointer = undefined
}

/** 只有明确的横向滑动才切换精选，竖向手势留给页面滚动。 */
function finishHeroDrag(event: PointerEvent) {
  if (heroPointer?.id !== event.pointerId) return
  const offsetX = event.clientX - heroPointer.x
  const offsetY = event.clientY - heroPointer.y
  cancelHeroDrag()
  if (Math.abs(offsetX) <= 52 || Math.abs(offsetX) <= Math.abs(offsetY)) return
  suppressHeroClick = true
  if (offsetX < 0) showNextHero()
  else showPreviousHero()
}

function handleHeroClick(event: MouseEvent) {
  if (suppressHeroClick && event.detail > 0) {
    event.preventDefault()
    event.stopPropagation()
  }
  suppressHeroClick = false
}
</script>

<template>
  <div class="page-stack home-page">
    <p v-if="collectionError" role="alert">{{ collectionError }}</p>
    <section class="home-hero feature-stage" aria-roledescription="轮播图" aria-label="首页精选内容">
      <div class="hero-copy-viewport">
        <div class="feature-track" :style="{ transform: `translateX(-${currentHeroIndex * 100}%)` }">
          <article v-for="(slide, index) in heroSlides" :key="slide.slug" class="hero-copy-slide" :aria-hidden="index !== currentHeroIndex" :inert="index !== currentHeroIndex">
            <span class="feature-label">首页精选</span>
            <h2>{{ slide.title }}</h2>
            <span class="feature-meta">{{ slide.meta }}</span>
            <p>{{ slide.description }}</p>
            <RouterLink class="primary-button feature-detail" :to="`/anime/${slide.slug}`">查看作品详情</RouterLink>
          </article>
        </div>
      </div>
      <div class="feature-art" @pointerdown="handleHeroPointerDown" @pointerup="finishHeroDrag" @pointercancel="cancelHeroDrag" @pointerleave="cancelHeroDrag" @click.capture="handleHeroClick">
        <RouterLink :to="`/anime/${currentHero.slug}`" :aria-label="`查看${currentHero.title}详情`" :draggable="false">
          <img :key="currentHero.slug" :src="currentHeroCover" alt="" :draggable="false" decoding="async" :fetchpriority="currentHeroIndex === 0 ? 'high' : 'auto'" @error="handleCoverFallback" />
        </RouterLink>
      </div>
      <div class="feature-controls" role="group" aria-label="切换首页精选内容" @keydown.left.prevent="showPreviousHero" @keydown.right.prevent="showNextHero">
        <div class="feature-selection">
          <button v-for="(slide, index) in heroSlides" :key="slide.slug" type="button" :aria-pressed="currentHeroIndex === index" @click="goToHero(index)">{{ slide.title }}</button>
        </div>
        <div class="feature-arrows">
          <button class="hero-carousel-arrow feature-arrow" type="button" aria-label="上一张精选内容" @click="showPreviousHero">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg>
          </button>
          <button class="hero-carousel-arrow feature-arrow" type="button" aria-label="下一张精选内容" @click="showNextHero">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>
          </button>
        </div>
      </div>
      <span class="feature-announcement" role="status">{{ currentHero.title }}</span>
    </section>

    <section v-if="continueWatching.length" class="home-section home-continue-section" aria-label="继续观看">
      <div class="section-heading">
        <div><span class="eyebrow">回到上次画面</span><h2>继续观看</h2></div>
        <RouterLink class="section-action-link" to="/mine">全部记录</RouterLink>
      </div>
      <div class="home-continue-grid">
        <RouterLink
          v-for="item in continueWatching"
          :key="`${item.animeId}:${item.episodeId}`"
          class="home-continue-card"
          :to="continueWatchingPath(item)"
          :aria-label="`继续观看 ${continueWatchingTitle(item)} ${continueWatchingLabel(item)}`"
        >
          <img :src="continueCover(item)" :data-bundled-cover="bundledCover(continueWatchingTitle(item))" :alt="`${continueWatchingTitle(item)} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
          <span class="home-continue-shade"></span>
          <span class="home-continue-copy">
            <small>{{ continueWatchingRemaining(item) }}</small>
            <strong>{{ continueWatchingTitle(item) }}</strong>
            <span>{{ continueWatchingLabel(item) }}</span>
          </span>
          <span class="home-continue-action">{{ item.completed ? '重新播放' : '继续播放' }}</span>
          <span class="home-continue-progress"><i :style="{ width: `${continueWatchingPercent(item)}%` }"></i></span>
        </RouterLink>
      </div>
    </section>

    <nav class="home-discovery" aria-label="首页快捷入口">
      <a href="#home-popular">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19h4v-6H3zm7 0h4V9h-4zm7 0h4V5h-4z" /></svg>
        <span>热门动漫</span>
      </a>
      <RouterLink to="/schedule">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4m8-4v4m-8 8h2m4 0h2" /></svg>
        <span>一周排期</span>
      </RouterLink>
      <RouterLink to="/anime-repository">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="7" height="16" rx="1.5" /><rect x="13.5" y="4" width="7" height="16" rx="1.5" /><path d="M4 8h6m4 0h6" /></svg>
        <span>番剧仓库</span>
      </RouterLink>
    </nav>

    <section class="home-section anime-shelf-section recent-section" :aria-busy="feed.loading.value && !retryingFeed">
      <div class="section-heading">
        <div><span class="eyebrow">刚刚抵达片库</span><h2 ref="recentHeading" tabindex="-1">最近更新</h2></div>
        <span class="section-hint">按更新时间排序</span>
      </div>
      <div v-if="feed.error.value || retryingFeed" class="feed-error feed-retry">
        <span role="status">{{ retryingFeed ? '正在重新连接，仍可浏览当前片库。' : '远端内容暂不可用，仍可浏览当前片库。' }}</span>
        <button ref="feedRetryButton" type="button" class="text-button" :aria-disabled="retryingFeed || undefined" @click="retryFeed">
          {{ retryingFeed ? '重试中…' : '重试' }}
        </button>
      </div>
      <div class="anime-shelf-grid"><article v-for="anime in recentAnime" :key="anime.title" class="anime-cover-card" :class="`cover-${anime.tone}`"><RouterLink class="anime-cover-link" :to="`/anime/${anime.slug}`" :aria-label="`查看 ${anime.title} 详情`"><img :src="anime.cover" :data-bundled-cover="bundledCover(anime.title)" :alt="`${anime.title} 动漫封面`" loading="lazy" decoding="async" @error="handleCoverFallback" /><span class="cover-shade"></span><span class="cover-episode">{{ anime.episode }}</span><span class="cover-play" aria-hidden="true">查看</span></RouterLink><div class="anime-cover-info"><div><strong>{{ anime.title }}</strong><span>{{ anime.meta }}</span></div><button class="cover-collect" type="button" :aria-label="isCollected(anime) ? `取消收藏 ${anime.title}` : `收藏 ${anime.title}`" :aria-pressed="isCollected(anime)" :aria-disabled="pendingCollectionTargets.has(anime.slug) || undefined" @click="toggleCollection(anime)">{{ isCollected(anime) ? '已收藏' : '收藏' }}</button></div></article></div></section>

    <section id="home-popular" class="home-section anime-shelf-section popular-section" tabindex="-1" aria-labelledby="home-popular-title" :aria-busy="feed.loading.value"><div class="section-heading"><h2 id="home-popular-title">热门动漫</h2><span class="section-hint">按本周热度排序</span></div><div class="anime-shelf-grid"><article v-for="anime in popularAnime" :key="anime.slug" class="anime-cover-card" :class="`cover-${anime.tone}`"><RouterLink class="anime-cover-link" :to="`/anime/${anime.slug}`" :aria-label="`查看 ${anime.title} 详情`"><img :src="anime.cover" :data-bundled-cover="bundledCover(anime.title)" :alt="`${anime.title} 动漫封面`" loading="lazy" decoding="async" @error="handleCoverFallback" /><span class="cover-shade"></span><span class="cover-popular">{{ anime.tag }}</span><span class="cover-play" aria-hidden="true">查看</span></RouterLink><div class="anime-cover-info"><div><strong>{{ anime.title }}</strong><span>{{ anime.meta }}</span></div><button class="cover-collect" type="button" :aria-label="isCollected(anime) ? `取消收藏 ${anime.title}` : `收藏 ${anime.title}`" :aria-pressed="isCollected(anime)" :aria-disabled="pendingCollectionTargets.has(anime.slug) || undefined" @click="toggleCollection(anime)">{{ isCollected(anime) ? '已收藏' : '收藏' }}</button></div></article></div></section>

    <section v-if="!desktopMode" class="ai-feature-strip"><div class="ai-feature-icon" aria-hidden="true">✦</div><div><h3>让 AI 帮你找相似作品</h3><p>试试「想看一部有夏天、流星和一点点遗憾的故事」。</p></div><RouterLink class="strip-action" to="/ai">开始对话</RouterLink></section>

    <section class="home-section anime-shelf-section display-catalog-section">
      <div class="section-heading">
        <div><span class="eyebrow">公开热门榜</span><h2>热门番剧目录</h2></div>
        <span class="section-hint">资料展示 · 不含播放资源</span>
      </div>
      <div class="anime-shelf-grid">
        <article v-for="anime in displayHighlights" :key="anime.slug" class="anime-cover-card" :class="`cover-${anime.tone}`">
          <RouterLink class="anime-cover-link" :to="`/anime/${anime.slug}`" :aria-label="`查看 ${anime.title} 目录资料`">
            <img :src="anime.cover" :alt="`${anime.title} 动漫封面`" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="handleCoverFallback" />
            <span class="cover-shade"></span>
            <span class="cover-episode">{{ anime.update }}</span>
            <span class="cover-play" aria-hidden="true">资料</span>
          </RouterLink>
          <div class="anime-cover-info"><div><strong>{{ anime.title }}</strong><span>{{ anime.meta }}</span></div></div>
        </article>
      </div>
    </section>

  </div>
</template>

<style scoped>
.home-page .feature-stage {
  display: grid;
  grid-template: "copy art" minmax(0, 1fr) "controls controls" auto / minmax(0, 5fr) minmax(0, 6fr);
  min-height: 0;
}

.feature-stage .hero-copy-viewport { grid-area: copy; }
.feature-track { display: flex; height: 100%; transition: transform .2s ease-out; }
.home-page .feature-stage .hero-copy-slide {
  flex: 0 0 100%;
  min-height: 288px;
  padding: clamp(24px, 3.6vw, 48px);
  color: var(--sanye-ink);
}

.feature-label {
  align-self: flex-start;
  padding-bottom: 5px;
  border-bottom: 2px solid currentColor;
  color: var(--sanye-muted);
  font-size: 12px;
  font-weight: 650;
}

.home-page .feature-stage .hero-copy-slide h2 {
  margin: 12px 0 5px;
  color: var(--sanye-ink);
  font-family: "Noto Serif SC", "Songti SC", "SimSun", serif;
  font-size: clamp(38px, 5vw, 62px);
  font-weight: 700;
  line-height: 1.08;
}

.feature-meta { color: var(--sanye-muted); font-size: 13px; font-weight: 600; }
.home-page .feature-stage .hero-copy-slide p {
  margin: 12px 0 18px;
  color: var(--sanye-ink);
  font-size: 14px;
  line-height: 1.65;
}
.feature-detail { align-self: flex-start; min-height: 44px; }

.feature-art {
  position: relative;
  grid-area: art;
  min-width: 0;
  overflow: hidden;
  background: #193b58;
  touch-action: pan-y;
  user-select: none;
}
.feature-art > a { position: absolute; inset: 0; display: block; }
.feature-art img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center 40%; }
.feature-art a:focus-visible {
  z-index: 1;
  outline: 3px solid #e5edb9;
  outline-offset: -5px;
}

.feature-controls {
  display: flex;
  grid-area: controls;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  padding: 4px clamp(12px, 2vw, 24px);
  border-top: 1px solid var(--sanye-line);
}
.feature-selection, .feature-arrows { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.feature-selection button, .feature-controls .feature-arrow {
  min-height: 44px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--sanye-muted);
  cursor: pointer;
}
.feature-selection button {
  padding: 0 clamp(8px, 1.2vw, 17px);
  border-bottom: 2px solid transparent;
  font-size: 13px;
  font-weight: 600;
}
.feature-selection button[aria-pressed="true"] {
  border-bottom-color: var(--sanye-ink);
  color: var(--sanye-ink);
}
.feature-controls .feature-arrow { width: 44px; }
.feature-selection button:hover, .feature-controls .feature-arrow:hover { color: var(--sanye-ink); }
.feature-controls button:focus-visible, .home-discovery a:focus-visible, #home-popular:focus-visible {
  outline: 2px solid var(--sanye-ink);
  outline-offset: -2px;
}
.feature-controls svg, .home-discovery svg {
  width: 18px;
  height: 18px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.65;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.feature-announcement { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

.home-discovery {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-block: 1px solid var(--sanye-line);
}
.home-discovery a {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 52px;
  padding: 8px;
  color: var(--sanye-ink);
  font-size: 14px;
  font-weight: 600;
  text-align: center;
}
.home-discovery a + a { border-inline-start: 1px solid var(--sanye-line); }
.home-discovery a:hover { background: var(--client-surface); text-decoration: underline; }
#home-popular { scroll-margin-top: 80px; }

@media (max-width: 760px) {
  .home-page .feature-stage {
    grid-template: "art" auto "copy" auto "controls" auto / minmax(0, 1fr);
  }
  .feature-art { aspect-ratio: 2.25; }
  .feature-art img { object-position: center 37%; }
  .home-page .feature-stage .hero-copy-slide { min-height: 0; padding: 17px 18px 18px; }
  .home-page .feature-stage .hero-copy-slide h2 { margin-top: 8px; font-size: clamp(32px, 8vw, 44px); }
  .home-page .feature-stage .hero-copy-slide p { margin: 8px 0 12px; }
  .home-discovery a { gap: 5px; padding-inline: 4px; font-size: 13px; }
  .home-discovery svg { width: 16px; height: 16px; }
}

@media (max-width: 360px) {
  .feature-art { aspect-ratio: 2.8; }
  .home-page .feature-stage .hero-copy-slide { padding-block: 12px; }
  .home-page .feature-stage .hero-copy-slide p { margin: 6px 0 10px; }
  .feature-controls { padding-block: 2px; }
}

@media (max-width: 360px) and (max-height: 700px) {
  .home-page .feature-stage {
    grid-template-areas: "art" "controls" "copy";
  }
}

@media (prefers-reduced-motion: reduce) {
  .feature-track { transition: none; }
}
</style>
