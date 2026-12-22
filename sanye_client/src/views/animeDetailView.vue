<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import '@/styles/anime-player.css'
import type Artplayer from 'artplayer'
import type Hls from 'hls.js'
import type { MediaInfo, MediaPlayerClass } from 'dashjs'
import SanyeLoadingMark from '@/components/sanyeLoadingMark.vue'
import DesktopCastPanel from '@/components/desktopCastPanel.vue'
import { useAutoNextPlayback } from '@/composables/useAutoNextPlayback'
import { useContinueWatching } from '@/composables/useContinueWatching'
import { animeApi, type AnimeUrlPreviewResult } from '@/api/anime'
import { requestExternalPreview } from '@/api/externalPreview'
import { readExternalWatchHistory, saveExternalWatchHistory, externalWatchKey } from '@/video/externalWatchHistory'
import { favoriteApi } from '@/api/favorite'
import { ApiError, isAbortError, resolveAssetUrl } from '@/api/http'
import { ErrorCode, type AnimeDetail, type AnimeEpisode, type AnimePlaybackOption } from '@/api/types'
import { animeCatalogMap } from '@/data/animeCatalog'
import { catalogSnapshot, catalogSnapshotAsOf } from '@/data/bundledCatalog'
import { bundledCover, handleCoverFallback, placeholderCover } from '@/data/coverFallback'
import { titleKey } from '@/data/titleKey'
import { activeSubscription, activeSubscriptionSourceIndex, resolveSubscription, subscriptionCacheKey, subscriptionState, validateSavedSubscriptionContext, type SavedSubscriptionContext } from '@/subscriptions'
import { clearDesktopMediaHeaders, desktopMode, setDesktopMediaHeaders } from '@/desktop'
import { ANIME4K_PROFILE_LABELS, startAnime4KEnhancement, type Anime4KProfile, type Anime4KSession } from '@/video/anime4k'
import { startRealtimeInterpolation, releaseInterpolationAudio, type InterpolationStats } from '@/video/realtimeInterpolation'
import { installSeekControl, installHlsSeekControl } from '@/video/seekControl'
import { installPlaybackControl, installRealtimeProgress, useSmoothProgress } from '@/video/playbackControl'
import { createFragmentCache } from '@/video/hlsFragmentCache'
import { HlsRecoveryBudget, hlsPlaybackConfig, playbackMemoryProfile } from '@/video/hlsPlaybackPolicy'
import { abrUpFactorExperiment } from '@/video/playbackExperimentPolicy'
import { safeStorageSnapshot } from '@/video/localCachePolicy'
import { PlayerDiagnostics } from '@/video/playbackDiagnostics'
import { probeMediaCapabilities, type MediaCapabilityInput } from '@/video/mediaCapabilityPolicy'
import { planMediaRequestHeaders } from '@/video/mediaRequestHeaders'
import { choosePlaybackTrack, playbackTrackOptions, readPlaybackTrackPreference, savePlaybackTrackPreference } from '@/video/playbackTracks'
import { createStartupQualitySession } from '@/video/startupQuality'
import { installSubtitleOverlay, type SubtitleOverlaySession } from '@/video/subtitleOverlay'
import { installDanmaku, type DanmakuSession } from '@/video/danmaku'
import { clearDanmakuAddress, readDanmakuAddress, writeDanmakuAddress } from '@/video/danmakuAddressCache'
import { parseSubtitles } from '@/video/subtitles'
import { AdaptationNotice } from '@/video/adaptationNotice'
import { QualityObservability, type ClarityObservation, type QualityWindow } from '@/video/qualityObservability'
import { FRAME_RATE_OPTIONS, type FrameRateTarget } from '@/video/frameCadence'
import { parsePlaybackLine } from '@/video/playbackLines'
import {
  readPlaybackPreferences,
  savePlaybackPreferences,
  playbackLanguage,
  rankPlaybackOptions,
  recordPlaybackRoute,
  clearStartupQuality,
  qualityLadderSignature,
  matchStartupQualityIndex,
  readStartupQuality,
  saveStartupQuality,
} from '@/video/playbackPreferences'
import {
  cancelHlsManifestPrefetch,
  clearWarmMediaSources,
  normalizePlaybackEpisodes,
  prefetchNeighborEpisodes,
  readCachedEpisodes,
  readEpisodeProgress,
  readSelectedEpisodeId,
  warmMediaSource,
  writeCachedEpisodes,
  writeSelectedEpisodeId,
} from '@/video/playerCache'

const route = useRoute()

const PLAYER_STARTUP_TIMEOUT_MS = 15_000
const HLS_STARTUP_TRANSFER_GRACE_MS = 5_000
const PLAYER_STARTUP_NOTICE_MS = 3_000
/** 外站预览已有随包线路可接管时的起播等待上限，减少无效等待。 */
const EXTERNAL_PREVIEW_STARTUP_TIMEOUT_MS = 8_000
const PLAYER_STALL_RECOVERY_MS = 10_000
const PLAYER_BUFFERING_NOTICE_MS = 450
const PLAYER_SEEK_RETRY_MS = 8_000
const PROGRESS_WRITE_INTERVAL_MS = 5_000
/** 全屏、退出全屏和玩家尺寸变化后的合成器稳定等待与判定静默窗口。 */
const PRESENTATION_SETTLE_MS = 180
const PRESENTATION_JUDGEMENT_GRACE_MS = 1_500
/** 记忆档位首片超过该时间仍未出画即作废记忆并回到低档起播。 */
const startupQualitySession = createStartupQualitySession(4_000)
const playbackDiagnostics = new PlayerDiagnostics()
const mediaCapabilityInputs: MediaCapabilityInput[] = [
  { mimeType: 'video/mp4', codecs: 'avc1.640028', width: 1920, height: 1080, frameRate: 60, bitrate: 8_000_000 },
  { mimeType: 'video/mp4', codecs: 'hvc1.1.6.L120.90', width: 3840, height: 2160, frameRate: 60, bitrate: 35_000_000 },
  { mimeType: 'video/mp4', codecs: 'av01.0.08M.08', width: 3840, height: 2160, frameRate: 60, bitrate: 35_000_000 },
  { mimeType: 'application/vnd.apple.mpegurl', contentType: 'media-source', width: 1920, height: 1080, frameRate: 60, bitrate: 8_000_000 },
]

