import type Artplayer from 'artplayer'

/**
 * 进度条改为播放期动画帧更新：Artplayer 在构造播放器和挂载控件时读取该静态开关，
 * 必须早于 `new Artplayer(...)`，否则本次实例仍会退回媒体 timeupdate（约 4Hz）的更新节奏。
 */
export function useSmoothProgress(constructor: typeof Artplayer) {
  constructor.USE_RAF = true
}

/**
 * 用播放器自己的渲染节奏同步已播放进度。
 *
 * ArtPlayer 的静态开关只影响它内部的事件转发；在不同构建或媒体源下，
 * 仍可能退回浏览器低频 `timeupdate`。这里直接读取媒体时钟并写入控制栏，
 * 确保播放、变速和 HLS 都能在每个动画帧反映当前位置。
 */
export function installRealtimeProgress(player: Artplayer) {
  let frame = 0
  let lastPosition = Number.NaN
  let lastDuration = Number.NaN
  let lastEmitAt = Number.NEGATIVE_INFINITY
  let visibilityCheckedAt = Number.NEGATIVE_INFINITY
  let controlsHidden = false
  const hiddenIntervalMs = 250
  const visibilitySampleMs = 500
  const controlsHiddenNow = (now: number) => {
    if (now - visibilityCheckedAt < visibilitySampleMs) return controlsHidden
    visibilityCheckedAt = now
    try {
      const style = window.getComputedStyle(player.template.$controls)
      controlsHidden = style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0
    } catch {
      controlsHidden = false
    }
    return controlsHidden
  }
  const update = (force = false) => {
    frame = 0
    const video = player.video
    const duration = player.duration
    if (duration > 0 && Number.isFinite(video.currentTime)
      && (video.currentTime !== lastPosition || duration !== lastDuration)) {
      const now = typeof performance === 'undefined' ? Date.now() : performance.now()
      if (force || !controlsHiddenNow(now) || now - lastEmitAt >= hiddenIntervalMs) {
        player.emit('setBar', 'played', Math.max(0, Math.min(1, video.currentTime / duration)))
        lastPosition = video.currentTime
        lastDuration = duration
        lastEmitAt = now
      }
    }
    if (!video.paused && !video.ended && !document.hidden) {
      frame = window.requestAnimationFrame(() => update())
    }
  }
  const stop = () => {
    if (!frame) return
    window.cancelAnimationFrame(frame)
    frame = 0
  }
  const sync = () => {
    stop()
    update(true)
  }
  const onVisibilityChange = () => sync()
  const video = player.video
  for (const event of ['play', 'playing', 'loadedmetadata', 'durationchange', 'seeked', 'ratechange']) {
    video.addEventListener(event, sync)
  }
  for (const event of ['pause', 'ended']) video.addEventListener(event, sync)
  document.addEventListener('visibilitychange', onVisibilityChange)
  sync()
  player.once('destroy', () => {
    stop()
    for (const event of ['play', 'playing', 'loadedmetadata', 'durationchange', 'seeked', 'ratechange', 'pause', 'ended']) {
      video.removeEventListener(event, sync)
    }
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })
}

/** Keep Artplayer's built-in video click handling consistent across pointer types. */
export function installPlaybackControl(player: Artplayer) {
  const constructor = player.constructor as typeof Artplayer
  const previousSingle = constructor.MOBILE_CLICK_PLAY
  const previousDouble = constructor.MOBILE_DBCLICK_PLAY
  constructor.MOBILE_CLICK_PLAY = true
  constructor.MOBILE_DBCLICK_PLAY = false
  player.once('destroy', () => {
    constructor.MOBILE_CLICK_PLAY = previousSingle
    constructor.MOBILE_DBCLICK_PLAY = previousDouble
  })
}
