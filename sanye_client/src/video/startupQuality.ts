import type Artplayer from 'artplayer'
import type Hls from 'hls.js'
import {
  clearStartupQuality,
  matchStartupQualityIndex,
  qualityLadderSignature,
  saveStartupQuality,
  type StartupQualityRecord,
} from './playbackPreferences'

interface StartupQualityAttempt {
  source: string
  mode: StartupQualityRecord['mode']
  index: number
}

export function createStartupQualitySession(timeoutMs: number) {
  let timer = 0
  let attempt: StartupQualityAttempt | null = null
  let fallbackNote: { reason: string; level: number } | null = null

  function clearTimer() {
    if (!timer) return
    window.clearTimeout(timer)
    timer = 0
  }

  function abandon() {
    clearTimer()
    const current = attempt
    attempt = null
    return current
  }

  function confirm(level?: number) {
    const current = attempt
    if (!current || (level !== undefined && level !== current.index)) return
    clearTimer()
    attempt = null
  }

  function fallback(hls: Hls, player: Artplayer, isCurrent: () => boolean) {
    const current = abandon()
    if (!current || !isCurrent()) return
    clearStartupQuality(current.source, current.mode)
    fallbackNote = { reason: '记忆档位未出画，已回落低档', level: 0 }
    hls.startLevel = 0
    hls.stopLoad()
    hls.nextLoadLevel = 0
    hls.startLoad(Math.max(0, player.video.currentTime))
  }

  function invalidate() {
    const current = abandon()
    if (current) clearStartupQuality(current.source, current.mode)
  }

  function apply(
    hls: Hls,
    source: string,
    record: StartupQualityRecord | null,
    player: Artplayer,
    isCurrent: () => boolean,
  ) {
    abandon()
    if (!record) return
    const matched = matchStartupQualityIndex(hls.levels, record)
    const capped = hls.autoLevelCapping
    const index = capped >= 0 ? Math.min(matched, capped) : matched
    if (index < 0) return null
    hls.startLevel = index
    if (index === 0) return { index, mode: record.mode }
    attempt = { source, mode: record.mode, index }
    timer = window.setTimeout(() => fallback(hls, player, isCurrent), timeoutMs)
    return { index, mode: record.mode }
  }

  function record(hls: Hls, source: string, levelIndex: number) {
    const level = hls.levels[levelIndex]
    const height = Number(level?.height) || 0
    if (!level || height <= 0) return false
    saveStartupQuality(source, {
      ladder: qualityLadderSignature(hls.levels),
      mode: 'auto',
      index: levelIndex,
      height,
      bitrate: Number(level.bitrate) || 0,
    })
    return true
  }

  function reconcile(level: number | null) {
    if (fallbackNote && level !== fallbackNote.level) fallbackNote = null
  }

  function dispose() {
    abandon()
    fallbackNote = null
  }

  return {
    apply,
    confirm,
    invalidate,
    record,
    reconcile,
    dispose,
    fallbackReason: () => fallbackNote?.reason ?? '',
  }
}
