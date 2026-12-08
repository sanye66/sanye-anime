export interface DanmakuComment {
  id: string
  time: number
  text: string
  color: string
  mode: 'scroll' | 'top' | 'bottom'
}

const MAX_BYTES = 2 * 1024 * 1024
const MAX_COMMENTS = 20_000
export const MAX_DANMAKU_PER_FRAME = 12
export const MAX_VISIBLE_DANMAKU = 160

export function danmakuUrl(value: string): URL {
  let url: URL
  try { url = new URL(value) } catch { throw new Error('请输入完整的 HTTPS 弹幕数据地址') }
  const host = url.hostname.toLowerCase()
  const privateIpv4 = /^(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)
  if (value.length > 4096 || url.protocol !== 'https:' || url.username || url.password || url.hash
    || url.port && url.port !== '443' || host === 'localhost' || host.endsWith('.local')
    || privateIpv4 || host.startsWith('[') || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    throw new Error('弹幕地址必须是公网 HTTPS 数据端点')
  }
  return url
}

function text(value: unknown) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 240)
}

function color(value: unknown) {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 0 || number > 0xffffff) return '#ffffff'
  return `#${number.toString(16).padStart(6, '0')}`
}

function mode(value: unknown): DanmakuComment['mode'] {
  const number = Number(value)
  if (number === 4) return 'bottom'
  if (number === 5) return 'top'
  return 'scroll'
}

export function parseDanmaku(content: string): DanmakuComment[] {
  if (new TextEncoder().encode(content).byteLength > MAX_BYTES) throw new Error('弹幕数据超过 2 MiB')
  const source = content.replace(/^\uFEFF/, '').trim()
  if (!source) throw new Error('弹幕数据为空')
  const comments: DanmakuComment[] = []
  if (source.startsWith('<')) {
    const document = new DOMParser().parseFromString(source, 'text/xml')
    if (document.querySelector('parsererror')) throw new Error('弹幕 XML 格式无效')
    const entries = [...document.querySelectorAll('d')].slice(0, MAX_COMMENTS)
    entries.forEach((entry, index) => {
      const parts = (entry.getAttribute('p') || '').split(',')
      const seconds = Number(parts[0])
      const value = text(entry.textContent)
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 7 * 24 * 3600 || !value) return
      comments.push({ id: `${seconds.toFixed(3)}:${index}:${value.slice(0, 24)}`, time: seconds, text: value,
        color: color(parts[3]), mode: mode(parts[1]) })
    })
  } else {
    let parsed: unknown
    try { parsed = JSON.parse(source) } catch { throw new Error('弹幕 JSON 格式无效') }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('弹幕 JSON 根节点无效')
    const root = parsed as Record<string, unknown>
    const entries = Array.isArray(root.comments) ? root.comments : Array.isArray(root.danmaku) ? root.danmaku : []
    if (entries.length > MAX_COMMENTS) throw new Error('弹幕数量超过 20000 条')
    entries.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return
      const item = entry as Record<string, unknown>
      const parts = typeof item.p === 'string' ? item.p.split(',') : []
      const seconds = Number(item.time ?? parts[0])
      const value = text(item.text ?? item.m ?? item.content)
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 7 * 24 * 3600 || !value) return
      const colour = item.color ?? parts[2]
      comments.push({ id: `${seconds.toFixed(3)}:${index}:${value.slice(0, 24)}`, time: seconds, text: value,
        color: color(colour), mode: mode(item.mode ?? parts[1]) })
    })
  }
  if (!comments.length) throw new Error('弹幕数据没有可显示评论')
  comments.sort((left, right) => left.time - right.time)
  return comments
}

async function responseText(response: Response) {
  if (!response.ok) throw new Error(`弹幕服务返回 HTTP ${response.status}`)
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BYTES) throw new Error('弹幕数据超过 2 MiB')
  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) { void reader.cancel(); throw new Error('弹幕数据超过 2 MiB') }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

export interface DanmakuSession {
  load(url: string): Promise<number>
  clear(): void
  destroy(): void
}