const slug = computed(() => String(route.params.slug ?? ''))
const previewSourceUrl = computed(() => typeof route.query.sourceUrl === 'string' ? route.query.sourceUrl.trim() : '')
const acceptedPreviewSourceUrl = ref('')
const isExternalPreview = computed(() => route.name === 'externalWatch' && Boolean(previewSourceUrl.value))
const isSubscriptionPreview = computed(() => isExternalPreview.value && typeof route.query.subscription === 'string')
function aggregateSubscriptionContext(): SavedSubscriptionContext | undefined {
  if (route.query.aggregate !== 'saved') return undefined
  const context = { subscriptionUrl: String(route.query.subscription ?? ''), sourceIndex: Number(route.query.sourceIndex), generation: String(route.query.generation ?? '') }
  validateSavedSubscriptionContext(context)
  return context
}
function currentExternalWatchKey() {
  return externalWatchKey(previewSourceUrl.value,
    isSubscriptionPreview.value ? String(route.query.subscription) : undefined,
    isSubscriptionPreview.value ? currentSubscriptionSourceIndex() : undefined)
}
function currentSubscriptionSourceIndex() {
  const context = aggregateSubscriptionContext()
  if (context) return context.sourceIndex
  if (activeSubscription()?.url !== route.query.subscription) throw new Error('订阅已改变，请返回搜索')
  // 旧分享链接没有来源编号时，只能使用当前明确选中的规则；不能回退到数组首项。
  const index = route.query.sourceIndex === undefined ? activeSubscriptionSourceIndex()
    : typeof route.query.sourceIndex === 'string' ? Number(route.query.sourceIndex) : NaN
  if (!Number.isInteger(index) || index < 0 || index !== activeSubscriptionSourceIndex()) throw new Error('订阅来源已改变')
  return index
}
const subscriptionResolving = ref(false)
const subscriptionResolveError = ref('')
let subscriptionResolveVersion = 0
async function resolveSelectedSubscriptionEpisode() {
  const episode = selectedEpisode.value
  if (!isSubscriptionPreview.value || !episode || episode.playbackUrl) return
  const version = ++subscriptionResolveVersion
  subscriptionResolving.value = true
  subscriptionResolveError.value = ''
  try {
    const result = await resolveSubscription(episode.sourcePageUrl, currentSubscriptionSourceIndex(), undefined, aggregateSubscriptionContext())
    if (version !== subscriptionResolveVersion || selectedEpisode.value?.id !== episode.id) return
    if (!result.url || !/^https:\/\//i.test(result.url)) throw new Error('没有播放地址')
    episode.mimeType = result.mimeType
    episode.playbackUrl = result.url
    selectedPlaybackUrl.value = result.url
  } catch {
    if (version === subscriptionResolveVersion) subscriptionResolveError.value = '这条线路暂不能播放，请换一条或打开来源页。'
  } finally {
    if (version === subscriptionResolveVersion) subscriptionResolving.value = false
  }
}
const detail = ref<AnimeDetail | null>(null)
const loading = ref(false)
const failed = ref(false)
const previewError = ref('')
const externalHistoryUnavailable = ref(false)
const collected = ref(false)
const favoriteStateVersion = ref(0)
const favoritePending = ref(false)
const favoriteError = ref(false)
const episodes = ref<AnimeEpisode[]>([])
const episodesLoading = ref(false)
const episodesFailed = ref(false)
const selectedEpisodeId = ref<number | null>(null)
const selectedPlaybackUrl = ref('')
const playerLoading = ref(false)
const playerError = ref(false)
const {
  progressSyncState, progressReloading, progressReloadError,
  openProgressEpisode, releaseProgressEpisode, reloadConflictingProgress,
} = useContinueWatching({
  currentVideo: () => artPlayer?.video,
  currentEpisode: () => selectedEpisode.value,
})
const {
  playbackEnded,
  autoNextEnabled,
  autoNextRemaining,
  cancelAutoNext,
  scheduleAutoNext,
  setAutoNext,
  disposeAutoNext,
} = useAutoNextPlayback({
  hasNextEpisode: () => !!nextEpisode.value,
  playNextEpisode: () => playNextEpisode(),
})
const playerWait = ref<'seek' | 'buffering' | null>(null)
const seekRetryAvailable = ref(false)
const episodesUsingCache = ref(false)
const episodesRequestVersion = ref(0)
const preferences = readPlaybackPreferences()
const anime4KEnabled = ref(preferences.quality !== 'off')
const interpolationEnabled = ref(preferences.frameRate !== 'off')
const interpolationTarget = ref<FrameRateTarget>(preferences.frameRate === 'off' ? 'auto' : preferences.frameRate)
const anime4KProfile = ref<Anime4KProfile>(preferences.quality === 'off' ? 'fast' : preferences.quality)
const playbackPhase = ref('正在加载视频')
const slowPlayerStartup = ref(false)
const attemptedRoutes = new Set<string>()
const searchReturn = computed(() => ({ path: '/search', query: { keyword: typeof route.query.keyword === 'string' ? route.query.keyword : detail.value?.title || '' } }))
const playbackKey = computed(() => `${detail.value?.title || slug.value}:${detail.value?.year || ''}:${selectedEpisode.value?.episodeNo || 1}`)
const anime4KState = ref<'idle' | 'starting' | 'active' | 'unsupported' | 'failed'>('idle')
const playerContainer = ref<HTMLDivElement | null>(null)
const playerFrame = ref<HTMLDivElement | null>(null)
let artPlayer: Artplayer | null = null
let seekPlaybackIntent: (() => boolean) | undefined
let artHls: Hls | null = null
let artDash: MediaPlayerClass | null = null
let playerRequestVersion = 0
let anime4KSession: Anime4KSession | null = null
let anime4KSessionMode: 'interpolation' | 'enhancement' | null = null
let desktopMediaHeaderOrigin = ''
let subtitleOverlay: SubtitleOverlaySession | null = null
let danmakuOverlay: DanmakuSession | null = null
let danmakuLoadVersion = 0
const danmakuAddress = ref('')
const danmakuStatus = ref('')
const danmakuBusy = ref(false)
async function loadDanmaku(value = danmakuAddress.value) {
  const overlay = danmakuOverlay
  if (!overlay || danmakuBusy.value) return
  const loadVersion = ++danmakuLoadVersion
  danmakuBusy.value = true
  danmakuStatus.value = '正在读取第三方只读弹幕…'
  try {
    const count = await overlay.load(value.trim())
    if (loadVersion !== danmakuLoadVersion || overlay !== danmakuOverlay) return
    danmakuAddress.value = value.trim()
    danmakuStatus.value = `已载入 ${count} 条弹幕。`
    writeDanmakuAddress(playbackKey.value, danmakuAddress.value)
  } catch (failure) {
    if (loadVersion !== danmakuLoadVersion || overlay !== danmakuOverlay) return
    danmakuStatus.value = failure instanceof Error ? failure.message : '弹幕读取失败'
  } finally {
    if (loadVersion === danmakuLoadVersion) danmakuBusy.value = false
  }
}
function clearDanmaku() {
  danmakuLoadVersion += 1
  danmakuBusy.value = false
  danmakuOverlay?.clear()
  danmakuStatus.value = '弹幕已关闭。'
  clearDanmakuAddress(playbackKey.value)
}
let localSubtitleTrack: TextTrack | null = null
let localSubtitleName = ''
let interpolationStats: InterpolationStats | null = null
/** VQ-30 画质窗口汇总：把清晰度档位与渲染 Worker 的成本证据按秒合并。 */
let qualityObservability: QualityObservability | null = null
let anime4KRequestVersion = 0
let mediaLoadTimer = 0
let mediaLoadNoticeTimer = 0
let stallRecoveryTimer = 0
let stalledReconnects = 0
let lastAdvancingTime = 0
let mediaRevealTimer = 0
let mediaRevealFrameCallback = 0
let mediaRevealVideo: HTMLVideoElement | null = null
let mediaRevealVersion = 0
let bufferingNoticeTimer = 0
let seekRetryTimer = 0
let presentationJudgementTimer = 0
let presentationJudgementRearm = false
let flushPlayerProgress: (() => void) | null = null
let removePlayerProgressListeners: (() => void) | null = null
interface PlaybackSnapshot { currentTime: number; shouldPlay: boolean; volume: number; muted: boolean; rate: number }
let pendingPlaybackResume: PlaybackSnapshot | null = null
let lastPlaybackState: PlaybackSnapshot | null = null
let pendingPlaybackNotice = ''
/**
 * 随包线路备用池：外站预览的线路全部不通时静默接管播放，不进入可见线路面板、不提示失败。
 */
const bundledLinePool = ref<AnimeEpisode[]>([])
/** 当前正在接管播放的随包线路；为空表示仍在播外站候选里的线路。 */
const bundledActiveLine = ref<AnimePlaybackOption | null>(null)
let detailRequestController: AbortController | null = null
let episodesRequestController: AbortController | null = null

/** 从 HLS 清单中提取可展示的清晰度，并为重复高度保留最高码率。 */
function getHlsQualityLevels(hls: Hls) {
  const levelsByHeight = new Map<number, { index: number; height: number; bitrate: number }>()
  hls.levels.forEach((level, index) => {
    const height = Number(level.height)
    if (!Number.isFinite(height) || height <= 0) return
    const bitrate = Number(level.bitrate) || 0
    const current = levelsByHeight.get(height)
    if (!current || bitrate > current.bitrate) {
      levelsByHeight.set(height, { index, height, bitrate })
    }
  })
  return [...levelsByHeight.values()].sort((left, right) => right.height - left.height)
}

/** 当前清晰度档位采样：生效档位、阶梯最高档、升档带宽需求与限制条件（VQ-30）。 */
function readClarityObservation(hls: Hls): ClarityObservation {
  const levels = getHlsQualityLevels(hls)
  const index = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel
  const level = index >= 0 ? hls.levels[index] : undefined
  const height = Number(level?.height) || 0
  const highest = levels[0]
  // 比当前档更高的最近一档：升档需要的带宽按播放器的升档系数换算，说明才能与自适应判定一致。
  const next = levels.filter(candidate => candidate.height > height).at(-1)
  const upFactor = Number(hls.config.abrBandWidthUpFactor) || 1
  const capped = hls.autoLevelCapping
  const bandwidthBps = Number(hls.bandwidthEstimate)
  return {
    levelIndex: level ? index : null,
    height,
    bitrate: Number(level?.bitrate) || 0,
    highestHeight: Number(highest?.height) || 0,
    highestBitrate: Number(highest?.bitrate) || 0,
    nextHeight: next?.height ?? 0,
    nextRequiredBps: next ? next.bitrate / upFactor : 0,
    mode: hls.manualLevel >= 0 ? 'manual' : 'auto',
    capHeight: capped >= 0 ? Number(hls.levels[capped]?.height) || -1 : -1,
    bandwidthBps: Number.isFinite(bandwidthBps) && bandwidthBps > 0 ? bandwidthBps : 0,
    startupFallback: startupQualitySession.fallbackReason(),
  }
}

/**
 * 采样画质窗口（VQ-30）：档位变化时提示「当前非最高档及原因」，
 * 窗口记录同时保留清晰度档位与渲染 Worker 的成本证据，供菜单里的可查询说明使用。
 */
function sampleQualityWindow(player: Artplayer, hls: Hls, requestVersion: number) {
  const observability = qualityObservability
  if (!observability || requestVersion !== playerRequestVersion || artHls !== hls) return
  const observation = readClarityObservation(hls)
  startupQualitySession.reconcile(observation.levelIndex)
  const notice = observability.observeClarity(observation, performance.now())
  if (notice) player.notice.show = notice
}

/** 将 HLS level 接入 ArtPlayer 原生 quality 控件，切换时不重建播放器。 */
function mountHlsQuality(player: Artplayer, hls: Hls, requestVersion: number, source: string) {
  const levels = getHlsQualityLevels(hls)
  if (levels.length < 2) return
  const remembered = readStartupQuality(source)
  const rememberedIndex = remembered ? matchStartupQualityIndex(hls.levels, remembered) : -1
  let pendingValue: number | 'auto' | null = null
  const initialValue: string | number = remembered?.mode === 'manual' && rememberedIndex >= 0 ? rememberedIndex : 'auto'

  /** 只更新显示态，不重建菜单，避免切档过程中菜单关闭或选中项闪回。 */
  function syncQualityControl(showPending = false) {
    const root = player.template.$player.querySelector<HTMLElement>('.art-control-quality')
    if (!root) return
    const current = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel
    const pendingHeight = typeof pendingValue === 'number' ? Number(hls.levels[pendingValue]?.height) || 0 : 0
    const height = Number(hls.levels[current]?.height) || 0
    const label = showPending && pendingValue !== null
      ? pendingValue === 'auto' ? '自动切换中' : `切换 ${pendingHeight || height}P`
      : hls.manualLevel >= 0 ? `${height}P` : '自动'
    const value = root.querySelector<HTMLElement>('.art-selector-value')
    if (value) value.textContent = label
    const selected = hls.manualLevel >= 0 ? hls.manualLevel : 'auto'
    root.querySelectorAll<HTMLElement>('.art-selector-item').forEach(node => {
      node.classList.toggle('art-current', node.dataset.value === String(selected))
    })
  }

  // 用户手动选档后，等 HLS 真正切换完成再更新说明与统计；不提前把请求档位冒充生效档位。
  // Hls 仅以 type import 引入，运行期事件名等于 Events.LEVEL_SWITCHED。
  // @ts-expect-error hls.js 的类型事件表只保留枚举成员，字符串值在 type-only 导入下无法按枚举收窄。
  hls.on('hlsLevelSwitched', (_event: unknown, data: { level: number }) => {
    if (requestVersion !== playerRequestVersion || artHls !== hls) return
    if (pendingValue !== null && (pendingValue === 'auto' || pendingValue === data.level)) {
      const html = pendingValue === 'auto' ? '自动' : `${Number(hls.levels[data.level]?.height) || 0}P`
      pendingValue = null
      player.notice.show = `画质已切换：${html}`
    }
    syncQualityControl(false)
  })

  // ArtPlayer 的原生 selector 会负责菜单、选中态和控制栏布局，这里只接入 HLS 切换动作。
  player.controls.update({
    name: 'quality',
    position: 'right',
    index: 10,
    style: { marginRight: '10px' },
    html: initialValue === 'auto' ? '自动' : `${Number(hls.levels[Number(initialValue)]?.height) || 0}P`,
    selector: [
      { html: '自动', value: 'auto', default: initialValue === 'auto' },
      ...levels.map((level) => ({ html: `${level.height}P`, value: level.index, default: initialValue === level.index })),
      // VQ-30 可查询说明：不改变档位，只解释当前为什么不是最高清晰度。
      { html: '当前清晰度说明', value: 'explain' },
    ],
    onSelect(item) {
      if (String(item.value) === 'explain') {
        const current = hls.manualLevel >= 0 ? String(hls.manualLevel) : 'auto'
        // 说明项不是档位：恢复档位的选中态，控件标签也回到实际档位。
        player.template.$player.querySelectorAll<HTMLElement>('.art-control-quality .art-selector-item')
          .forEach(node => node.classList.toggle('art-current', node.dataset.value === current))
        player.notice.show = qualityObservability?.explain() || '画质信息暂时不可用'
        return current === 'auto' ? '自动' : `${Number(hls.levels[Number(current)]?.height) || 0}P`
      }
      if (requestVersion === playerRequestVersion && artHls === hls) {
        const target = item.value === 'auto' ? -1 : Number(item.value)
        const current = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel
        pendingValue = target < 0 ? 'auto' : target
        hls.nextLevel = target
        // 手动档位视为强偏好；选择自动则交回带宽判定，只清掉手动记忆。
        if (target < 0) clearStartupQuality(source, 'manual')
        else {
          const level = levels.find(candidate => candidate.index === target)
          if (level) {
            saveStartupQuality(source, {
              ladder: qualityLadderSignature(hls.levels),
              mode: 'manual',
              index: target,
              height: level.height,
              bitrate: level.bitrate,
            })
          }
        }
        if ((target < 0 && hls.manualLevel < 0) || (target >= 0 && target === current)) {
          pendingValue = null
          syncQualityControl(false)
        } else {
          syncQualityControl(true)
        }
        player.notice.show = target < 0 ? '已启用自动清晰度，等待实际切档' : `正在切换到 ${item.html}`
      }
      return item.value === 'auto' ? '自动' : item.html
    },
  })
  syncQualityControl(false)
}

/** 本地字幕只属于当前播放会话；换集、换线和退出播放器都要清理。 */
function clearLocalSubtitle(player?: Artplayer, notify = true) {
  if (localSubtitleTrack) {
    localSubtitleTrack.mode = 'hidden'
    while (localSubtitleTrack.cues?.length) localSubtitleTrack.removeCue(localSubtitleTrack.cues[0]!)
    localSubtitleTrack.mode = 'disabled'
  }
  localSubtitleTrack = null
  localSubtitleName = ''
  subtitleOverlay?.refresh()
  if (player) updateLocalSubtitleControl(player)
  if (notify && player) player.notice.show = '本地字幕已关闭'
}

function updateLocalSubtitleControl(player: Artplayer) {
  player.controls.update({
    name: 'localSubtitle',
    position: 'right',
    index: 13,
    html: localSubtitleName ? '本地字幕' : '字幕',
    selector: [
      { html: localSubtitleName ? '更换本地字幕' : '导入本地字幕', value: 'import' },
      ...(localSubtitleName ? [{ html: `关闭 · ${localSubtitleName}`, value: 'off' }] : []),
    ],
    onSelect(item) {
      if (item.value === 'off') {
        clearLocalSubtitle(player)
        return '字幕'
      }
      if (item.value === 'import') chooseLocalSubtitle(player, playerRequestVersion)
      return localSubtitleName ? '本地字幕' : '字幕'
    },
  })
}

function chooseLocalSubtitle(player: Artplayer, requestVersion: number) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.srt,.vtt,.ass,.ssa,text/vtt'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file || requestVersion !== playerRequestVersion || player !== artPlayer) return
    try {
      if (!/\.(srt|vtt|ass|ssa)$/i.test(file.name) || file.size > 2 * 1024 * 1024) {
        throw new Error('请选择不超过 2 MiB 的 SRT、WebVTT、ASS 或 SSA 字幕')
      }
      const cues = parseSubtitles(await file.text())
      if (requestVersion !== playerRequestVersion || player !== artPlayer) return
      if (artHls) {
        artHls.subtitleTrack = -1
        applyHlsTracks(
          player,
          artHls,
          requestVersion,
          titleKey(detail.value?.title || display.value?.title || slug.value) || slug.value,
          false,
        )
      }
      if (artDash) {
        artDash.enableText(false)
        artDash.setTextTrack(-1)
        applyDashTracks(
          player,
          artDash,
          requestVersion,
          titleKey(detail.value?.title || display.value?.title || slug.value) || slug.value,
          false,
        )
      }
      clearLocalSubtitle(player, false)
      const track = Array.from(player.video.textTracks).find(item => item.label === '本地字幕')
        ?? player.video.addTextTrack('subtitles', '本地字幕', 'zh')
      track.mode = 'hidden'
      for (const cue of cues) track.addCue(new VTTCue(cue.start, cue.end, cue.text))
      track.mode = 'showing'
      localSubtitleTrack = track
      localSubtitleName = file.name
      subtitleOverlay?.refresh()
      updateLocalSubtitleControl(player)
      player.notice.show = `已导入本地字幕：${file.name}`
    } catch (error) {
      if (requestVersion === playerRequestVersion && player === artPlayer) {
        player.notice.show = error instanceof Error ? error.message : '字幕读取失败，请重试'
      }
    }
  }, { once: true })
  input.click()
}

/**
 * 接入 HLS 内嵌音轨和字幕轨，并按作品记住用户上一次的明确选择。
 *
 * 动态清单可能在首次解析后补齐轨道。后续刷新必须保留当前选择，不能再次读取
 * 旧偏好覆盖用户刚刚手动切换的轨道。
 */
function applyHlsTracks(
  player: Artplayer,
  hls: Hls,
  requestVersion: number,
  scope: string,
  restorePreferences = true,
) {
  const audio = playbackTrackOptions(hls.audioTracks)
  const subtitles = playbackTrackOptions(hls.subtitleTracks)
  const preference = restorePreferences ? readPlaybackTrackPreference(scope) : {}
  const preferredAudio = restorePreferences
    ? choosePlaybackTrack(audio, preference.audio)
    : audio.some(option => option.index === hls.audioTrack) ? hls.audioTrack : null
  const preferredSubtitle = restorePreferences
    ? choosePlaybackTrack(subtitles, preference.subtitle, 'zh')
    : subtitles.some(option => option.index === hls.subtitleTrack) ? hls.subtitleTrack : -1
  if (preferredAudio !== null && preferredAudio >= 0 && preferredAudio !== hls.audioTrack) hls.audioTrack = preferredAudio
  if (preferredSubtitle !== null && preferredSubtitle !== hls.subtitleTrack) hls.subtitleTrack = preferredSubtitle
  hls.subtitleDisplay = true

  if (audio.length > 1) {
    player.controls.update({
      name: 'audioTrack',
      position: 'right',
      index: 11,
      html: audio.find(option => option.index === hls.audioTrack)?.label || '音轨',
      selector: audio.map(option => ({
        html: option.label,
        value: option.index,
        default: option.index === hls.audioTrack,
      })),
      onSelect(item) {
        if (requestVersion !== playerRequestVersion || artHls !== hls) return
        const index = Number(item.value)
        const selected = audio.find(option => option.index === index)
        if (!selected) return
        hls.audioTrack = index
        savePlaybackTrackPreference(scope, { audio: selected.key })
        player.notice.show = `音轨已切换：${selected.label}`
        return selected.label
      },
    })
  } else removeHlsTrackControl(player, 'audioTrack')

  if (subtitles.length) {
    const current = hls.subtitleTrack >= 0
      ? subtitles.find(option => option.index === hls.subtitleTrack)?.label || '字幕'
      : '字幕'
    player.controls.update({
      name: 'subtitleTrack',
      position: 'right',
      index: 12,
      html: current,
      selector: [
        { html: '关闭字幕', value: -1, default: hls.subtitleTrack < 0 },
        ...subtitles.map(option => ({
          html: option.label,
          value: option.index,
          default: option.index === hls.subtitleTrack,
        })),
      ],
      onSelect(item) {
        if (requestVersion !== playerRequestVersion || artHls !== hls) return
        const index = Number(item.value)
        if (index < 0) {
          clearLocalSubtitle(player, false)
          hls.subtitleTrack = -1
          savePlaybackTrackPreference(scope, { subtitle: null })
          player.notice.show = '字幕已关闭'
          return '字幕'
        }
        const selected = subtitles.find(option => option.index === index)
        if (!selected) return
        clearLocalSubtitle(player, false)
        hls.subtitleTrack = index
        savePlaybackTrackPreference(scope, { subtitle: selected.key })
        player.notice.show = `字幕已切换：${selected.label}`
        return selected.label
      },
    })
  } else removeHlsTrackControl(player, 'subtitleTrack')
  subtitleOverlay?.refresh()
}

function dashPlaybackTrack(track: MediaInfo) {
  const label = (track.labels ?? [])
    .map(item => item.text?.trim())
    .filter(Boolean)
    .join(' / ')
  return {
    lang: track.lang ?? '',
    name: label || track.id || track.codec || '',
  }
}

function dashTrackIndex(tracks: readonly MediaInfo[], track: MediaInfo | null | undefined) {
  return track ? tracks.indexOf(track) : -1
}

/**
 * DASH 的轨道对象不能像 HLS 一样按数字赋值。音轨使用 setCurrentTrack，
 * 字幕使用 setTextTrack(-1/+index)，并把同一套作品级偏好应用到两种清单。
 */
