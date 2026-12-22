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
  const controls = player.template.$controls
  const container = player.template.$player
  container.classList.add('sanye-keyboard-controls')
  const previousSingle = constructor.MOBILE_CLICK_PLAY
  const previousDouble = constructor.MOBILE_DBCLICK_PLAY
  constructor.MOBILE_CLICK_PLAY = true
  constructor.MOBILE_DBCLICK_PLAY = false
  const fitSelector = (menu: HTMLElement) => {
    const anchor = menu.parentElement
    if (!anchor) return
    const frame = container.getBoundingClientRect()
    const button = anchor.getBoundingClientRect()
    const left = button.right - menu.offsetWidth
    const nextLeft = Math.max(frame.left + 4, Math.min(left, frame.right - menu.offsetWidth - 4))
    menu.style.setProperty('--sanye-selector-shift', `${nextLeft - left}px`)
    menu.style.setProperty('--sanye-selector-room', `${Math.max(0, button.top - frame.top - 4)}px`)
  }
  const updateControlLayout = () => {
    container.style.setProperty('--sanye-player-controls-height', `${controls.offsetHeight}px`)
    controls.querySelectorAll<HTMLElement>('.art-controls-right .art-selector-list').forEach(fitSelector)
  }
  const onSelectorEnter = (event: Event) => {
    if (!(event.target instanceof Element)) return
    const menu = event.target.closest('.art-controls-right .art-control-selector')?.querySelector<HTMLElement>('.art-selector-list')
    if (menu) fitSelector(menu)
  }
  const selectorNames = new Map([
    ['interpolation', '帧率'], ['anime4k', '画质增强'], ['localSubtitle', '本地字幕'],
    ['quality', '清晰度'], ['audioTrack', '音轨'], ['subtitleTrack', '字幕轨'],
  ])
  const basicNames = new Map([
    ['playAndPause', '播放'], ['volume', '静音'], ['setting', '播放设置'], ['screenshot', '截图'],
    ['pip', '画中画'], ['fullscreenWeb', '网页全屏'], ['fullscreen', '全屏'],
  ])
  const basicControls = [...basicNames].flatMap(([key, name]) => {
    const button = controls.querySelector<HTMLElement>(`.art-control-${key}`)
    if (!button) return []
    button.tabIndex = 0
    button.setAttribute('role', 'button')
    if (!button.hasAttribute('aria-label')) button.setAttribute('aria-label', name)
    return [button]
  })
  const playButton = controls.querySelector('.art-control-playAndPause')
  const syncPlayLabel = () => playButton?.setAttribute('aria-label', player.video.paused ? '播放' : '暂停')
  const volumeButton = controls.querySelector('.art-control-volume')
  const syncVolumeLabel = () => volumeButton?.setAttribute('aria-label', player.video.muted ? '取消静音' : '静音')
  syncPlayLabel()
  syncVolumeLabel()
  player.video.addEventListener('play', syncPlayLabel)
  player.video.addEventListener('pause', syncPlayLabel)
  player.video.addEventListener('volumechange', syncVolumeLabel)
  const selectorTriggers = () => [...controls.querySelectorAll<HTMLElement>('.art-controls-right .art-selector-value')]
  const syncSelectorButtons = () => {
    for (const trigger of selectorTriggers()) {
      const selector = trigger.parentElement
      if (!selector) continue
      const name = [...selectorNames].find(([key]) => selector.classList.contains(`art-control-${key}`))?.[1]
      if (!name) continue
      trigger.tabIndex = 0
      trigger.setAttribute('role', 'button')
      trigger.setAttribute('aria-label', name)
      if (!trigger.hasAttribute('aria-expanded')) trigger.setAttribute('aria-expanded', 'false')
      selector.querySelectorAll<HTMLElement>('.art-selector-item').forEach(item => {
        item.tabIndex = -1
        item.setAttribute('role', 'button')
      })
    }
  }
  const closeSelector = (trigger: HTMLElement, restoreFocus = false) => {
    trigger.parentElement?.classList.remove('sanye-selector-open')
    trigger.setAttribute('aria-expanded', 'false')
    if (restoreFocus) trigger.focus({ preventScroll: true })
  }
  const onSelectorKey = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement)) return
    const selector = event.target.closest('.art-control-selector')
    const trigger = selector?.querySelector<HTMLElement>('.art-selector-value[aria-expanded]')
    const list = selector?.querySelector<HTMLElement>('.art-selector-list')
    if (!selector || !trigger || !list) return
    const opened = trigger.getAttribute('aria-expanded') === 'true'
    const activate = event.key === 'Enter' || event.key === ' '
    const move = ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
    if (!(activate || move || (opened && event.key === 'Escape'))) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') { closeSelector(trigger, true); return }
    const items = [...list.querySelectorAll<HTMLElement>('.art-selector-item')]
    if (!items.length) return
    const index = items.indexOf(event.target)
    if (opened && activate && index >= 0) {
      const label = trigger.getAttribute('aria-label')
      closeSelector(trigger, true)
      items[index].click()
      // 选择画质或帧率时，Artplayer 可能同步重建该控件。
      queueMicrotask(() => {
        if (trigger.isConnected || document.activeElement !== document.body) return
        syncSelectorButtons()
        selectorTriggers().find(button => button.getAttribute('aria-label') === label)?.focus({ preventScroll: true })
      })
      return
    }
    if (opened && activate) { closeSelector(trigger); return }
    const selected = items.findIndex(item => item.classList.contains('art-current'))
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : index < 0 ? Math.max(0, selected)
        : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
    fitSelector(list)
    selector.classList.add('sanye-selector-open')
    trigger.setAttribute('aria-expanded', 'true')
    items[target]?.focus({ preventScroll: true })
    items[target]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const onBasicKey = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement) || !basicControls.includes(event.target)) return
    if (event.target === volumeButton && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault()
      event.stopPropagation()
      player.volume = Math.max(0, Math.min(1, player.volume + (event.key === 'ArrowUp' ? 0.05 : -0.05)))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      if (event.target === playButton) {
        if (player.video.paused) void player.play().catch(() => undefined)
        else player.pause()
      }
      else if (event.target === volumeButton) player.video.muted = !player.video.muted
      else {
        const button = event.target
        button.click()
        // 网页全屏会移动播放器节点，浏览器可能清掉按钮焦点。
        if (document.activeElement === document.body) button.focus({ preventScroll: true })
      }
    }
  }
  const onSelectorBlur = (event: FocusEvent) => {
    if (!(event.target instanceof HTMLElement)) return
    const selector = event.target.closest('.sanye-selector-open')
    const trigger = selector?.querySelector<HTMLElement>('.art-selector-value')
    if (trigger && !(event.relatedTarget instanceof Node && selector?.contains(event.relatedTarget))) closeSelector(trigger)
  }
  const selectorChanges = new MutationObserver(syncSelectorButtons)
  syncSelectorButtons()
  selectorChanges.observe(controls, { childList: true, subtree: true })
  const controlLayout = new ResizeObserver(updateControlLayout)
  updateControlLayout()
  controlLayout.observe(controls)
  controls.addEventListener('pointerover', onSelectorEnter)
  controls.addEventListener('focusin', onSelectorEnter)
  controls.addEventListener('keydown', onSelectorKey)
  controls.addEventListener('keydown', onBasicKey)
  controls.addEventListener('focusout', onSelectorBlur)
  player.once('destroy', () => {
    selectorChanges.disconnect()
    controlLayout.disconnect()
    controls.removeEventListener('pointerover', onSelectorEnter)
    controls.removeEventListener('focusin', onSelectorEnter)
    controls.removeEventListener('keydown', onSelectorKey)
    controls.removeEventListener('keydown', onBasicKey)
    controls.removeEventListener('focusout', onSelectorBlur)
    player.video.removeEventListener('play', syncPlayLabel)
    player.video.removeEventListener('pause', syncPlayLabel)
    player.video.removeEventListener('volumechange', syncVolumeLabel)
    constructor.MOBILE_CLICK_PLAY = previousSingle
    constructor.MOBILE_DBCLICK_PLAY = previousDouble
  })
}
