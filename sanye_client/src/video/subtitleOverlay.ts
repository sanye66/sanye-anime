export interface SubtitleOverlaySession {
  refresh(): void
  destroy(): void
}

interface TrackWithEvents {
  mode: TextTrackMode
  activeCues: TextTrackCueList | null
  addEventListener?: (type: string, listener: EventListener) => void
  removeEventListener?: (type: string, listener: EventListener) => void
}

function cueText(cue: TextTrackCue): string {
  const raw = 'text' in cue && typeof cue.text === 'string' ? cue.text : ''
  if (!raw) return ''
  const withoutMarkup = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  const decoder = document.createElement('textarea')
  decoder.innerHTML = withoutMarkup
  return decoder.value.trim()
}

/**
 * 增强画布覆盖视频时，浏览器原生字幕会随 `<video>` 一起透明。
 *
 * 这个覆盖层只在画质增强/补间实际接管画面时显示，平时完全隐藏；它只读取当前
 * `TextTrack.activeCues`，不修改轨道状态，也不接收指针事件。
 */
export function installSubtitleOverlay(video: HTMLVideoElement, host: HTMLElement): SubtitleOverlaySession {
  const overlay = document.createElement('div')
  overlay.className = 'sanye-subtitle-overlay'
  overlay.setAttribute('aria-hidden', 'true')
  host.append(overlay)

  const tracks = video.textTracks
  const boundTracks = new Set<TrackWithEvents>()
  let updateQueued = false
  let lastText = ''

  const update = () => {
    updateQueued = false
    const lines: string[] = []
    for (let index = 0; index < tracks.length; index += 1) {
      const track = tracks[index] as TrackWithEvents | undefined
      if (!track || track.mode === 'disabled') continue
      for (let cueIndex = 0; cueIndex < (track.activeCues?.length ?? 0); cueIndex += 1) {
        const cue = track.activeCues?.[cueIndex]
        if (!cue) continue
        const text = cueText(cue)
        if (text && !lines.includes(text)) lines.push(text)
      }
    }
    const nextText = lines.join('\n')
    if (nextText === lastText) return
    lastText = nextText
    overlay.textContent = nextText
  }

  const scheduleUpdate = () => {
    if (updateQueued) return
    updateQueued = true
    queueMicrotask(update)
  }

  const bindTrack = (track: TrackWithEvents | null | undefined) => {
    if (!track) return
    const target = track
    if (boundTracks.has(target)) return
    boundTracks.add(target)
    target.addEventListener?.('cuechange', scheduleUpdate)
  }

  const syncTracks = () => {
    const current = new Set<TrackWithEvents>()
    for (let index = 0; index < tracks.length; index += 1) {
      const track = tracks[index] as TrackWithEvents | undefined
      if (!track) continue
      current.add(track)
      bindTrack(track)
    }
    for (const track of boundTracks) {
      if (current.has(track)) continue
      track.removeEventListener?.('cuechange', scheduleUpdate)
      boundTracks.delete(track)
    }
    scheduleUpdate()
  }

  const onAddTrack = (event: Event) => bindTrack((event as TrackEvent).track as unknown as TrackWithEvents)
  const onRemoveTrack = (event: Event) => {
    const track = (event as TrackEvent).track as TrackWithEvents | null
    if (!track) return
    track.removeEventListener?.('cuechange', scheduleUpdate)
    boundTracks.delete(track)
    scheduleUpdate()
  }

  tracks.addEventListener?.('addtrack', onAddTrack)
  tracks.addEventListener?.('removetrack', onRemoveTrack)
  video.addEventListener('emptied', scheduleUpdate)
  video.addEventListener('timeupdate', scheduleUpdate)
  syncTracks()

  return {
    refresh: syncTracks,
    destroy() {
      for (const track of boundTracks) track.removeEventListener?.('cuechange', scheduleUpdate)
      boundTracks.clear()
      tracks.removeEventListener?.('addtrack', onAddTrack)
      tracks.removeEventListener?.('removetrack', onRemoveTrack)
      video.removeEventListener('emptied', scheduleUpdate)
      video.removeEventListener('timeupdate', scheduleUpdate)
      lastText = ''
      overlay.remove()
    },
  }
}