function applyDashTracks(
  player: Artplayer,
  dash: MediaPlayerClass,
  requestVersion: number,
  scope: string,
  restorePreferences = true,
) {
  const audioTracks = dash.getTracksFor('audio')
  const textTracks = dash.getTracksFor('text')
  const audio = playbackTrackOptions(audioTracks.map(dashPlaybackTrack))
  const subtitles = playbackTrackOptions(textTracks.map(dashPlaybackTrack))
  const preference = restorePreferences ? readPlaybackTrackPreference(scope) : {}
  const currentAudio = dashTrackIndex(audioTracks, dash.getCurrentTrackFor('audio'))
  const currentText = dash.getCurrentTextTrackIndex()
  const preferredAudio = restorePreferences
    ? choosePlaybackTrack(audio, preference.audio)
    : audio.some(option => option.index === currentAudio) ? currentAudio : null
  const preferredSubtitle = restorePreferences
    ? choosePlaybackTrack(subtitles, preference.subtitle, 'zh')
    : subtitles.some(option => option.index === currentText) ? currentText : null

  if (preferredAudio !== null && preferredAudio >= 0 && preferredAudio !== currentAudio) {
    dash.setCurrentTrack(audioTracks[preferredAudio]!)
  }
  if (preferredSubtitle !== null) {
    const enabled = preferredSubtitle >= 0
    dash.enableText(enabled)
    dash.setTextTrack(enabled ? preferredSubtitle : -1)
  }

  const selectedAudio = preferredAudio ?? currentAudio
  if (audio.length > 1) {
    player.controls.update({
      name: 'audioTrack',
      position: 'right',
      index: 11,
      html: audio.find(option => option.index === selectedAudio)?.label || '音轨',
      selector: audio.map(option => ({
        html: option.label,
        value: option.index,
        default: option.index === selectedAudio,
      })),
      onSelect(item) {
        if (requestVersion !== playerRequestVersion || artDash !== dash) return
        const index = Number(item.value)
        const selected = audio.find(option => option.index === index)
        const track = audioTracks[index]
        if (!selected || !track) return
        dash.setCurrentTrack(track)
        savePlaybackTrackPreference(scope, { audio: selected.key })
        player.notice.show = `音轨已切换：${selected.label}`
        return selected.label
      },
    })
  } else removeHlsTrackControl(player, 'audioTrack')

  if (subtitles.length) {
    const selectedSubtitle = preferredSubtitle ?? (currentText >= 0 ? currentText : -1)
    const current = selectedSubtitle >= 0
      ? subtitles.find(option => option.index === selectedSubtitle)?.label || '字幕'
      : '字幕'
    player.controls.update({
      name: 'subtitleTrack',
      position: 'right',
      index: 12,
      html: current,
      selector: [
        { html: '关闭字幕', value: -1, default: selectedSubtitle < 0 },
        ...subtitles.map(option => ({
          html: option.label,
          value: option.index,
          default: option.index === selectedSubtitle,
        })),
      ],
      onSelect(item) {
        if (requestVersion !== playerRequestVersion || artDash !== dash) return
        const index = Number(item.value)
        if (index < 0) {
          clearLocalSubtitle(player, false)
          dash.enableText(false)
          dash.setTextTrack(-1)
          savePlaybackTrackPreference(scope, { subtitle: null })
          player.notice.show = '字幕已关闭'
          return '字幕'
        }
        const selected = subtitles.find(option => option.index === index)
        if (!selected) return
        clearLocalSubtitle(player, false)
        dash.enableText(true)
        dash.setTextTrack(index)
        savePlaybackTrackPreference(scope, { subtitle: selected.key })
        player.notice.show = `字幕已切换：${selected.label}`
        return selected.label
      },
    })
  } else removeHlsTrackControl(player, 'subtitleTrack')
  subtitleOverlay?.refresh()
}

/** ArtPlayer 删除不存在的控件会抛错；动态轨道消失时只做幂等清理。 */
function removeHlsTrackControl(player: Artplayer, name: 'audioTrack' | 'subtitleTrack') {
  try {
    player.controls.remove(name)
  } catch {
    // 控件还没创建或被播放器销毁，无需再次处理。
  }
}

function updateAnime4KControl(player: Artplayer) {
  const effectiveFps = interpolationStats?.nextTargetFps ?? interpolationTarget.value
  const effectiveQuality = anime4KEnabled.value ? interpolationStats?.effectiveProfile ?? anime4KProfile.value : 'off'
  // 帧率只保留播放期的实时补间档位（见下方“帧率”菜单），不再提供离线生成文件的入口。
  player.controls.update({
    name: 'interpolation', position: 'right', index: 8, html: '帧率',
    selector: [
      { html: '原始', value: 'off', default: !interpolationEnabled.value },
      { html: '自动', value: 'auto', default: interpolationEnabled.value && effectiveFps === 'auto' },
      ...FRAME_RATE_OPTIONS.map(value => ({
        html: `${value} FPS`,
        value,
        default: interpolationEnabled.value && effectiveFps === value,
      })),
    ],
    onSelect(item) {
      interpolationEnabled.value = item.value !== 'off'
      if (interpolationEnabled.value) interpolationTarget.value = item.value as FrameRateTarget
      savePlaybackPreferences({ frameRate: interpolationEnabled.value ? interpolationTarget.value : 'off' })
      void applyAnime4K(player, playerRequestVersion)
      return '帧率'
    },
  })
  player.controls.update({
    name: 'anime4k',
    position: 'right',
    index: 9,
    html: '画质',
    selector: [
      { html: '关闭', value: 'off', default: effectiveQuality === 'off' },
      ...Object.entries(ANIME4K_PROFILE_LABELS).map(([value, html]) => ({
        html,
        value,
        default: value === effectiveQuality,
      })),
    ],
    onSelect(item) {
      const value = String(item.value)
      if (value === 'off') {
        anime4KEnabled.value = false
        savePlaybackPreferences({ quality: 'off' })
        void applyAnime4K(player, playerRequestVersion)
        return '画质'
      }
      anime4KEnabled.value = true
      anime4KProfile.value = value as Anime4KProfile
      savePlaybackPreferences({ quality: anime4KProfile.value })
      void applyAnime4K(player, playerRequestVersion)
      return '画质'
    },
  })
}

const local = computed(() => animeCatalogMap[slug.value])
const isDisplayOnly = computed(() => local.value?.provenance.rightsStatus === 'display-only')

/** 剧场版只有一部正片，多个媒体记录代表语言或播放线路，而不是多集内容。 */
const isMovie = computed(() => detail.value?.type === '剧场版' || display.value?.tags.includes('剧场版') === true)

/** 根据作品类型切换播放器区标题，避免把电影线路误称为选集。 */
const playerSectionTitle = computed(() => isMovie.value ? '正片播放' : '选集播放')

/** 根据作品类型提供准确的列表辅助说明。 */
const playbackListLabel = computed(() => isMovie.value ? '语言与播放线路' : '剧集列表')

/**
 * 电影优先从来源标题识别语言与字幕（如「国语中字」），无法识别时显示线路编号。
 * 连载作品保留接口剧集标题；来源把语言写在条目名里（例如被来源分类成连载的电影）时显示规范标签。
 */
function playbackOptionLabel(episode: AnimeEpisode, index: number): string {
  // 剧集名和线路标签都可能只写“第 N 集/公开 HLS 播放源”，语言有时只出现在媒体地址里
  // （例如 `…/nidemingzi/HD中字/index.m3u8`），因此一起参与线路解析。
  const meta = parsePlaybackLine(episode.title, episode.sourceLabel, safeDecodeUrl(episode.playbackUrl))
  // 连载作品的按钮必须显示集数：来源把语言写在条目名里时，线路标签只能进分组标题。
  if (!isMovie.value) return episode.title || meta.label || `第 ${episode.episodeNo} 集`
  return meta.label || (episodes.value.length === 1 ? '播放正片' : `播放线路 ${index + 1}`)
}