/** 只读弹幕覆盖层：不执行远端 HTML/脚本，不发送评论，也不替代字幕轨道。 */
export function installDanmaku(video: HTMLVideoElement, host: HTMLElement): DanmakuSession {
  const layer = document.createElement('div')
  layer.className = 'sanye-danmaku-overlay'
  layer.setAttribute('aria-hidden', 'true')
  host.append(layer)
  let comments: DanmakuComment[] = []
  let cursor = 0
  let request: AbortController | undefined
  let frame = 0
  let lane = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  const clear = () => {
    request?.abort()
    request = undefined
    comments = []
    cursor = 0
    layer.replaceChildren()
    syncPlayback()
  }
  const seek = () => {
    const now = video.currentTime
    let low = 0, high = comments.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (comments[middle].time < now - 0.1) low = middle + 1
      else high = middle
    }
    cursor = low
    layer.replaceChildren()
  }
  const show = (comment: DanmakuComment, now: number): 'shown' | 'skipped' | 'wait' => {
    if (comment.time > now + 2) return 'wait'
    if (comment.time < now - 0.35 || layer.childElementCount >= MAX_VISIBLE_DANMAKU) return 'skipped'
    const item = document.createElement('span')
    item.className = `sanye-danmaku-item is-${comment.mode}`
    item.textContent = comment.text
    item.style.color = comment.color
    item.style.top = `${6 + (lane++ % 8) * 11}%`
    layer.append(item)
    if (comment.mode === 'scroll' && !reduced.matches) {
      const animation = item.animate([
        { transform: `translateX(${Math.max(0, host.clientWidth)}px)` },
        { transform: `translateX(-${item.offsetWidth + 24}px)` },
      ], { duration: Math.min(12_000, Math.max(5_000, comment.text.length * 180 + 4_000)), easing: 'linear' })
      animation.playbackRate = Math.max(0.25, video.playbackRate || 1)
      animation.finished.then(() => item.remove(), () => item.remove())
    } else {
      const animation = item.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }],
        { duration: reduced.matches ? 3500 : 4500 })
      animation.playbackRate = Math.max(0.25, video.playbackRate || 1)
      animation.finished.then(() => item.remove(), () => item.remove())
    }
    return 'shown'
  }
  const tick = () => {
    frame = 0
    if (!active()) return
    const now = video.currentTime
    let rendered = 0
    while (cursor < comments.length) {
      const result = show(comments[cursor], now)
      if (result === 'wait') break
      cursor++
      if (result === 'shown' && ++rendered >= MAX_DANMAKU_PER_FRAME) break
    }
    if (cursor < comments.length) frame = requestAnimationFrame(tick)
  }
  const onSeek = () => seek()
  const onRate = () => {
    for (const item of layer.children) {
      for (const animation of (item as HTMLElement).getAnimations()) animation.playbackRate = Math.max(0.25, video.playbackRate || 1)
    }
  }
  const active = () => comments.length > 0 && cursor < comments.length
    && !video.paused && !video.ended && !video.seeking && !document.hidden
  const syncPlayback = () => {
    const running = active()
    for (const item of layer.children) {
      for (const animation of (item as HTMLElement).getAnimations()) {
        if (running) animation.play()
        else animation.pause()
      }
    }
    if (!running) {
      cancelAnimationFrame(frame)
      frame = 0
      return
    }
    if (!frame) frame = requestAnimationFrame(tick)
  }
  const onSeeking = () => {
    onSeek()
    syncPlayback()
  }
  video.addEventListener('seeking', onSeeking)
  video.addEventListener('seeked', syncPlayback)
  video.addEventListener('play', syncPlayback)
  video.addEventListener('playing', syncPlayback)
  video.addEventListener('pause', syncPlayback)
  video.addEventListener('ended', syncPlayback)
  video.addEventListener('ratechange', onRate)
  document.addEventListener('visibilitychange', syncPlayback)
  syncPlayback()

  return {
    async load(value) {
      const url = danmakuUrl(value)
      const controller = new AbortController()
      const previous = request
      request = controller
      previous?.abort()
      const timeout = setTimeout(() => controller.abort(), 12_000)
      try {
        const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal })
        const parsed = parseDanmaku(await responseText(response))
        comments = parsed
        seek()
        syncPlayback()
        return parsed.length
      } catch (failure) {
        if (controller.signal.aborted) throw new Error('弹幕读取超时或已取消')
        throw failure instanceof Error ? failure : new Error('弹幕读取失败')
      } finally {
        clearTimeout(timeout)
        if (request === controller) request = undefined
      }
    },
    clear,
    destroy() {
      const controller = request
      request = undefined
      controller?.abort()
      cancelAnimationFrame(frame)
      video.removeEventListener('seeking', onSeeking)
      video.removeEventListener('seeked', syncPlayback)
      video.removeEventListener('play', syncPlayback)
      video.removeEventListener('playing', syncPlayback)
      video.removeEventListener('pause', syncPlayback)
      video.removeEventListener('ended', syncPlayback)
      video.removeEventListener('ratechange', onRate)
      document.removeEventListener('visibilitychange', syncPlayback)
      layer.remove()
    },
  }
}
