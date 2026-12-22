import { ref } from 'vue'
import { favoriteApi, isProgressConflict, type ContinueWatchingItem } from '@/api/favorite'
import type { AnimeEpisode } from '@/api/types'
import { clearEpisodeProgress, writeEpisodeProgress } from '@/video/playerCache'

interface PlaybackProgressSession {
  animeId: number
  episodeId: number
  cloud: ReturnType<typeof favoriteApi.openContinueWatching>
  current?: ContinueWatchingItem | null
  localInteraction: boolean
  initialApplied: boolean
  adoptedPosition?: number
}

interface ContinueWatchingOptions {
  currentVideo: () => HTMLVideoElement | undefined
  currentEpisode: () => AnimeEpisode | undefined
}

export function useContinueWatching({ currentVideo, currentEpisode }: ContinueWatchingOptions) {
  const progressSyncState = ref<'loading' | 'ready' | 'conflict' | 'local'>('loading')
  const progressReloading = ref(false)
  const progressReloadError = ref('')
  let activeSession: PlaybackProgressSession | undefined

  function adoptProgress(session: PlaybackProgressSession, video: HTMLVideoElement, current: ContinueWatchingItem | null) {
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : current?.durationSeconds ?? 0
    const saved = current?.positionSeconds ?? 0
    const position = current?.completed || duration > 0 && saved >= duration ? 0 : Math.max(0, saved)
    session.adoptedPosition = position
    video.currentTime = position
    const episode = currentEpisode()
    if (position < 1) clearEpisodeProgress(session.animeId, session.episodeId)
    else if (episode?.id === session.episodeId) writeEpisodeProgress(session.animeId, episode, video)
  }

  function applyInitialProgress(session: PlaybackProgressSession, video: HTMLVideoElement) {
    if (activeSession !== session || currentVideo() !== video || !session.current || session.initialApplied
      || progressSyncState.value !== 'ready' || video.readyState < HTMLMediaElement.HAVE_METADATA) return
    session.initialApplied = true
    if (session.localInteraction && Math.floor(video.currentTime) !== session.current.positionSeconds) {
      progressSyncState.value = 'conflict'
      return
    }
    adoptProgress(session, video, session.current)
  }

  async function reloadConflictingProgress() {
    const video = currentVideo()
    const session = activeSession
    if (!video || !session || progressReloading.value || video.readyState < HTMLMediaElement.HAVE_METADATA) return
    progressReloading.value = true
    progressReloadError.value = ''
    try {
      if (!session.cloud.isCurrentOwner()) session.cloud = favoriteApi.openContinueWatching(session.animeId, session.episodeId)
      const current = await session.cloud.read()
      const activeVideo = currentVideo()
      if (activeSession !== session || !activeVideo) return
      if (current || progressSyncState.value === 'conflict') adoptProgress(session, activeVideo, current)
      session.initialApplied = true
      progressSyncState.value = 'ready'
    } catch {
      if (activeSession === session) progressReloadError.value = '读取最新进度失败，请重试。'
    } finally {
      if (activeSession === session) progressReloading.value = false
    }
  }

  function persistProgress(session: PlaybackProgressSession, episode: AnimeEpisode, video: HTMLVideoElement) {
    if (activeSession !== session || progressReloading.value) return false
    if (!session.cloud.isCurrentOwner()) progressSyncState.value = 'local'
    if (progressSyncState.value === 'conflict') return false
    if (session.adoptedPosition !== undefined) {
      if (Math.floor(video.currentTime) === Math.floor(session.adoptedPosition)) return false
      session.adoptedPosition = undefined
    }
    session.localInteraction = true
    if (video.currentTime < 1) clearEpisodeProgress(session.animeId, episode.id)
    else writeEpisodeProgress(session.animeId, episode, video)
    if (progressSyncState.value === 'ready' && (!session.current || session.initialApplied)) {
      const cloud = session.cloud
      void cloud.save({
        episodeTitle: episode.title?.trim() || `第 ${episode.episodeNo} 集`,
        positionSeconds: Math.max(0, Math.floor(video.currentTime)),
        durationSeconds: Number.isFinite(video.duration) ? Math.max(0, Math.floor(video.duration)) : 0,
        completed: video.ended || (Number.isFinite(video.duration) && video.duration > 0 && video.duration - video.currentTime < 5),
      }).catch(error => {
        if (activeSession !== session || session.cloud !== cloud) return
        progressSyncState.value = isProgressConflict(error) ? 'conflict' : 'local'
      })
    }
    return true
  }

  function releaseProgressEpisode(flush?: () => void) {
    if (activeSession) flush?.()
    activeSession = undefined
  }

  /** 同集换线延用已有版本，换集或切换归属时重新读取。 */
  function openProgressEpisode(animeId: number | undefined, episode: AnimeEpisode) {
    if (animeId === undefined || activeSession?.animeId !== animeId
      || activeSession.episodeId !== episode.id || !activeSession.cloud.isCurrentOwner()) {
      activeSession = undefined
      progressSyncState.value = 'loading'
      progressReloading.value = false
      progressReloadError.value = ''
      if (animeId === undefined) return
      const session: PlaybackProgressSession = {
        animeId, episodeId: episode.id,
        cloud: favoriteApi.openContinueWatching(animeId, episode.id),
        localInteraction: false, initialApplied: false,
      }
      activeSession = session
      void session.cloud.read().then(current => {
        if (activeSession !== session) return
        session.current = current
        progressSyncState.value = 'ready'
        const video = currentVideo()
        if (video) applyInitialProgress(session, video)
      }).catch(() => {
        if (activeSession === session) progressSyncState.value = 'local'
      })
    }
    const session = activeSession
    return {
      markResume(position: number) { session.adoptedPosition = position },
      applyInitial(video: HTMLVideoElement) { applyInitialProgress(session, video) },
      persist(video: HTMLVideoElement) { return persistProgress(session, episode, video) },
    }
  }

  return {
    progressSyncState, progressReloading, progressReloadError,
    openProgressEpisode, releaseProgressEpisode, reloadConflictingProgress,
  }
}