/** 媒体地址里的百分号编码会影响关键词匹配，解析前先还原成可读文本。 */
function safeDecodeUrl(value?: string): string {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

interface EpisodeLineGroup {
  key: string
  label: string
  score: number
  episodes: AnimeEpisode[]
}

/** 剧集所属线路：用统一的语言/字幕解析结果分组，解析不出时退回来源线路名。 */
function episodeLineOf(episode: AnimeEpisode) {
  return parsePlaybackLine(episode.title, episode.sourceLabel, safeDecodeUrl(episode.playbackUrl))
}

/**
 * 选集排序：同一线路（例如「国语中字」的多集）排在一起并连续编号，
 * 线路之间按默认选线优先级排列，保证同一部作品的选集列表不会国语、中字、原声交错出现。
 */
const episodeLineGroups = computed<EpisodeLineGroup[]>(() => {
  if (isMovie.value) return []
  const groups = new Map<string, EpisodeLineGroup>()
  for (const episode of episodes.value) {
    const meta = episodeLineOf(episode)
    const label = meta.label || episode.sourceLabel?.trim() || '其他线路'
    const key = label.toLowerCase()
    const group = groups.get(key) ?? { key, label, score: meta.defaultScore, episodes: [] }
    group.score = Math.max(group.score, meta.defaultScore)
    group.episodes.push(episode)
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((group) => ({ ...group, episodes: [...group.episodes].sort((left, right) => left.episodeNo - right.episodeNo) }))
    .sort((left, right) => right.score - left.score
      || left.label.localeCompare(right.label, 'zh-CN', { numeric: true }))
})

/** 只有确实存在多条线路时才分组展示，单线路作品保持原有的一行选集。 */
const groupedEpisodeList = computed(() => !isMovie.value && episodeLineGroups.value.length > 1)

/**
 * 用归一化标题在随包目录里找同一部作品。
 * 来源标题常只差标点（「你的名字。」与「你的名字」），因此不能按字符串全等比较。
 */
function catalogMatchByTitle(title?: string) {
  const key = titleKey(title)
  if (!key) return undefined
  return Object.values(animeCatalogMap).find((entry) => titleKey(entry.title) === key)
    ?? animeCatalogMap[String(catalogSnapshot.find(entry => titleKey(entry.title) === key)?.id)]
}

/** 归一化作品标题，忽略空白、标点和全半角差异，用来判定多个来源是否是同一部作品。 */
function normalizeWorkTitle(value?: string) {
  return (value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
}

/** 兼容旧接口的单地址记录，并去掉外部页面重复声明的线路。 */
function playbackOptionsOf(episode?: AnimeEpisode): AnimePlaybackOption[] {
  if (!episode?.playbackUrl) return []
  const options: AnimePlaybackOption[] = []
  const seen = new Set<string>()
  for (const option of episode.playbackOptions ?? []) {
    if (!option?.url || seen.has(option.url)) continue
    seen.add(option.url)
    options.push(option)
  }
  if (!seen.has(episode.playbackUrl)) {
    options.unshift({ url: episode.playbackUrl, mimeType: episode.mimeType, label: episode.sourceLabel })
  }
  return options
}

/** 把随包已有线路转换成详情页消费的统一剧集模型。 */
function bundledEpisodesOf(animeId: number): AnimeEpisode[] {
  const work = catalogSnapshot.find((item) => item.id === animeId)
  if (!work?.lines.length) return []
  const options = work.lines
    .filter((line) => line.playbackUrl)
    .map((line) => ({ url: line.playbackUrl, mimeType: line.mimeType, label: line.title }))
  if (!options.length) return []
  if (animeCatalogMap[String(animeId)]?.type === '剧场版') {
    return [{
      id: Number(work.lines[0]?.id) || animeId,
      episodeNo: 1,
      title: '正片',
      sourcePageUrl: work.sourceUrl,
      playbackUrl: options[0]!.url,
      mimeType: options[0]!.mimeType,
      playbackOptions: options,
    }]
  }
  return work.lines.map((line, index) => ({
    id: Number(line.id) || animeId * 1000 + index,
    episodeNo: index + 1,
    title: line.title || `第 ${index + 1} 集`,
    sourcePageUrl: work.sourceUrl,
    playbackUrl: line.playbackUrl,
    mimeType: line.mimeType,
  }))
}

/** 当前选中的剧集；默认选择接口返回的第一集。 */
const selectedEpisode = computed(() =>
  episodes.value.find((episode) => episode.id === selectedEpisodeId.value) ?? episodes.value[0],
)

/** 当前线路内顺序相邻的下一集；电影和自动换线候选不视为下一集。 */
const nextEpisode = computed(() => {
  if (isMovie.value) return null
  const current = selectedEpisode.value
  if (!current) return null
  const group = episodeLineGroups.value.find((entry) => entry.episodes.some((episode) => episode.id === current.id))
  const sequence = group?.episodes ?? episodes.value
  const index = sequence.findIndex((episode) => episode.id === current.id)
  return index >= 0 ? sequence[index + 1] ?? null : null
})

/**
 * 线路名在排序前统一解析：把「HD国语」「HD中字」这类来源名与对应剧集标题
 * 合并成「国语」「中字」等规范标签，让选线优先级与界面文案共用同一份数据。
 */
const playbackOptionList = computed(() => playbackOptionsOf(selectedEpisode.value).map((option) => {
  const matchingEpisode = episodes.value.find((episode) => episode.playbackUrl === option.url)
  const meta = parsePlaybackLine(option.label, matchingEpisode?.title, safeDecodeUrl(option.url))
  return meta.label ? { ...option, label: meta.label } : option
}))
const playbackOptions = computed(() => rankPlaybackOptions(playbackOptionList.value, playbackKey.value, readPlaybackPreferences().language))
const playbackSources = ref<HTMLDetailsElement | null>(null)
const showEpisodeList = computed(() => {
  if (episodes.value.length < 2 || playbackOptions.value.length < 2) return true
  const sourceUrls = new Set(playbackOptions.value.map((option) => option.url))
  return !episodes.value.every((episode) => sourceUrls.has(episode.playbackUrl))
})
const activePlaybackOption = computed(() => {
  // 站内线路接管后，播放地址不再来自外站候选列表。
  if (bundledActiveLine.value) return bundledActiveLine.value
  const options = playbackOptions.value
  return options.find((option) => option.url === selectedPlaybackUrl.value) ?? options[0]
})
/** 同一语言可能有多条来源线路，展示名重复时补序号，避免面板里出现无法区分的按钮。 */
const playbackSourceLabels = computed(() => {
  const seen = new Map<string, number>()
  return playbackOptions.value.map((option, index) => {
    const label = option.label?.trim() || `线路 ${index + 1}`
    const count = (seen.get(label) ?? 0) + 1
    seen.set(label, count)
    return count > 1 ? `${label} ${count}` : label
  })
})
const activePlaybackLabel = computed(() => {
  const index = playbackOptions.value.findIndex(candidate => candidate.url === activePlaybackOption.value?.url)
  return index >= 0 ? playbackSourceLabels.value[index] ?? '' : ''
})
const activePlaybackUrl = computed(() => activePlaybackOption.value?.url ?? '')
const activePlaybackIsHls = computed(() => {
  const option = activePlaybackOption.value
  return Boolean(option && (option.mimeType?.includes('mpegurl') || option.url.toLowerCase().includes('.m3u8')))
})
const activePlaybackIsDash = computed(() => {
  const option = activePlaybackOption.value
  return Boolean(option && (option.mimeType === 'application/dash+xml' || option.url.toLowerCase().includes('.mpd')))
})

/** HLS、DASH 和普通视频统一交给 ArtPlayer，HTML 外部页只提供来源入口。 */
const isVideoElement = computed(() => {
  const option = activePlaybackOption.value
  return Boolean(option && (option.mimeType?.startsWith('video/') || activePlaybackIsHls.value || activePlaybackIsDash.value))
})
// 来源页未声明直连媒体时，后端会保留白名单来源中的 iframe 播放器地址。
const isExternalFrame = computed(() => activePlaybackOption.value?.mimeType === 'text/html')

const display = computed(() => {
  if (detail.value) {
    // 随包作品以包内封面为准：来源页面的海报会串到别的作品（例如相关推荐按天轮换）。
    const packagedCover = animeCatalogMap[String(detail.value.id)]?.cover ?? catalogMatchByTitle(detail.value.title)?.cover
    return {
      title: detail.value.title,
      subtitle: detail.value.originalTitle,
      tags: detail.value.tags ?? [],
      status: detail.value.status,
      description: detail.value.summary ?? '',
      update: detail.value.updateText ?? '',
      cover: resolveAssetUrl(packagedCover) ?? resolveAssetUrl(detail.value.coverUrl && !detail.value.coverUrl.includes('anime-placeholder') ? detail.value.coverUrl : undefined) ?? placeholderCover,
      characters: detail.value.characters ?? [],
      similar: (detail.value.similar ?? []).map((item) => ({
        id: String(item.id),
        title: item.title,
        score: item.score,
        cover: resolveAssetUrl(animeCatalogMap[String(item.id)]?.cover) ?? resolveAssetUrl(item.coverUrl && !item.coverUrl.includes('anime-placeholder') ? item.coverUrl : undefined) ?? placeholderCover,
      })),
      schedule: detail.value.schedule ?? [],
    }
  }
  if (local.value) {
    return {
      title: local.value.title,
      subtitle: local.value.subtitle,
      tags: local.value.tags,
      status: local.value.status,
      description: local.value.description,
      update: local.value.update,
      cover: local.value.cover,
      characters: [],
      similar: [],
      schedule: [],
    }
  }
  return null
})

/** 外部预览不写入服务端片库，观看进度独立保存在本机。 */
function previewDetail(preview: AnimeUrlPreviewResult): AnimeDetail {
  return {
    id: 0,
    title: preview.title,
    originalTitle: preview.originalTitle,
    type: preview.type,
    year: preview.year,
    status: '外部预览',
    coverUrl: preview.coverUrl,
    tags: preview.tags ?? [],
    updateText: preview.updateText ?? '',
    summary: preview.summary ?? '',
    characters: [],
    similar: [],
    schedule: [],
    source: '外部预览',
  }
}

/** 根据 slug 或外部来源地址加载详情，失败时使用本地目录模型。 */
async function load(ignoreHistory = false) {
  subscriptionResolveVersion++
  subscriptionResolving.value = false
  subscriptionResolveError.value = ''
  detailRequestController?.abort()
  const controller = new AbortController()
  detailRequestController = controller
  loading.value = true
  failed.value = false
  previewError.value = ''
  externalHistoryUnavailable.value = false
  if (ignoreHistory) pendingPlaybackResume = null
  attemptedRoutes.clear()
  lastPlaybackState = null
  let historyEpisodeUnavailable = false
  try {
    if (isExternalPreview.value) {
      const saved = ignoreHistory ? undefined : readExternalWatchHistory().find(item => item.key === currentExternalWatchKey())
      const alternatives = Array.isArray(route.query.alternatives) ? route.query.alternatives : [route.query.alternatives]
      const sources = [...new Set([previewSourceUrl.value, saved?.previewSourceUrl,
        ...alternatives, ...(saved?.alternativeSourceUrls || [])]
        .filter((value): value is string => typeof value === 'string' && /^https:\/\//i.test(value)))].slice(0, 4)
      let accepted: AnimeUrlPreviewResult | undefined
      const deferred: { preview: AnimeUrlPreviewResult; source: string }[] = []
      const receive = (preview: AnimeUrlPreviewResult, source: string, allowEquivalent = false) => {
        controller.signal.throwIfAborted()
        const playable = isSubscriptionPreview.value ? preview.episodes.filter(episode => episode.sourcePageUrl).map(episode => ({ ...episode })) : normalizePlaybackEpisodes(preview.episodes).filter(episode =>
          episode.mimeType === 'text/html' || episode.mimeType?.startsWith('video/')
          || episode.mimeType?.includes('mpegurl') || episode.mimeType?.includes('dash+xml')
          || /\.(?:m3u8|mpd)(?:$|\?)/i.test(episode.playbackUrl))
        if (!playable.length) throw new Error('该来源没有可播放的视频资源')
        if (!accepted) {
          const restored = saved && (playable.find(episode => saved.episodeSourceUrl
            ? episode.sourcePageUrl === saved.episodeSourceUrl
            : source === (saved.previewSourceUrl || saved.sourceUrl) && episode.id === saved.episodeId)
            ?? (allowEquivalent && normalizeWorkTitle(preview.title) === normalizeWorkTitle(saved.title)
              ? playable.find(episode => normalizeWorkTitle(episode.title) === normalizeWorkTitle(saved.episodeTitle)) : undefined))
          // 已有历史时先等待原选集，不让更快返回的其他来源把用户送到第一集。
          if (saved && !restored) {
            if (!allowEquivalent) deferred.push({ preview, source })
            return
          }
          accepted = { ...preview, episodes: playable }
          acceptedPreviewSourceUrl.value = source
          detail.value = previewDetail(preview)
          episodes.value = playable
          selectedEpisodeId.value = restored?.id ?? playable[0]!.id
          if (restored && saved && !saved.completed) pendingPlaybackResume = {
            currentTime: saved.positionSeconds, shouldPlay: true,
            volume: readPlaybackPreferences().volume, muted: false, rate: readPlaybackPreferences().rate,
          }
          selectedPlaybackUrl.value = ''
          episodesLoading.value = false
          episodesFailed.value = false
          loading.value = false
          // 同一部作品在随包片库里存在时，先把它的线路准备好，供外站线路失效时静默接管。
          void prepareBundledLines(preview.title, controller.signal)
          return
        }
        // Append alternatives in place so a late response never remounts a playing video.
        // 同一部作品的多个来源标题常只差标点（「你的名字。」与「你的名字」），按归一化标题判定，
        // 否则可用来源的线路会因为标题字符串不相等而被丢弃，只剩失效线路可播。
        if (accepted.type !== '剧场版' || episodes.value.length !== 1 || playable.length !== 1
          || normalizeWorkTitle(preview.title) !== normalizeWorkTitle(accepted.title)) return
        const episode = episodes.value[0]!
        const options = new Map((episode.playbackOptions ?? []).map(option => [option.url, option]))
        const next = playable[0]!
        for (const option of [{ url: next.playbackUrl, mimeType: next.mimeType, label: next.title || next.sourceLabel }, ...(next.playbackOptions ?? [])]) {
          if (option.url !== episode.playbackUrl && !options.has(option.url)) options.set(option.url, option)
        }
        episode.playbackOptions = [...options.values()]
        if (playerError.value) advancePlaybackOption('已找到备用线路，正在切换')
      }
      const results = await Promise.allSettled(sources.map(async source => {
        let preview: AnimeUrlPreviewResult
        try {
          preview = await requestExternalPreview({
            sourceUrl: source,
            subscriptionUrl: isSubscriptionPreview.value ? String(route.query.subscription) : undefined,
            sourceIndex: isSubscriptionPreview.value ? currentSubscriptionSourceIndex() : undefined,
            context: aggregateSubscriptionContext(),
            title: typeof route.query.title === 'string' ? route.query.title : undefined,
            options: { signal: controller.signal, timeout: 30_000, retries: 0 },
          })
        }
        catch (error) {
          if (isSubscriptionPreview.value) throw error
          // 来源站点读取偶发很慢：服务暂不可用和客户端超时都再试一次；
          // 重试通常命中服务端 30 秒预览缓存，不会重复抓取来源页。
          if (!(error instanceof ApiError)
            || (error.code !== ErrorCode.SERVICE_UNAVAILABLE && error.code !== ErrorCode.RATE_LIMITED)) throw error
          controller.signal.throwIfAborted()
          preview = await requestExternalPreview({
            sourceUrl: source,
            title: typeof route.query.title === 'string' ? route.query.title : undefined,
            options: { signal: controller.signal, timeout: 20_000, retries: 0 },
          })
        }
        receive(preview, source)
      }))
      controller.signal.throwIfAborted()
      if (!accepted && saved) {
        for (const candidate of deferred) {
          receive(candidate.preview, candidate.source, true)
          if (accepted) break
        }
        historyEpisodeUnavailable = !accepted && deferred.length > 0
        externalHistoryUnavailable.value = historyEpisodeUnavailable
      }
      if (!accepted) throw results.find(result => result.status === 'rejected')?.reason ?? new Error('所有来源暂不可用')
    } else {
      const slugValue = slug.value
      const mappedId = /^\d+$/.test(slugValue) && local.value?.provenance.rightsStatus !== 'display-only'
        ? Number(slugValue)
        : undefined
      if (mappedId === undefined) {
        // 本地目录作品（后端暂无对应数据面）：直接本地展示，不发起接口请求
        detail.value = null
      } else {
        void loadEpisodes(mappedId)
        const nextDetail = await animeApi.detail(mappedId, { signal: controller.signal })
        controller.signal.throwIfAborted()
        detail.value = nextDetail
        if (detail.value) {
          void recordHistory(detail.value.id)
          if (!favoritePending.value) void refreshFavorite(detail.value.id)
        }
      }
    }
  } catch (cause) {
    if (isAbortError(cause)) return
    // 有随包详情时不取消随包选集；远端详情失败不应把本地可播放路径一起中止。
    if (!local.value) episodesRequestController?.abort()
    failed.value = true
    previewError.value = historyEpisodeUnavailable
      ? '上次观看的选集在当前来源中暂不可用，请返回搜索选择其他来源。历史记录仍保留。'
      : '视频加载失败，请重试或选择其他来源。'
    detail.value = null
  } finally {
    if (detailRequestController === controller) {
      detailRequestController = null
      loading.value = false
    }
  }
}

/**
 * 「继续观看」入口的续播约定：`resume=1` 表示这次进入详情页要接着播，
 * `t` 是记录下来的秒数。位置交给播放器在 `loadedmetadata` 时消费，选中选集仍由 `episode` 决定。
 */
function applyRouteResume() {
  if (isExternalPreview.value || route.query.resume !== '1') return
  const seconds = Number(route.query.t)
  pendingPlaybackResume = {
    currentTime: Number.isFinite(seconds) && seconds > 0 ? seconds : 0,
    shouldPlay: true,
    volume: readPlaybackPreferences().volume,
    muted: false,
    rate: readPlaybackPreferences().rate,
  }
}

watch([slug, isExternalPreview], () => {
  favoriteStateVersion.value++
  collected.value = false
  favoritePending.value = false
  favoriteError.value = false
})

watch(
  () => `${slug.value}|${route.query.episode}|${route.query.resume}|${route.query.t}|${previewSourceUrl.value}|${JSON.stringify(route.query.alternatives)}|${route.query.subscription}|${route.query.sourceIndex}|${route.query.aggregate}|${route.query.generation}|${route.query.aggregate === 'saved' ? JSON.stringify(subscriptionState.value.items) : isSubscriptionPreview.value ? subscriptionCacheKey() : ''}`,
  () => {
    releaseProgressEpisode(flushPlayerProgress ?? undefined)
    detailRequestController?.abort()
    episodesRequestController?.abort()
    detail.value = null
    episodesRequestVersion.value += 1
    episodes.value = []
    selectedEpisodeId.value = null
    selectedPlaybackUrl.value = ''
    pendingPlaybackResume = null
    pendingPlaybackNotice = ''
    bundledActiveLine.value = null
    bundledLinePool.value = []
    applyRouteResume()
    episodesLoading.value = false
    episodesFailed.value = false
    playerLoading.value = false
    playerError.value = false
    episodesUsingCache.value = false
    void load()
  },
  { immediate: true },
)

/** 刷新当前用户对作品的收藏状态，匿名或失败时保持本地状态。 */
async function refreshFavorite(animeId: number) {
  const requestVersion = ++favoriteStateVersion.value
  try {
    const result = await favoriteApi.status(animeId)
    // 只接受当前作品、当前版本的结果，避免详情加载与点击收藏产生竞态覆盖。
    if (requestVersion === favoriteStateVersion.value) {
      collected.value = result.favorite
    }
  } catch {
    if (requestVersion === favoriteStateVersion.value) {
      collected.value = false
    }
  }
}

/** 读取剧集媒体元数据；播放列表失败不阻断作品详情展示。 */
async function loadEpisodes(animeId: number) {
  episodesRequestController?.abort()
  const controller = new AbortController()
  episodesRequestController = controller
  const requestVersion = ++episodesRequestVersion.value
  const bundled = bundledEpisodesOf(animeId)
  const cached = readCachedEpisodes(animeId)
  const initial = cached?.length ? cached : bundled
  if (initial.length) {
    episodes.value = initial
    const requestedEpisode = Number(route.query.episode)
    selectedEpisodeId.value = (Number.isFinite(requestedEpisode) && requestedEpisode > 0 ? requestedEpisode : null)
      ?? readSelectedEpisodeId(animeId) ?? initial[0].id
    episodesUsingCache.value = true
    playerError.value = false
  }
  episodesLoading.value = !initial.length
  episodesFailed.value = false
  playerError.value = false
  try {
    const result = await animeApi.episodes(animeId, { signal: controller.signal })
    // 路由快速切换时丢弃旧作品的迟到响应，避免播放器串集。
    if (requestVersion !== episodesRequestVersion.value) return
    const normalized = normalizePlaybackEpisodes(result)
    const currentId = selectedEpisodeId.value
    const requestedEpisode = Number(route.query.episode)
    const remembered = (Number.isFinite(requestedEpisode) && requestedEpisode > 0 ? requestedEpisode : null)
      ?? readSelectedEpisodeId(animeId)
    const nextId = normalized.some(episode => episode.id === currentId) ? currentId
      : normalized.some(episode => episode.id === remembered) ? remembered : normalized[0]?.id ?? null
    const refreshed = normalized.find(episode => episode.id === nextId)
    if (artPlayer && nextId === currentId && !playbackOptionsOf(refreshed).some(option => option.url === activePlaybackUrl.value)) {
      rememberPlaybackPosition()
    }
    episodes.value = normalized
    writeCachedEpisodes(animeId, normalized)
    selectedEpisodeId.value = nextId
    episodesUsingCache.value = false
  } catch (cause) {
    if (isAbortError(cause)) return
    if (requestVersion !== episodesRequestVersion.value) return
    if (initial.length) {
      episodes.value = initial
      const currentId = selectedEpisodeId.value
      selectedEpisodeId.value = initial.some((episode) => episode.id === currentId)
        ? currentId
        : readSelectedEpisodeId(animeId) ?? initial[0].id
      episodesUsingCache.value = true
    } else {
      episodes.value = []
      selectedEpisodeId.value = null
      episodesFailed.value = true
    }
  } finally {
    if (requestVersion === episodesRequestVersion.value && episodesRequestController === controller) {
      episodesRequestController = null
      episodesLoading.value = false
    }
  }
}

/** 用户点选新剧集即表达播放意图；沿用上一段音量、静音和倍速，但从目标集自己的开头/续播点开始。 */
function selectEpisode(episode: AnimeEpisode) {
  cancelAutoNext()
  if (episode.id === selectedEpisode.value?.id) return
  const video = artPlayer?.video
  attemptedRoutes.clear()
  lastPlaybackState = null
  flushPlayerProgress?.()
  pendingPlaybackResume = {
    currentTime: detail.value && !isExternalPreview.value ? readEpisodeProgress(detail.value.id, episode.id) : 0,
    shouldPlay: true,
    volume: video?.volume ?? readPlaybackPreferences().volume,
    muted: video?.muted ?? false,
    rate: video?.playbackRate ?? readPlaybackPreferences().rate,
  }
  pendingPlaybackNotice = ''
  bundledActiveLine.value = null
  selectedEpisodeId.value = episode.id
  selectedPlaybackUrl.value = episode.playbackUrl
  subscriptionResolveVersion++
  subscriptionResolving.value = false
  void resolveSelectedSubscriptionEpisode()
  if (detail.value && !isExternalPreview.value) writeSelectedEpisodeId(detail.value.id, episode.id)
  playerError.value = false
}

/** 记录换线前的播放位置，避免自动或手动切换线路后从头播放。 */
function rememberPlaybackPosition() {
  const video = artPlayer?.video
  if (!video) return
  if (video.readyState < 2 && !video.seeking && lastPlaybackState) {
    pendingPlaybackResume = { ...lastPlaybackState }
    return pendingPlaybackResume
  }
  pendingPlaybackResume = {
    currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
    shouldPlay: !video.ended && (seekPlaybackIntent?.() ?? !video.paused),
    volume: video.volume, muted: video.muted, rate: video.playbackRate,
  }
  return pendingPlaybackResume
}

/** 手动或自动切换到当前剧集的下一条备用线路。 */
function advancePlaybackOption(notice = '') {
  // 已经由随包线路接管时，继续在随包线路池里换，不再回到外站候选。
  if (bundledActiveLine.value) return switchToBundledLine()
  const options = playbackOptions.value
  if (options.length < 2) return false
  attemptedRoutes.add(activePlaybackUrl.value)
  const language = playbackLanguage(activePlaybackOption.value?.label) || readPlaybackPreferences().language
  const next = rankPlaybackOptions(options, playbackKey.value, language).find(option => !attemptedRoutes.has(option.url)
    && (!language || !playbackLanguage(option.label) || playbackLanguage(option.label) === language))
  if (!next) return false
  if (!pendingPlaybackResume) rememberPlaybackPosition()
  if (pendingPlaybackResume && pendingPlaybackResume.currentTime === 0 && isExternalPreview.value
    && artPlayer && artPlayer.video.readyState < 2) pendingPlaybackResume.shouldPlay = true
  playbackPhase.value = '正在切换备用线路'
  pendingPlaybackNotice = notice
  selectedPlaybackUrl.value = next.url
  playerError.value = false
  return true
}

function selectPlaybackOption(option: AnimePlaybackOption) {
  if (option.url === activePlaybackUrl.value) return
  if (!playerError.value || !pendingPlaybackResume) rememberPlaybackPosition()
  attemptedRoutes.clear()
  bundledActiveLine.value = null
  const language = playbackLanguage(option.label)
  if (language) savePlaybackPreferences({ language })
  pendingPlaybackNotice = ''
  selectedPlaybackUrl.value = option.url
  playerError.value = false
}

function openPlaybackSources() {
  const panel = playbackSources.value
  if (!panel) return
  panel.open = true
  const alternative = panel.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')
  if (!alternative) return
  alternative.focus({ preventScroll: true })
  alternative.scrollIntoView({ block: 'center', inline: 'nearest' })
}

/**
 * 外站预览时预取随包线路：来源站点给出的直连地址会失效（例如 v8 线路 NXDOMAIN），
 * 这时用随包片库里的同一部作品接管播放，用户只看到画面继续出来。
 */
async function prepareBundledLines(title?: string, signal?: AbortSignal) {
  bundledLinePool.value = []
  const match = catalogMatchByTitle(title)
  if (!match || !/^\d+$/.test(match.slug)) return
  // 先使用随包快照，外部接口不可达时也能立即切换到已打包线路。
  const local = bundledEpisodesOf(Number(match.slug))
  if (local.length) bundledLinePool.value = local
  try {
    const list = normalizePlaybackEpisodes(await animeApi.episodes(match.slug))
    if (signal?.aborted) return
    if (list.length) bundledLinePool.value = list
  } catch {
    // 保留随包线路；失败只表示远端目录不可用，不应清空可播放回退。
  }
}

/** 线路池里还有没试过的随包线路时，静默切过去继续播。 */
function switchToBundledLine(): boolean {
  // 电视剧只能回退到同一集；集数无法确认时宁可显示重试，不能静默播放其他集。
  const current = selectedEpisode.value
  const candidates = bundledLinePool.value.filter(episode => isMovie.value
    || Boolean(current && current.episodeNo > 0 && episode.episodeNo === current.episodeNo))
  const next = candidates.flatMap(playbackOptionsOf)
    .find((option) => option.url !== activePlaybackUrl.value && !attemptedRoutes.has(option.url))
  if (!next) return false
  attemptedRoutes.add(activePlaybackUrl.value)
  if (!pendingPlaybackResume) rememberPlaybackPosition()
  if (pendingPlaybackResume && pendingPlaybackResume.currentTime === 0) pendingPlaybackResume.shouldPlay = true
  pendingPlaybackNotice = ''
  playerError.value = false
  playerLoading.value = true
  playbackPhase.value = '正在加载视频'
  bundledActiveLine.value = next
  selectedPlaybackUrl.value = next.url
  return true
}

function stopAnime4K() {
  anime4KRequestVersion += 1
  anime4KSession?.stop()
  anime4KSession = null
  anime4KSessionMode = null
  interpolationStats = null
  anime4KState.value = 'idle'
}

/**
 * 全屏、退出全屏和窗口尺寸变化会短暂打断合成器回调。把这段一次性抖动排除在帧率和
 * 画质预算之外，并在新呈现条件确定后重新给用户请求档位一次机会；若设备仍持续不足，
 * 静默窗口结束后照常降档。
 */
function notePresentationChange(player: Artplayer, rearm = false) {
  if (player !== artPlayer) return
  presentationJudgementRearm ||= rearm
  anime4KSession?.deferJudgement?.(PRESENTATION_JUDGEMENT_GRACE_MS, rearm)
  if (presentationJudgementTimer) window.clearTimeout(presentationJudgementTimer)
  presentationJudgementTimer = window.setTimeout(() => {
    presentationJudgementTimer = 0
    const session = anime4KSession
    const shouldRearm = presentationJudgementRearm
    presentationJudgementRearm = false
    if (session && player === artPlayer) session.deferJudgement?.(PRESENTATION_JUDGEMENT_GRACE_MS, shouldRearm)
  }, PRESENTATION_SETTLE_MS)
}

function installPresentationChangeStability(player: Artplayer) {
  player.on('resize', () => notePresentationChange(player))
  player.on('aspectRatio', () => notePresentationChange(player))
  player.on('fullscreen', () => notePresentationChange(player, true))
  player.on('fullscreenWeb', () => notePresentationChange(player, true))
  player.on('window:orientationchange', () => notePresentationChange(player, true))
}

/** 释放 ArtPlayer 和 HLS 实例，避免切换剧集后继续请求上一集的分片。 */
function destroyVideoPlayer() {
  cancelAutoNext()
  cancelHlsManifestPrefetch()
  clearWarmMediaSources()
  flushPlayerProgress?.()
  flushPlayerProgress = null
  removePlayerProgressListeners?.()
  removePlayerProgressListeners = null
  stopAnime4K()
  void clearDesktopMediaHeaders(desktopMediaHeaderOrigin)
  desktopMediaHeaderOrigin = ''
  if (artPlayer) releaseInterpolationAudio(artPlayer.video)
  clearMediaStartupTimers()
  clearStallRecovery()
  stalledReconnects = 0
  lastAdvancingTime = 0
  clearPlayerMediaReveal()
  clearBufferingNotice()
  if (presentationJudgementTimer) window.clearTimeout(presentationJudgementTimer)
  presentationJudgementTimer = 0
  presentationJudgementRearm = false
  startupQualitySession.dispose()
  qualityObservability = null
  clearLocalSubtitle(artPlayer ?? undefined, false)
  danmakuOverlay?.destroy()
  danmakuOverlay = null
  danmakuLoadVersion += 1
  danmakuBusy.value = false
  artHls?.destroy()
  artHls = null
  artDash?.reset()
  artDash = null
  subtitleOverlay?.destroy()
  subtitleOverlay = null
  artPlayer?.destroy()
  artPlayer = null
  seekPlaybackIntent = undefined
}

async function applyAnime4K(player: Artplayer, requestVersion: number) {
  const adaptationNotice = new AdaptationNotice()
  const desiredMode = interpolationEnabled.value ? 'interpolation' : anime4KEnabled.value ? 'enhancement' : null
  if (!desiredMode) {
    anime4KRequestVersion += 1
    anime4KSession?.stop()
    anime4KSession = null
    anime4KSessionMode = null
    interpolationStats = null
    anime4KState.value = 'idle'
    updateAnime4KControl(player)
    return
  }

  // 同一个 Worker 会话支持原地换档：帧率目标或画质档变化不再销毁画布、音频路由和帧队列。
  if (anime4KSession?.configure && anime4KSessionMode === desiredMode) {
    anime4KSession.configure({
      profile: anime4KEnabled.value ? anime4KProfile.value : 'off',
      targetFps: interpolationEnabled.value ? interpolationTarget.value : 'auto',
    })
    player.notice.show = desiredMode === 'interpolation'
      ? '正在平滑调整帧率与画质'
      : '正在平滑调整画质'
    // 保留上一窗口的实际档位，等 Worker 下一窗口返回后再切换菜单高亮和“实际生效”文案。
    return
  }

  const anime4KVersion = ++anime4KRequestVersion
  anime4KSession?.stop()
  anime4KSession = null
  anime4KSessionMode = null
  interpolationStats = null
  anime4KState.value = 'starting'
  updateAnime4KControl(player)
  const onError = (message: string) => {
    if (requestVersion !== playerRequestVersion || anime4KVersion !== anime4KRequestVersion) return
    anime4KEnabled.value = false
    interpolationEnabled.value = false
    stopAnime4K()
    anime4KState.value = 'failed'
    updateAnime4KControl(player)
    player.notice.show = '画面优化暂不可用，已恢复原画'
  }
  try {
    const onStats = (stats: InterpolationStats) => {
      if (requestVersion !== playerRequestVersion || anime4KVersion !== anime4KRequestVersion) return
      // 画质窗口（VQ-30）合并本窗口的落后帧、分析宽度与回退历史，供档位说明自证原因。
      qualityObservability?.observeStats(stats)
      // 帧率或画质自动调整时明确告知；纯增强路径的持续压力降档不应静默发生（VQ-32/VQ-59）。
      const notice = adaptationNotice.next(interpolationStats, stats, performance.now())
      if (notice) player.notice.show = notice
      interpolationStats = stats
      // Keep the existing open menu and its listeners while reflecting the effective adaptive rate.
      const selected = String(interpolationEnabled.value ? stats.nextTargetFps : 'off')
      player.template.$player.querySelectorAll<HTMLElement>('.art-control-interpolation .art-selector-item').forEach(item => {
        item.classList.toggle('art-current', item.dataset.value === selected)
      })
      player.template.$player.querySelectorAll<HTMLElement>('.art-control-anime4k .art-selector-item').forEach(item => {
        item.classList.toggle('art-current', item.dataset.value === stats.effectiveProfile)
      })
    }
    const session: Anime4KSession = interpolationEnabled.value
      ? await startRealtimeInterpolation(player.video, {
        profile: anime4KProfile.value,
        enhance: anime4KEnabled.value,
        targetFps: interpolationTarget.value,
        interpolationDelay: readPlaybackPreferences().interpolationDelay,
        presentationAlignment: readPlaybackPreferences().presentationAlignment,
        // 真实 Electron 1080p A/B：CPU 中位 14.9ms，WebGPU 20.3ms；两者均约 120 输出帧/秒，
        // CPU 还少 2 个源帧丢弃。PC 保持 CPU 默认，WebGPU 留作显式设备能力与回退验证；
        // 安卓继续按设备优先 WebGPU，避免把桌面测得的结果套到手机 GPU。
        flowBackend: 'cpu',
        onStats,
        onError,
      })
      : await startAnime4KEnhancement(player.video, {
        profile: anime4KProfile.value,
        path: readPlaybackPreferences().enhancementPath,
        onStats,
        onError,
      })
    if (requestVersion !== playerRequestVersion || anime4KVersion !== anime4KRequestVersion) {
      session.stop()
      return
    }
    anime4KSession = session
    anime4KSessionMode = desiredMode
    anime4KState.value = 'active'
    updateAnime4KControl(player)
  } catch (error) {
    if (requestVersion !== playerRequestVersion || anime4KVersion !== anime4KRequestVersion) return
    anime4KEnabled.value = false
    interpolationEnabled.value = false
    anime4KSessionMode = null
    anime4KState.value = 'failed'
    updateAnime4KControl(player)
    player.notice.show = '画面优化暂不可用，已恢复原画'
  }
}

/**
 * 挂载 ArtPlayer；视频源统一使用 ArtPlayer 的标准控制栏和设置面板。
 * HLS 通过 customType 交给 hls.js，普通视频使用浏览器媒体能力。
 */
async function mountVideoPlayer() {
  const historySessionStartedAt = Date.now()
  const recoveryBudget = new HlsRecoveryBudget()
  destroyVideoPlayer()
  const requestVersion = ++playerRequestVersion
  playbackEnded.value = false
  playerWait.value = null
  // 画质窗口按播放器会话重建：切换剧集或线路后不沿用上一段的档位与成本证据。
  const qualityWindows = new QualityObservability()
  qualityObservability = qualityWindows
  playerLoading.value = false
  await nextTick()
  if (requestVersion !== playerRequestVersion) return
  const episode = selectedEpisode.value
  const container = playerContainer.value
  if (!episode || !container || !isVideoElement.value) return
  const source = activePlaybackUrl.value
  const isHlsSource = activePlaybackIsHls.value
  const isDashSource = activePlaybackIsDash.value
  if (!source) return
  const mountedProgress = openProgressEpisode(isExternalPreview.value ? undefined : detail.value?.id, episode)
  selectedPlaybackUrl.value = source
  playerLoading.value = true
  if (!pendingPlaybackNotice) playbackPhase.value = '正在加载视频'
  mediaLoadNoticeTimer = window.setTimeout(() => {
    mediaLoadNoticeTimer = 0
    if (requestVersion === playerRequestVersion && playerLoading.value) slowPlayerStartup.value = true
  }, PLAYER_STARTUP_NOTICE_MS)
  warmMediaSource(source)

  const headerPlan = planMediaRequestHeaders(episode.requestHeaders, desktopMode)
  if (!headerPlan.allowed) {
    markPlayerError(headerPlan.reason)
    return
  }
  if (Object.keys(headerPlan.headers).length) {
    try {
      const applied = await setDesktopMediaHeaders(source, headerPlan.headers)
      if (requestVersion !== playerRequestVersion) return
      desktopMediaHeaderOrigin = applied.origin
    } catch (failure) {
      if (requestVersion === playerRequestVersion) {
        markPlayerError(failure instanceof Error ? failure.message : '媒体请求头无法应用，请更换线路或使用桌面应用')
      }
      return
    }
  }

  try {
    // 播放器只在详情页真正出现且存在可播放媒体时加载，避免阻塞普通页面切换。
    const artplayerModule = import('artplayer')
    const hlsModule = isHlsSource ? import('hls.js') : Promise.resolve(undefined)
    const dashModule = isDashSource ? import('dashjs') : Promise.resolve(undefined)
    const [{ default: Artplayer }, HlsModule, DashModule] = await Promise.all([artplayerModule, hlsModule, dashModule])
    const HlsConstructor = HlsModule?.default
    const DashModuleValue = DashModule
    if (requestVersion !== playerRequestVersion) return
    useSmoothProgress(Artplayer)
    const resumeAt = pendingPlaybackResume?.currentTime ?? 0
    const player = new Artplayer({
      id: `sanye-anime-${detail.value?.id ?? 'unknown'}`,
      container,
      url: source,
      type: isHlsSource ? 'm3u8' : isDashSource ? 'mpd' : '',
      poster: display.value?.cover,
      theme: '#e77d65',
      lang: 'zh-cn',
      volume: pendingPlaybackResume?.volume ?? readPlaybackPreferences().volume,
      // 浏览器只稳定允许静音自动播放；外部“直接观看”应在解析完成后立即开始。
      autoplay: pendingPlaybackResume?.shouldPlay ?? isExternalPreview.value,
      muted: pendingPlaybackResume?.muted ?? isExternalPreview.value,
      autoSize: false,
      autoMini: false,
      // 续播由按剧集区分的 sanye 缓存负责，避免 ArtPlayer 以作品 id 混用不同剧集的时间。
      autoPlayback: false,
      backdrop: true,
      flip: true,
      setting: true,
      screenshot: true,
      aspectRatio: true,
      hotkey: true,
      pip: true,
      fullscreen: true,
      fullscreenWeb: true,
      playbackRate: true,
      miniProgressBar: true,
      lock: true,
      gesture: true,
      fastForward: true,
      autoOrientation: true,
      airplay: true,
      playsInline: true,
      mutex: true,
      moreVideoAttr: {
        // 普通 MP4 不强制 anonymous：很多公开直链不返回 ACAO，强制 CORS 会让浏览器直接拒绝播放。
        // HLS 的 hls.js 请求仍由其 loader 按跨域策略处理。
        ...(isHlsSource || isDashSource ? { crossOrigin: 'anonymous' } : {}),
        playsInline: true,
        preload: isHlsSource || isDashSource ? 'auto' : 'metadata',
      },
      customType: isHlsSource
        ? {
            m3u8(video, url, art) {
              if (requestVersion !== playerRequestVersion) return
              if (!HlsConstructor) {
                markPlayerError()
                return
              }
              // 优先使用 hls.js 以统一提供清晰度切换；不支持 MSE 时才回退浏览器原生 HLS。
              const hlsSupported = HlsConstructor.isSupported()
              if (!hlsSupported && video.canPlayType('application/vnd.apple.mpegurl')) {
                video.src = url
                video.load()
                return
              }
              if (!hlsSupported) {
                markPlayerError()
                return
              }
              const deviceMemoryGb = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || 0
              const memoryProfile = playbackMemoryProfile(false, deviceMemoryGb)
              const fragmentCache = createFragmentCache(
                HlsConstructor,
                () => hls.latestLevelDetails?.live === false,
                memoryProfile.fragmentCacheBytes,
              )
              const startupQuality = readStartupQuality(url)
              const hls: Hls = new HlsConstructor({
                ...hlsPlaybackConfig(false, deviceMemoryGb, {
                  abrUpFactor: abrUpFactorExperiment(window.location.search),
                }),
                fLoader: fragmentCache.Loader,
                // 起播由本地清晰度记忆接管：清单解析后先定档，再显式开始加载。
                autoStartLoad: false,
              })
              artHls = hls
              art.hls = hls
              hls.on(HlsConstructor.Events.DESTROYING, fragmentCache.clear)
              hls.on(HlsConstructor.Events.MEDIA_ATTACHED, () => {
                if (requestVersion === playerRequestVersion) hls.loadSource(url)
              })
              hls.on(HlsConstructor.Events.MANIFEST_PARSED, () => {
                if (requestVersion !== playerRequestVersion) return
                mountHlsQuality(player, hls, requestVersion, url)
                applyHlsTracks(player, hls, requestVersion, titleKey(detail.value?.title || display.value?.title || slug.value) || slug.value)
                const restoredQuality = startupQualitySession.apply(hls, url, startupQuality, player,
                  () => requestVersion === playerRequestVersion && artHls === hls)
                sampleQualityWindow(player, hls, requestVersion)
                hls.startLoad(resumeAt > 0 ? resumeAt : -1)
                // 自动记忆只在起播时提示一个起点；手动档是用户强偏好，起播后继续保持锁定。
                if (restoredQuality?.mode === 'manual') hls.nextLevel = restoredQuality.index
              })
              const refreshDynamicTracks = () => {
                if (requestVersion !== playerRequestVersion || artHls !== hls) return
                applyHlsTracks(
                  player,
                  hls,
                  requestVersion,
                  titleKey(detail.value?.title || display.value?.title || slug.value) || slug.value,
                  false,
                )
              }
              hls.on(HlsConstructor.Events.AUDIO_TRACKS_UPDATED, refreshDynamicTracks)
              hls.on(HlsConstructor.Events.SUBTITLE_TRACKS_UPDATED, refreshDynamicTracks)
              // 档位切换时立即采样：瞬时提示不必等到下一次 timeupdate。
              hls.on(HlsConstructor.Events.LEVEL_SWITCHED, () => {
                if (requestVersion !== playerRequestVersion) return
                notePresentationChange(player)
                sampleQualityWindow(player, hls, requestVersion)
              })
              hls.on(HlsConstructor.Events.FRAG_BUFFERED, (_event, data) => {
                if (requestVersion === playerRequestVersion) startupQualitySession.confirm(data.frag.level)
              })
              hls.on(HlsConstructor.Events.ERROR, (_event, data) => {
                if (!data.fatal || requestVersion !== playerRequestVersion) return
                playbackDiagnostics.recordError('hls', data.details || data.reason || 'HLS 致命错误', data.type)
                // 记忆档位致命失败时作废记录，下次起播回到低档起步。
                startupQualitySession.invalidate()
                if (data.type === HlsConstructor.ErrorTypes.NETWORK_ERROR) {
                  // 每次稳定播放后恢复一次额度；连续故障仍交给备用线路，避免无限空转。
                  if (recoveryBudget.attempt('network')) {
                    hls.startLoad()
                  } else {
                    markPlayerError('当前线路网络异常，已尝试切换备用线路')
                  }
                } else if (data.type === HlsConstructor.ErrorTypes.MEDIA_ERROR) {
                  if (recoveryBudget.attempt('media')) {
                    hls.recoverMediaError()
                  } else {
                    markPlayerError('当前线路解码异常，已尝试切换备用线路')
                  }
                } else {
                  markPlayerError('当前线路不可用，已尝试切换备用线路')
                }
              })
              hls.attachMedia(video)
              installHlsSeekControl(video, hls)
            },
          }
        : isDashSource
          ? {
              mpd(video, url, art) {
                if (requestVersion !== playerRequestVersion) return
                if (!DashModuleValue?.MediaPlayer) {
                  markPlayerError()
                  return
                }
                const dash = DashModuleValue.MediaPlayer().create()
                artDash = dash
                const dashArt = art as Artplayer & { dash?: MediaPlayerClass }
                dashArt.dash = dash
                const dashEvents = DashModuleValue.MediaPlayer.events
                const scope = titleKey(detail.value?.title || display.value?.title || slug.value) || slug.value
                dash.on(dashEvents.STREAM_INITIALIZED, () => {
                  if (requestVersion === playerRequestVersion && artDash === dash) {
                    applyDashTracks(player, dash, requestVersion, scope)
                  }
                })
                const refreshTracks = () => {
                  if (requestVersion === playerRequestVersion && artDash === dash) {
                    applyDashTracks(player, dash, requestVersion, scope, false)
                  }
                }
                dash.on(dashEvents.TEXT_TRACKS_ADDED, refreshTracks)
                dash.on(dashEvents.STREAM_UPDATED, refreshTracks)
                dash.on(DashModuleValue.MediaPlayer.events.ERROR, () => {
                  if (requestVersion === playerRequestVersion) {
                    playbackDiagnostics.recordError('dash', 'DASH 播放失败')
                    markPlayerError('当前 DASH 线路不可用，已尝试切换备用线路')
                  }
                })
                dash.initialize(video, url, pendingPlaybackResume?.shouldPlay ?? isExternalPreview.value)
              },
            }
          : {},
    }, () => {
      // ArtPlayer 构造完成不代表清单已经可用，加载状态由媒体事件和超时统一判断。
    })
    artPlayer = player
    const diagnosticsHost = window as typeof window & {
      __sanyePlayerDiagnosticsV1?: () => unknown
      __sanyeMediaCapabilities?: () => Promise<unknown>
    }
    diagnosticsHost.__sanyePlayerDiagnosticsV1 = () => playbackDiagnostics.snapshot({
      platform: 'pc',
      route: isHlsSource ? 'hls' : isDashSource ? 'dash' : 'progressive',
      media: {
        container: isHlsSource ? 'hls' : isDashSource ? 'dash' : 'progressive',
        width: player.video.videoWidth || undefined,
        height: player.video.videoHeight || undefined,
      },
      quality: {
        windows: qualityWindows.history,
        latest: qualityWindows.latest,
      },
      enhancement: {
        requestedProfile: anime4KProfile.value,
        targetFps: interpolationTarget.value,
        stats: interpolationStats,
      },
      network: {
        abrUpFactor: abrUpFactorExperiment(window.location.search),
        bandwidthBps: artHls?.bandwidthEstimate,
        hlsLevel: artHls?.currentLevel,
      },
      storage: safeStorageSnapshot([
        'sanye:player:',
        'sanye:danmaku:',
        'sanye:subscription',
        'sanye:external:',
      ]),
      device: {
        userAgent: navigator.userAgent,
        hardwareConcurrency: navigator.hardwareConcurrency,
        deviceMemoryGb: Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) || null,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        devicePixelRatio: window.devicePixelRatio,
      },
    })
    diagnosticsHost.__sanyeMediaCapabilities = () => probeMediaCapabilities(
      player.video,
      mediaCapabilityInputs,
      (navigator as Navigator & { mediaCapabilities?: MediaCapabilities }).mediaCapabilities,
    )
    installPresentationChangeStability(player)
    subtitleOverlay = installSubtitleOverlay(player.video, player.template.$player)
    danmakuOverlay?.destroy()
    danmakuOverlay = installDanmaku(player.video, player.template.$player)
    danmakuAddress.value = readDanmakuAddress(playbackKey.value)
    danmakuStatus.value = ''
    if (danmakuAddress.value) void loadDanmaku()
    updateLocalSubtitleControl(player)
    // 诊断通道：把按窗口汇总的画质记录（VQ-30）挂到播放器实例上，供自证与自动化读取，不进入界面。
    const diagnostics = player as Artplayer & { sanyeQualityWindows?: readonly QualityWindow[] }
    diagnostics.sanyeQualityWindows = qualityWindows.history
    seekPlaybackIntent = installSeekControl(player)
    installPlaybackControl(player)
    installRealtimeProgress(player)
    const canStartBundled = isExternalPreview.value && bundledLinePool.value.length > 0
    const startupStillWaiting = () => requestVersion === playerRequestVersion && playerLoading.value
      && player.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
    mediaLoadTimer = window.setTimeout(() => {
      if (!startupStillWaiting()) return
      const current = artHls?.inFlightFragments.main
      const stats = current?.frag?.stats
      // 已收到分片数据时多等一次。存在随包线路时仍可提前接管。
      if (!canStartBundled && current?.state === 'FRAG_LOADING' && stats && stats.loaded > 0 && !stats.aborted) {
        mediaLoadTimer = window.setTimeout(() => {
          if (startupStillWaiting()) markPlayerError()
        }, HLS_STARTUP_TRANSFER_GRACE_MS)
        return
      }
      markPlayerError()
    }, canStartBundled ? EXTERNAL_PREVIEW_STARTUP_TIMEOUT_MS : PLAYER_STARTUP_TIMEOUT_MS)
    updateAnime4KControl(player)
    let hasAppliedInitialResume = false
    player.video.addEventListener('loadedmetadata', () => {
      if (requestVersion !== playerRequestVersion || hasAppliedInitialResume) return
      hasAppliedInitialResume = true
      const resume = pendingPlaybackResume
      pendingPlaybackResume = null
      player.video.playbackRate = resume?.rate ?? readPlaybackPreferences().rate
      if (resume) {
        player.video.volume = resume.volume
        player.video.muted = resume.muted
        const canResume = resume.currentTime > 0
          && (!Number.isFinite(player.video.duration) || resume.currentTime < player.video.duration - 1)
        if (canResume) {
          mountedProgress?.markResume(resume.currentTime)
          player.video.currentTime = resume.currentTime
        }
        mountedProgress?.applyInitial(player.video)
        if (resume.shouldPlay) void player.video.play().catch(() => undefined)
        else player.video.pause()
        return
      }
      if (detail.value && !isExternalPreview.value) {
        const progress = readEpisodeProgress(detail.value.id, episode.id)
        if (progress > 0 && progress < player.video.duration - 5) {
          mountedProgress?.markResume(progress)
          player.video.currentTime = progress
          player.notice.show = `已恢复到 ${Math.floor(progress / 60)}:${String(Math.floor(progress % 60)).padStart(2, '0')}`
        }
      }
      mountedProgress?.applyInitial(player.video)
    })
    player.video.addEventListener('loadeddata', () => {
      if (requestVersion !== playerRequestVersion) return
      mountedProgress?.applyInitial(player.video)
      markPlayerLoaded()
      startupQualitySession.confirm()
      selectedPlaybackUrl.value = source
      clearPlayerMediaPendingSoon(player, requestVersion)
      if (pendingPlaybackNotice) {
        player.notice.show = pendingPlaybackNotice
        pendingPlaybackNotice = ''
      }
      if (!player.video.paused && (anime4KEnabled.value || interpolationEnabled.value) && !anime4KSession
        && anime4KState.value !== 'starting') void applyAnime4K(player, requestVersion)
      if (!player.video.paused) scheduleStallRecovery(player, requestVersion)
    })
    player.video.addEventListener('play', () => {
      if (requestVersion === playerRequestVersion) playbackEnded.value = false
    })
    let successfulPlayback = false
    for (const event of ['timeupdate', 'pause', 'seeked', 'volumechange', 'ratechange']) {
      player.video.addEventListener(event, () => {
        const video = player.video
        if (requestVersion !== playerRequestVersion || video.readyState < 2 || video.seeking) return
        lastPlaybackState = { currentTime: video.currentTime, shouldPlay: !video.paused && !video.ended, volume: video.volume, muted: video.muted, rate: video.playbackRate }
      })
    }
    player.video.addEventListener('timeupdate', () => {
      if (requestVersion !== playerRequestVersion || successfulPlayback || player.video.currentTime < 2 || player.video.readyState < 2) return
      successfulPlayback = true
      recordPlaybackRoute(playbackKey.value, source, true)
      // 当前集真正出画并推进后才预热邻集，避免清单请求与首个视频分片争抢连接。
      prefetchNeighborEpisodes(episodes.value, episode)
    })
    player.video.addEventListener('timeupdate', () => {
      if (requestVersion !== playerRequestVersion || player.video.seeking) return
      recoveryBudget.noteProgress(player.video.currentTime, performance.now())
      if (player.video.currentTime > lastAdvancingTime + 0.25) {
        lastAdvancingTime = player.video.currentTime
        stalledReconnects = 0
        clearBufferingNotice()
        clearStallRecovery()
        if (!player.video.paused && !player.video.ended) scheduleStallRecovery(player, requestVersion)
      }
    })
    // 只在实际播放档位发生变化时更新记忆：既记录升档后的真实档位，也不把带宽回落写成长期偏好。
    let recordedQualityLevel = -1
    player.video.addEventListener('timeupdate', () => {
      const hls = artHls
      if (!hls || requestVersion !== playerRequestVersion || player.video.currentTime < 1 || player.video.readyState < 2) return
      const levelIndex = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel
      if (levelIndex === recordedQualityLevel) return
      if (startupQualitySession.record(hls, source, levelIndex)) recordedQualityLevel = levelIndex
    })
    // 播放期持续采样清晰度档位：跨窗口边界时汇总画质窗口并说明非最高档原因（VQ-30）。
    player.video.addEventListener('timeupdate', () => {
      const hls = artHls
      if (!hls || requestVersion !== playerRequestVersion || player.video.paused) return
      sampleQualityWindow(player, hls, requestVersion)
    })
    player.video.addEventListener('volumechange', () => {
      if (requestVersion === playerRequestVersion) savePlaybackPreferences({ volume: player.video.volume })
    })
    player.video.addEventListener('ratechange', () => {
      if (requestVersion === playerRequestVersion) savePlaybackPreferences({ rate: player.video.playbackRate })
    })
    player.video.addEventListener('seeking', () => {
      if (requestVersion !== playerRequestVersion) return
      clearBufferingNotice()
      clearStallRecovery()
      setPlayerMediaPending(player, true)
      scheduleBufferingNotice(player, requestVersion, 'seek')
    })
    player.video.addEventListener('seeked', () => {
      if (requestVersion === playerRequestVersion) {
        clearBufferingNotice()
        if (!Number.isFinite(player.video.duration) || player.video.currentTime < player.video.duration - 1) {
          playbackEnded.value = false
        }
        lastAdvancingTime = player.video.currentTime
        stalledReconnects = 0
        clearStallRecovery()
        if (!player.video.paused) scheduleStallRecovery(player, requestVersion)
        clearPlayerMediaPendingSoon(player, requestVersion)
      }
    })
    player.video.addEventListener('waiting', () => {
      if (requestVersion === playerRequestVersion) {
        // 补间层已接管呈现时不得露出原视频：画布比媒体元素晚一个插值延迟（约 150ms），
        // 露出原视频会让画面向前跳一个延迟、恢复后再跳回来。持续中断由渲染 Worker 在
        // 内容停止推进 800ms 后整层回退，届时这里看到的补间层已自行收起。
        if (!isInterpolationLayerActive(player)) setPlayerMediaPending(player, true)
        scheduleBufferingNotice(player, requestVersion)
        scheduleStallRecovery(player, requestVersion)
        qualityObservability?.noteWaiting()
      }
    })
    player.video.addEventListener('stalled', () => {
      if (requestVersion === playerRequestVersion) {
        scheduleBufferingNotice(player, requestVersion)
        scheduleStallRecovery(player, requestVersion)
      }
    })
    player.video.addEventListener('pause', () => {
      if (requestVersion === playerRequestVersion) {
        if (!player.video.seeking) clearBufferingNotice()
        clearStallRecovery()
      }
    })
    player.video.addEventListener('canplay', () => {
      if (requestVersion === playerRequestVersion) {
        clearBufferingNotice()
        clearPlayerMediaPendingSoon(player, requestVersion)
      }
    })
    player.video.addEventListener('playing', () => {
      if (requestVersion === playerRequestVersion) {
        clearBufferingNotice()
        if ((anime4KEnabled.value || interpolationEnabled.value) && !anime4KSession
          && anime4KState.value !== 'starting') void applyAnime4K(player, requestVersion)
        clearPlayerMediaPendingSoon(player, requestVersion)
        if (player.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) scheduleStallRecovery(player, requestVersion)
      }
    })
    player.video.addEventListener('ended', () => {
      if (requestVersion !== playerRequestVersion) return
      clearBufferingNotice()
      clearStallRecovery()
      playbackEnded.value = true
      scheduleAutoNext()
    })
    if (detail.value) {
      const animeId = detail.value.id
      const externalEntry = isExternalPreview.value ? {
        key: currentExternalWatchKey(), sourceUrl: previewSourceUrl.value,
        previewSourceUrl: acceptedPreviewSourceUrl.value,
        alternativeSourceUrls: [...new Set([previewSourceUrl.value, ...[route.query.alternatives].flat()]
          .filter((source): source is string => typeof source === 'string' && /^https:\/\//i.test(source)))].slice(0, 4),
        subscriptionUrl: isSubscriptionPreview.value ? String(route.query.subscription) : undefined,
        sourceIndex: isSubscriptionPreview.value ? currentSubscriptionSourceIndex() : undefined,
        aggregate: route.query.aggregate === 'saved' || undefined,
        generation: route.query.aggregate === 'saved' ? String(route.query.generation) : undefined,
        title: detail.value.title, coverUrl: display.value?.cover,
        episodeId: episode.id, episodeSourceUrl: episode.sourcePageUrl, episodeTitle: episode.title,
      } : null
      let lastProgressWriteAt = 0
      let explicitlyAtStart = false
      const persistProgress = (force = false) => {
        // 换线重建或加载失败时的空媒体状态，不能覆盖已经保存的续播位置。
        if (player.video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
          || !Number.isFinite(player.video.currentTime) || (player.video.currentTime < 1 && (!force || !explicitlyAtStart))) return
        const now = Date.now()
        if (!force && now - lastProgressWriteAt < PROGRESS_WRITE_INTERVAL_MS) return
        if (externalEntry) {
          saveExternalWatchHistory({ ...externalEntry,
            positionSeconds: Math.max(0, Math.floor(player.video.currentTime)),
            durationSeconds: Number.isFinite(player.video.duration) ? Math.max(0, Math.floor(player.video.duration)) : 0,
            completed: player.video.ended || (Number.isFinite(player.video.duration) && player.video.duration - player.video.currentTime < 5),
            updatedAt: now,
          }, historySessionStartedAt)
          lastProgressWriteAt = now
          return
        }
        if (mountedProgress?.persist(player.video)) lastProgressWriteAt = now
      }
      const handleTimeUpdate = () => persistProgress()
      const handleProgressBoundary = () => persistProgress(true)
      const handleSeeked = () => {
        explicitlyAtStart = player.video.currentTime < 1
        persistProgress(true)
      }
      player.video.addEventListener('timeupdate', handleTimeUpdate)
      player.video.addEventListener('seeked', handleSeeked)
      player.video.addEventListener('pause', handleProgressBoundary)
      player.video.addEventListener('ended', handleProgressBoundary)
      window.addEventListener('pagehide', handleProgressBoundary)
      flushPlayerProgress = handleProgressBoundary
      removePlayerProgressListeners = () => {
        player.video.removeEventListener('timeupdate', handleTimeUpdate)
        player.video.removeEventListener('seeked', handleSeeked)
        player.video.removeEventListener('pause', handleProgressBoundary)
        player.video.removeEventListener('ended', handleProgressBoundary)
        window.removeEventListener('pagehide', handleProgressBoundary)
      }
    }
    player.video.addEventListener('error', () => {
      if (requestVersion === playerRequestVersion) markPlayerError('当前线路播放失败，已尝试切换备用线路')
    })
  } catch {
    if (requestVersion === playerRequestVersion) markPlayerError('播放器加载失败，已尝试切换备用线路')
  }
}

function clearMediaStartupTimers() {
  window.clearTimeout(mediaLoadTimer)
  window.clearTimeout(mediaLoadNoticeTimer)
  mediaLoadTimer = 0
  mediaLoadNoticeTimer = 0
  slowPlayerStartup.value = false
}

/** 媒体加载成功时清理当前错误状态。 */
function markPlayerLoaded() {
  clearMediaStartupTimers()
  playerLoading.value = false
  playerError.value = false
  clearBufferingNotice()
}

/** 媒体元素报告错误时显示统一的播放器失败状态。 */
function markPlayerError(notice = '') {
  playbackDiagnostics.recordError('player', notice || '媒体播放失败', playerError.value ? 'E_PLAYER_RETRY' : 'E_PLAYER')
  if (!pendingPlaybackResume) rememberPlaybackPosition()
  recordPlaybackRoute(playbackKey.value, activePlaybackUrl.value, false)
  clearMediaStartupTimers()
  clearStallRecovery()
  clearBufferingNotice()
  if (advancePlaybackOption(notice)) return
  // 外站线路全部不通时改用随包线路：不显示失败态，保持加载态继续播放。
  if (isExternalPreview.value && switchToBundledLine()) return
  playerLoading.value = false
  playerError.value = true
}

function clearStallRecovery() {
  if (!stallRecoveryTimer) return
  window.clearTimeout(stallRecoveryTimer)
  stallRecoveryTimer = 0
}

/** 首帧之后的缓冲提示延迟出现，过滤切集和瞬时抖动造成的闪烁。 */
function clearBufferingNotice() {
  if (bufferingNoticeTimer) window.clearTimeout(bufferingNoticeTimer)
  if (seekRetryTimer) window.clearTimeout(seekRetryTimer)
  bufferingNoticeTimer = 0
  seekRetryTimer = 0
  seekRetryAvailable.value = false
  playerWait.value = null
}

function scheduleBufferingNotice(player: Artplayer, requestVersion: number, reason: 'seek' | 'buffering' = 'buffering') {
  const video = player.video
  if (bufferingNoticeTimer || requestVersion !== playerRequestVersion || document.hidden
    || (reason === 'buffering' && (video.paused || video.seeking || video.currentTime <= 0.1))) return
  const stalledAt = video.currentTime
  bufferingNoticeTimer = window.setTimeout(() => {
    bufferingNoticeTimer = 0
    if (requestVersion !== playerRequestVersion || video !== artPlayer?.video || video.ended || document.hidden) return
    if (reason === 'seek' ? video.seeking : !video.paused && !video.seeking && video.currentTime <= stalledAt + 0.05) {
      playerWait.value = reason
      if (reason === 'seek') {
        seekRetryTimer = window.setTimeout(() => {
          seekRetryTimer = 0
          if (requestVersion === playerRequestVersion && video === artPlayer?.video && video.seeking && !video.ended) {
            seekRetryAvailable.value = true
          }
        }, PLAYER_SEEK_RETRY_MS - PLAYER_BUFFERING_NOTICE_MS)
      }
    }
  }, PLAYER_BUFFERING_NOTICE_MS)
}

/** 播放时间持续不前进时换线；没有备用线路则有限重连，并给出失败出口。 */
function scheduleStallRecovery(player: Artplayer, requestVersion: number) {
  // 首帧前由起播超时负责，避免 waiting 抢先取消仍在下载的首个分片。
  if (stallRecoveryTimer || playerLoading.value || playerError.value) return
  const stalledAt = player.video.currentTime
  stallRecoveryTimer = window.setTimeout(() => {
    stallRecoveryTimer = 0
    const video = player.video
    if (requestVersion !== playerRequestVersion || document.hidden || video.paused || video.ended || video.seeking
      || video.currentTime > stalledAt + 0.25) return
    if (advancePlaybackOption('当前线路持续缓冲，已自动切换备用线路')) return
    if (stalledReconnects >= 1) {
      markPlayerError('当前线路持续缓冲，已尝试切换备用线路')
      return
    }
    stalledReconnects += 1
    if (artHls) {
      artHls.startLoad(video.currentTime)
    } else {
      const resumeAt = video.currentTime
      video.addEventListener('loadedmetadata', () => {
        if (requestVersion !== playerRequestVersion) return
        if (resumeAt > 0) video.currentTime = resumeAt
        void video.play().catch(() => {})
      }, { once: true })
      video.load()
    }
    player.notice.show = '网络较慢，正在重试…'
    scheduleStallRecovery(player, requestVersion)
  }, PLAYER_STALL_RECOVERY_MS)
}

/** seek 或缓冲期间临时露出原视频，避免增强 canvas 尚未绘制时出现黑屏。 */
function setPlayerMediaPending(player: Artplayer, pending: boolean) {
  player.video.closest('.art-video-player')?.classList.toggle('sanye-media-pending', pending)
}

/**
 * 补间层是否正在呈现画面。
 *
 * 该层比媒体元素晚一个插值延迟呈现，因此只要它在显示，就不允许用「临时露出原视频」的方式
 * 掩盖缓冲：那会让画面每次缓冲都前后跳一个延迟，比短暂保持最后一帧更明显。
 */
function isInterpolationLayerActive(player: Artplayer) {
  return Boolean(player.video.closest('.art-video-player')?.classList.contains('sanye-realtime-interpolation-active'))
}

/** seek 后的首张解码帧一到就恢复增强层；旧浏览器保留短延时回退。 */
function clearPlayerMediaPendingSoon(player: Artplayer, requestVersion: number) {
  clearPlayerMediaReveal()
  const video = player.video
  const revealVersion = ++mediaRevealVersion
  mediaRevealVideo = video
  const reveal = () => {
    if (revealVersion !== mediaRevealVersion || requestVersion !== playerRequestVersion
      || player.video !== video || video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
    clearPlayerMediaReveal()
    if (requestVersion === playerRequestVersion) setPlayerMediaPending(player, false)
  }
  if (video.requestVideoFrameCallback) mediaRevealFrameCallback = video.requestVideoFrameCallback(reveal)
  mediaRevealTimer = window.setTimeout(reveal, 120)
}

function clearPlayerMediaReveal() {
  mediaRevealVersion += 1
  if (mediaRevealTimer) window.clearTimeout(mediaRevealTimer)
  if (mediaRevealFrameCallback && mediaRevealVideo?.cancelVideoFrameCallback) {
    mediaRevealVideo.cancelVideoFrameCallback(mediaRevealFrameCallback)
  }
  mediaRevealTimer = 0
  mediaRevealFrameCallback = 0
  mediaRevealVideo = null
}

/** 手动重新加载当前剧集视频。 */
function retryPlayer(event: MouseEvent, fromSeek = false) {
  if (document.activeElement === event.currentTarget) playerFrame.value?.focus({ preventScroll: true })
  playerError.value = false
  playbackEnded.value = false
  clearBufferingNotice()
  const resume = fromSeek ? rememberPlaybackPosition() : pendingPlaybackResume ?? rememberPlaybackPosition()
  if (!fromSeek && resume && isExternalPreview.value && resume.currentTime === 0) resume.shouldPlay = true
  attemptedRoutes.clear()
  if (isSubscriptionPreview.value && selectedEpisode.value?.sourcePageUrl) {
    // 临时媒体链接可能已过期；重试应重新解析当前来源页，而不是重复加载旧地址。
    selectedEpisode.value.playbackUrl = ''
    selectedPlaybackUrl.value = ''
    void resolveSelectedSubscriptionEpisode()
    return
  }
  void mountVideoPlayer()
}

/** 播完后重播当前集。 */
function restartPlayback() {
  cancelAutoNext()
  const player = artPlayer
  if (!player) return
  playbackEnded.value = false
  clearBufferingNotice()
  player.video.currentTime = 0
  void player.video.play().catch(() => undefined)
}

/** 从结束面板进入当前线路的下一集，并延续上一集音量、静音和倍速。 */
function playNextEpisode() {
  if (nextEpisode.value) selectEpisode(nextEpisode.value)
}

/** 选集或播放线路变化后重新挂载播放器，保证 ArtPlayer 地址和按钮同步。 */
watch([() => detail.value?.id, () => selectedEpisode.value?.id, activePlaybackUrl], () => {
  if (isSubscriptionPreview.value && !selectedEpisode.value?.playbackUrl) {
    destroyVideoPlayer()
    if (!subscriptionResolving.value) void resolveSelectedSubscriptionEpisode()
    return
  }
  void mountVideoPlayer()
}, { immediate: true, flush: 'post' })

/** 详情页离开时释放 HLS 网络连接和媒体资源。 */
onBeforeUnmount(() => {
  disposeAutoNext()
  subscriptionResolveVersion++
  playerRequestVersion += 1
  detailRequestController?.abort()
  episodesRequestController?.abort()
  destroyVideoPlayer()
  releaseProgressEpisode()
  const diagnosticsHost = window as typeof window & {
    __sanyePlayerDiagnosticsV1?: () => unknown
    __sanyeMediaCapabilities?: () => Promise<unknown>
  }
  delete diagnosticsHost.__sanyePlayerDiagnosticsV1
  delete diagnosticsHost.__sanyeMediaCapabilities
})

/** 登录后尽力记录观看历史，不让历史接口影响详情展示。 */
function recordHistory(animeId: number) {
  void favoriteApi.recordView(animeId).catch(() => undefined)
}

/** 切换收藏状态，登录用户同步服务端，匿名用户只更新页面状态。 */
async function toggleFavorite() {
  if (!detail.value || favoritePending.value) return
  const animeId = detail.value.id
  const target = !collected.value
  const requestVersion = ++favoriteStateVersion.value
  favoriteError.value = false
  favoritePending.value = true
  collected.value = target
  try {
    if (target) {
      await favoriteApi.add(animeId)
    } else {
      await favoriteApi.remove(animeId)
    }
  } catch {
    // 请求失败时只回滚本次操作，不能覆盖已经开始的新作品请求。
    if (requestVersion === favoriteStateVersion.value) {
      collected.value = !target
      favoriteError.value = true
    }
  } finally {
    if (requestVersion === favoriteStateVersion.value) {
      favoritePending.value = false
    }
  }
}

</script>

<template>
  <div class="page-stack anime-detail-page">

    <div v-if="loading && !display" class="detail-loading-state" role="status" aria-live="polite">
      <SanyeLoadingMark class="detail-loading-mark" :size="72" />
      <span class="detail-loading-copy">
        <strong>{{ isExternalPreview ? '正在加载作品' : '正在打开作品' }}</strong>
        <small>正在整理画面、选集与播放线路</small>
      </span>
      <span class="detail-loading-progress" role="progressbar" :aria-label="isExternalPreview ? '正在加载视频' : '正在加载作品详情'"><i></i></span>
    </div>

    <section v-if="display" class="anime-player-section" aria-label="剧集播放器">
      <div class="anime-player-heading">
        <div>
          <span class="eyebrow">{{ isExternalPreview ? '直接观看 · 站内播放器' : '授权来源播放' }}</span>
          <h3>{{ playerSectionTitle }}</h3>
          <small v-if="episodesUsingCache" class="player-cache-note">正在更新选集…</small>
        </div>
        <div class="anime-player-heading-actions">
          <button v-if="nextEpisode" class="text-button" type="button" @click="playNextEpisode">下一集 · {{ nextEpisode.title }} →</button>
          <a v-if="selectedEpisode" class="text-button" :href="selectedEpisode.sourcePageUrl" target="_blank" rel="noreferrer noopener">查看来源 →</a>
        </div>
      </div>
      <div v-if="episodesLoading" class="player-empty" aria-live="polite">正在加载选集…</div>
      <div v-else-if="episodesFailed" class="player-empty player-error" role="status">
        <span>选集加载失败。</span><button class="text-button" type="button" @click="void loadEpisodes(detail?.id ?? Number(slug))">重试</button>
      </div>
      <div v-else-if="!episodes.length" class="player-empty" role="status">这部作品暂时不能播放。</div>
      <template v-else>
        <div v-if="progressSyncState === 'conflict'" class="muted" role="status" aria-label="观看进度冲突">
          <span>其他设备或窗口有已保存的进度，读取后可继续同步。</span>
          <button type="button" class="secondary-button" :disabled="progressReloading" @click="reloadConflictingProgress">{{ progressReloading ? '正在读取…' : '读取并跳到最新进度' }}</button>
          <span v-if="progressReloadError">{{ progressReloadError }}</span>
        </div>
        <div v-else-if="progressSyncState === 'local' && !isExternalPreview" class="muted" role="status">
          观看进度暂时无法同步，当前进度仅保存在本机。
          <button type="button" class="secondary-button" :disabled="progressReloading" @click="reloadConflictingProgress">{{ progressReloading ? '正在读取…' : '重新读取同步进度' }}</button>
          <span v-if="progressReloadError">{{ progressReloadError }}</span>
        </div>
        <div ref="playerFrame" class="anime-player-frame" tabindex="-1" role="group" aria-label="视频播放器">
          <div
            v-if="isVideoElement"
            :key="`${selectedEpisode?.id ?? 'episode'}:${activePlaybackUrl}`"
            ref="playerContainer"
            class="artplayer-container"
            aria-label="ArtPlayer 视频播放器"
          ></div>
          <iframe
            v-else-if="isExternalFrame"
            :key="`${selectedEpisode?.id ?? 'episode'}:${activePlaybackUrl}`"
            class="external-player-frame"
            :src="activePlaybackUrl"
            :title="`${display?.title || '动漫'} 外部播放器`"
            allow="autoplay; fullscreen; picture-in-picture"
            allowfullscreen
            referrerpolicy="no-referrer"
          ></iframe>
          <div v-else class="player-external" role="status">
            <span>{{ subscriptionResolving ? '正在准备播放…' : subscriptionResolveError || '这集暂时不能在这里播放。' }}</span>
            <button v-if="isSubscriptionPreview && !subscriptionResolving" type="button" class="secondary-button" @click="resolveSelectedSubscriptionEpisode">重试播放</button>
            <a
              v-if="selectedEpisode"
              class="secondary-button"
              :href="selectedEpisode.sourcePageUrl"
              target="_blank"
              rel="noreferrer noopener"
            >
              打开来源页
            </a>
          </div>
          <div v-if="playerLoading && !playerError" class="player-loading-overlay">
            <div class="player-loading-cluster" role="status" aria-live="polite">
              <span class="player-loading-copy">
                <span class="player-loading-kicker">三叶动漫</span>
                <strong>{{ slowPlayerStartup ? '当前线路连接较慢' : playbackPhase }}</strong>
                <small>{{ selectedEpisode?.title ? `${selectedEpisode.title}，正在准备画面` : '正在准备画面' }}</small>
              </span>
            </div>
            <span class="player-loading-progress" role="progressbar" aria-label="正在加载视频"><i></i></span>
            <div v-if="slowPlayerStartup && playbackOptions.length > 1" class="player-error-actions">
              <button class="secondary-button" type="button" @click="openPlaybackSources">切换线路</button>
            </div>
          </div>
          <div v-if="playerWait && !playerLoading && !playerError && !playbackEnded" class="player-buffering-overlay">
            <span class="player-buffering-dot" aria-hidden="true"></span>
            <span role="status">{{ seekRetryAvailable ? '定位等待较久' : playerWait === 'seek' ? '正在跳转到所选进度…' : '网络较慢，正在缓冲…' }}</span>
            <button v-if="seekRetryAvailable" class="player-buffering-action" type="button" @click="retryPlayer($event, true)">重试定位</button>
            <button v-if="playbackOptions.length > 1" class="player-buffering-action" type="button" @click="openPlaybackSources">切换线路</button>
          </div>
          <div v-if="playbackEnded" class="anime-player-ended" role="status" aria-live="polite">
            <strong>{{ autoNextRemaining > 0 ? `${autoNextRemaining} 秒后播放下一集` : '本集播放结束' }}</strong>
            <div>
              <button v-if="autoNextRemaining > 0" class="secondary-button" type="button" @click="cancelAutoNext">取消自动连播</button>
              <button v-if="nextEpisode" class="primary-button" type="button" @click="playNextEpisode">下一集</button>
              <button class="secondary-button" type="button" @click="restartPlayback">重播</button>
            </div>
          </div>
          <div v-if="playerError" class="player-overlay" role="status">
            <span>播放失败，请重试或打开来源页。</span>
            <div class="player-error-actions">
              <button class="secondary-button" type="button" @click="retryPlayer">重新加载</button>
              <button v-if="playbackOptions.length > 1" class="text-button" type="button" @click="openPlaybackSources">切换线路</button>
              <button v-if="isExternalPreview" class="text-button" type="button" @click="void load()">重新读取详情</button>
              <RouterLink class="text-button" :to="searchReturn">返回搜索结果</RouterLink>
            </div>
          </div>
        </div>
        <label v-if="nextEpisode" class="text-button"><input type="checkbox" :checked="autoNextEnabled" @change="setAutoNext" /> 自动连播下一集</label>
        <details v-if="isVideoElement" class="anime-danmaku-panel">
          <summary>第三方只读弹幕<small>{{ danmakuStatus ? ` · ${danmakuStatus}` : '' }}</small></summary>
          <form @submit.prevent="loadDanmaku()">
            <label>弹幕数据 URL<input v-model="danmakuAddress" type="url" maxlength="4096" autocomplete="off" placeholder="https://…（Bilibili XML 或 DandanPlay JSON）" :disabled="danmakuBusy" /></label>
            <div>
              <button class="secondary-button" type="submit" :disabled="danmakuBusy || !danmakuAddress.trim()">{{ danmakuBusy ? '读取中…' : '载入弹幕' }}</button>
              <button class="text-button" type="button" :disabled="danmakuBusy" @click="clearDanmaku">关闭并清除</button>
            </div>
          </form>
          <p role="status">{{ danmakuStatus || '只从你填写的公网 HTTPS 数据端点读取，不发送、举报或执行远端脚本。' }}</p>
        </details>
        <details v-if="playbackOptions.length > 1" ref="playbackSources" class="anime-playback-sources">
          <summary>播放线路 · {{ playbackOptions.length }} 条 <small>当前：{{ activePlaybackLabel }}</small></summary>
          <div class="anime-playback-source-options" role="group" aria-label="播放线路">
            <button
              v-for="(option, index) in playbackOptions"
              :key="option.url"
              class="episode-button source-button"
              :class="{ active: option.url === activePlaybackUrl }"
              type="button"
              :aria-pressed="option.url === activePlaybackUrl"
              @click="selectPlaybackOption(option)"
            >
              {{ playbackSourceLabels[index] }}
            </button>
          </div>
        </details>
        <DesktopCastPanel
          v-if="desktopMode && activePlaybackUrl"
          :url="activePlaybackUrl"
          :mime-type="activePlaybackOption?.mimeType || (activePlaybackIsHls ? 'application/x-mpegURL' : activePlaybackIsDash ? 'application/dash+xml' : 'video/mp4')"
          :title="`${display?.title || 'sanye_anime'} ${selectedEpisode?.title || ''}`.trim()"
        />
        <div v-if="showEpisodeList && groupedEpisodeList" class="anime-episode-list episode-grouped-list" role="list" :aria-label="playbackListLabel">
          <div v-for="group in episodeLineGroups" :key="group.key" class="episode-group" role="group" :aria-label="group.label">
            <span class="episode-group-label">{{ group.label }}<small class="episode-group-count">{{ group.episodes.length }} 集</small></span>
            <div class="episode-group-buttons">
              <button
                v-for="(episode, index) in group.episodes"
                :key="episode.id"
                class="episode-button"
                :class="{ active: episode.id === selectedEpisode?.id }"
                type="button"
                :aria-pressed="episode.id === selectedEpisode?.id"
                @click="selectEpisode(episode)"
              >
                {{ playbackOptionLabel(episode, index) }}
              </button>
            </div>
          </div>
        </div>
        <div v-else-if="showEpisodeList" class="anime-episode-list" role="list" :aria-label="playbackListLabel">
          <button
            v-for="(episode, index) in episodes"
            :key="episode.id"
            class="episode-button"
            :class="{ active: episode.id === selectedEpisode?.id }"
            type="button"
            :aria-pressed="episode.id === selectedEpisode?.id"
            @click="selectEpisode(episode)"
          >
            {{ playbackOptionLabel(episode, index) }}
          </button>
        </div>
      </template>
    </section>

    <section v-if="display" class="anime-detail-hero">
      <div class="anime-detail-cover">
        <img :src="display.cover" :data-bundled-cover="bundledCover(display.title)" :alt="`${display.title} 动漫封面`" loading="eager" decoding="async" @error="handleCoverFallback" />
      </div>
      <div class="anime-detail-copy">
        <span class="eyebrow">作品详情</span>
        <h2>{{ display.title }}</h2>
        <p class="anime-detail-subtitle">{{ display.subtitle }}</p>
        <div class="anime-detail-tags">
          <span v-for="tag in display.tags" :key="tag">{{ tag }}</span>
          <span>{{ display.status }}</span>
        </div>
        <p class="anime-detail-description">{{ display.description }}</p>
        <div class="anime-detail-meta"><span>更新安排</span><strong>{{ display.update }}</strong></div>
        <p v-if="isDisplayOnly" class="detail-fallback-note">热门目录展示：当前仅提供作品资料与封面来源，不提供视频播放或下载。请通过合法授权的来源观看。</p>
        <p v-if="failed" class="detail-fallback-note">加载失败，当前为随包演示内容 · 目录快照 {{ new Date(catalogSnapshotAsOf).toLocaleDateString('zh-CN') }} · 非实时。</p>
        <div v-if="!isExternalPreview" class="anime-detail-actions">
          <RouterLink
            v-if="!desktopMode"
            class="primary-button"
            :to="
              detail
                ? `/ai?animeId=${detail.id}&animeTitle=${encodeURIComponent(detail.title)}`
                : `/ai?anime=${slug}`
            "
          >
            问 AI 关于这部作品
          </RouterLink>
          <button v-if="!isDisplayOnly" class="secondary-button" type="button" :disabled="!detail" :aria-disabled="favoritePending || undefined" :aria-pressed="collected" @click="toggleFavorite">
            {{ collected ? '已收藏' : '收藏作品' }}
          </button>
          <a v-else class="secondary-button" :href="local?.provenance.sourceUrl" target="_blank" rel="noreferrer noopener">查看来源资料</a>
        </div>
        <div v-else class="anime-detail-actions">
          <RouterLink class="secondary-button" :to="searchReturn">返回搜索结果</RouterLink>
        </div>
        <p v-if="favoriteError && !isExternalPreview" class="feed-error" role="status">收藏操作失败，请重试。</p>
      </div>
    </section>

    <section v-else-if="!loading" class="empty-state">
      <span class="empty-mark" aria-hidden="true">▣</span>
      <h3>{{ failed ? (isExternalPreview ? '暂时无法加载站内播放' : '网络异常，加载失败') : '作品不存在或已下架' }}</h3>
      <p>{{ failed ? (isExternalPreview ? previewError : '请检查网络后重试，或返回首页继续浏览。') : '返回首页继续发现其他作品。' }}</p>
      <template v-if="failed">
        <button v-if="externalHistoryUnavailable" class="primary-button" type="button" @click="void load(true)">从第一集开始</button>
        <button class="primary-button" type="button" @click="void load()">重试</button>
        <a v-if="isExternalPreview" class="secondary-button" :href="previewSourceUrl" target="_blank" rel="noreferrer noopener">打开来源页</a>
        <RouterLink class="text-button" to="/">返回首页 →</RouterLink>
      </template>
      <RouterLink v-else class="primary-button" to="/">返回首页 →</RouterLink>
    </section>

    <section v-if="display && !desktopMode" class="anime-detail-section">
      <div><span class="eyebrow">观看前先了解</span><h3>故事线索</h3></div>
      <p>打开 AI 助手可以继续询问角色关系、观看顺序和不剧透的剧情解释。</p>
    </section>

    <section v-if="display && display.characters.length" class="anime-detail-section content-section">
      <div><span class="eyebrow">主要登场</span><h3>角色</h3></div>
      <div class="detail-characters">
        <div v-for="character in display.characters" :key="character.name" class="detail-character">
          <strong>{{ character.name }}</strong>
          <small>{{ character.role }}</small>
        </div>
      </div>
    </section>

    <section v-if="display && display.schedule.length" class="anime-detail-section content-section">
      <div><span class="eyebrow">播出安排</span><h3>排期</h3></div>
      <ul class="detail-schedule">
        <li v-for="item in display.schedule" :key="item.episodeNo">
          <span>第 {{ item.episodeNo }} 集</span>
          <span>{{ item.airDate }}</span>
          <span>{{ item.status === 'AIRING' ? '播出中' : '待播出' }}</span>
        </li>
      </ul>
    </section>

    <section v-if="display && display.similar.length" class="anime-detail-section content-section">
      <div><span class="eyebrow">你可能也会喜欢</span><h3>相似作品</h3></div>
      <div class="detail-similar">
        <RouterLink v-for="item in display.similar" :key="item.id" class="detail-similar-card" :to="`/anime/${item.id}`">
          <img :src="item.cover" :data-bundled-cover="bundledCover(item.title)" :alt="`${item.title} 封面`" loading="lazy" decoding="async" @error="handleCoverFallback" />
          <div class="detail-similar-copy">
            <strong>{{ item.title }}</strong>
            <small>{{ item.score !== undefined ? `★ ${item.score}` : '相似推荐' }}</small>
            <span>查看</span>
          </div>
        </RouterLink>
      </div>
    </section>
  </div>
</template>
