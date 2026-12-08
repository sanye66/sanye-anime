import { ref } from 'vue'
import { readPlaybackPreferences, savePlaybackPreferences } from '@/video/playbackPreferences'

interface AutoNextPlaybackOptions {
  hasNextEpisode: () => boolean
  playNextEpisode: () => void
}

export function useAutoNextPlayback(options: AutoNextPlaybackOptions) {
  const playbackEnded = ref(false)
  const autoNextEnabled = ref(readPlaybackPreferences().autoNext)
  const autoNextRemaining = ref(0)
  let autoNextTimer = 0

  function cancelAutoNext() {
    if (autoNextTimer) window.clearTimeout(autoNextTimer)
    autoNextTimer = 0
    autoNextRemaining.value = 0
  }

  function scheduleAutoNext() {
    cancelAutoNext()
    if (!autoNextEnabled.value || !options.hasNextEpisode() || document.hidden || document.pictureInPictureElement) return
    autoNextRemaining.value = 5
    const tick = () => {
      if (document.hidden || document.pictureInPictureElement || !playbackEnded.value) {
        cancelAutoNext()
        return
      }
      autoNextRemaining.value--
      if (autoNextRemaining.value <= 0) {
        cancelAutoNext()
        options.playNextEpisode()
        return
      }
      autoNextTimer = window.setTimeout(tick, 1000)
    }
    autoNextTimer = window.setTimeout(tick, 1000)
  }

  function setAutoNext(event: Event) {
    autoNextEnabled.value = (event.target as HTMLInputElement).checked
    savePlaybackPreferences({ autoNext: autoNextEnabled.value })
    if (!autoNextEnabled.value) cancelAutoNext()
  }

  function cancelAutoNextWhenHidden() {
    if (document.hidden || document.pictureInPictureElement) cancelAutoNext()
  }

  function dispose() {
    cancelAutoNext()
    document.removeEventListener('visibilitychange', cancelAutoNextWhenHidden)
    document.removeEventListener('enterpictureinpicture', cancelAutoNextWhenHidden, true)
  }

  document.addEventListener('visibilitychange', cancelAutoNextWhenHidden)
  document.addEventListener('enterpictureinpicture', cancelAutoNextWhenHidden, true)

  return {
    playbackEnded,
    autoNextEnabled,
    autoNextRemaining,
    cancelAutoNext,
    scheduleAutoNext,
    setAutoNext,
    disposeAutoNext: dispose,
  }
}
