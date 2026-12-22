const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'
const detail = { id: 133, title: '连续播放验收', type: '电视动画', tags: [], characters: [], similar: [] }
const episodes = [
  { id: 101, episodeNo: 1, title: '第 1 集', playbackUrl: 'https://media.example.test/one.mp4', mimeType: 'video/mp4', sourcePageUrl: 'https://source.example.test/without-name/episode/1' },
  { id: 102, episodeNo: 2, title: '第 2 集', playbackUrl: 'https://media.example.test/two.mp4', mimeType: 'video/mp4', sourcePageUrl: 'https://source.example.test/without-name/episode/2' },
]

test('相邻集 HLS 清单预取去重，新的媒体目标取消旧请求并可在销毁时中止', async () => {
  const originalWindow = global.window
  const originalFetch = global.fetch
  const requests = []
  global.window = {
    location: { href: 'http://127.0.0.1:5173/anime/133' },
    setTimeout,
    clearTimeout,
  }
  global.fetch = (url, options) => new Promise((resolve, reject) => {
    const request = { url, signal: options.signal, resolve, reject }
    requests.push(request)
    options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
  })
  try {
    const {
      prefetchHlsManifest,
      cancelHlsManifestPrefetch,
    } = await import(pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/playerCache.ts')))
    const first = { ...episodes[0], playbackUrl: 'https://media.example.test/one.m3u8', mimeType: 'application/vnd.apple.mpegurl' }
    const second = { ...episodes[1], playbackUrl: 'https://media.example.test/two.m3u8', mimeType: 'application/vnd.apple.mpegurl' }

    prefetchHlsManifest(first)
    prefetchHlsManifest(first)
    assert.equal(requests.length, 1, '同一目标只保留一个在途请求')

    prefetchHlsManifest(second)
    assert.equal(requests.length, 2, '新目标应立即开始预取')
    assert.equal(requests[0].signal.aborted, true, '新目标必须取消旧目标')
    assert.equal(requests[1].signal.aborted, false)

    cancelHlsManifestPrefetch()
    assert.equal(requests[1].signal.aborted, true, '播放器销毁必须中止后台预取')
    await new Promise(resolve => setImmediate(resolve))
  } finally {
    global.window = originalWindow
    global.fetch = originalFetch
  }
})

test('HLS 清单预取遇到超限响应体立即取消读取', async () => {
  const originalWindow = global.window
  const originalFetch = global.fetch
  let resolveFetch
  let receivedBytes = 0
  let canceled = false
  let headerCanceled = false
  let cancelPrefetch = () => {}
  global.window = {
    location: { href: 'http://127.0.0.1:5173/anime/133' },
    setTimeout,
    clearTimeout,
  }
  global.fetch = () => new Promise(resolve => { resolveFetch = resolve })
  try {
    const {
      MAX_HLS_MANIFEST_PREFETCH_BYTES,
      prefetchHlsManifest,
      cancelHlsManifestPrefetch,
    } = await import(pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/playerCache.ts')))
    cancelPrefetch = cancelHlsManifestPrefetch
    const episode = { ...episodes[1], playbackUrl: 'https://media.example.test/large.m3u8', mimeType: 'application/vnd.apple.mpegurl' }
    prefetchHlsManifest(episode)
    resolveFetch({
      ok: true,
      headers: new Headers(),
      body: {
        getReader: () => ({
          read: async () => {
            receivedBytes += MAX_HLS_MANIFEST_PREFETCH_BYTES
            return { done: false, value: { byteLength: MAX_HLS_MANIFEST_PREFETCH_BYTES } }
          },
          cancel: async () => { canceled = true },
        }),
      },
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(receivedBytes, MAX_HLS_MANIFEST_PREFETCH_BYTES * 2, '累计超过上限时必须停止下一块读取')
    assert.equal(canceled, true, '超限后必须释放响应体')

    prefetchHlsManifest(episode)
    resolveFetch({
      ok: true,
      headers: new Headers({ 'content-length': String(MAX_HLS_MANIFEST_PREFETCH_BYTES + 1) }),
      body: { cancel: async () => { headerCanceled = true } },
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(headerCanceled, true, 'Content-Length 超限时必须在读取正文前取消')
  } finally {
    cancelPrefetch()
    await new Promise(resolve => setImmediate(resolve))
    global.window = originalWindow
    global.fetch = originalFetch
  }
})

test('媒体主机预热提示有界，切离播放器后不留过期连接节点', async () => {
  const originalWindow = global.window
  const originalDocument = global.document
  const children = []
  const makeLink = () => {
    const link = {
      rel: '', href: '', crossOrigin: '', dataset: {}, isConnected: false,
      remove() {
        this.isConnected = false
        const index = children.indexOf(this)
        if (index >= 0) children.splice(index, 1)
      },
    }
    return link
  }
  global.window = { location: { href: 'http://127.0.0.1:5173/anime/133' } }
  global.document = {
    head: {
      querySelector: () => null,
      appendChild(link) {
        link.isConnected = true
        children.push(link)
      },
    },
    createElement: makeLink,
  }
  try {
    const {
      MAX_WARM_MEDIA_ORIGINS,
      warmMediaSource,
      clearWarmMediaSources,
    } = await import(pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/playerCache.ts')))
    for (let index = 0; index <= MAX_WARM_MEDIA_ORIGINS; index++) {
      warmMediaSource(`https://media-${index}.example.test/video.m3u8`)
    }
    assert.equal(children.length, MAX_WARM_MEDIA_ORIGINS * 2, '媒体主机提示必须有界')
    assert.equal(children.some(link => link.href === 'https://media-0.example.test'), false, '最旧主机提示必须被移除')
    const beforeDuplicate = children.length
    warmMediaSource(`https://media-1.example.test/another.m3u8`)
    assert.equal(children.length, beforeDuplicate, '同源预热不得重复追加提示')

    clearWarmMediaSources()
    assert.equal(children.length, 0, '切离播放器必须清除全部提示')
  } finally {
    global.window = originalWindow
    global.document = originalDocument
  }
})

test('选集缓存限制最近有效作品，过期数据会被清除', async () => {
  const originalWindow = global.window
  const values = new Map()
  const store = {
    get length() { return values.size },
    key(index) { return [...values.keys()][index] ?? null },
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, String(value)) },
    removeItem(key) { values.delete(key) },
  }
  global.window = { location: { href: 'http://127.0.0.1:5173/anime/133' }, localStorage: store }
  try {
    const {
      MAX_EPISODE_CACHE_ENTRIES,
      readCachedEpisodes,
      writeCachedEpisodes,
    } = await import(pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/playerCache.ts')))
    for (let index = 0; index < MAX_EPISODE_CACHE_ENTRIES + 5; index++) {
      writeCachedEpisodes(index, [{
        ...episodes[0],
        id: 1000 + index,
        playbackUrl: `https://media.example.test/${index}.mp4`,
      }])
    }
    const episodeKeys = [...values.keys()].filter(key => key.startsWith('sanye:player:episodes:'))
    assert.equal(episodeKeys.length, MAX_EPISODE_CACHE_ENTRIES)
    assert.equal(episodeKeys.includes('sanye:player:episodes:0'), false, '最旧作品缓存必须淘汰')
    assert.ok(episodeKeys.includes(`sanye:player:episodes:${MAX_EPISODE_CACHE_ENTRIES + 4}`), '当前作品缓存必须保留')

    values.set('sanye:player:episodes:stale', JSON.stringify({ data: episodes, expiresAt: Date.now() - 1 }))
    assert.equal(readCachedEpisodes('stale'), null)
    assert.equal(values.has('sanye:player:episodes:stale'), false, '读取过期项时必须清理')
  } finally {
    global.window = originalWindow
  }
})

test('播放进度缓存低频清理过期项并限制最近 300 集', async () => {
  const originalWindow = global.window
  const values = new Map()
  const store = {
    get length() { return values.size },
    key(index) { return [...values.keys()][index] ?? null },
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, String(value)) },
    removeItem(key) { values.delete(key) },
  }
  global.window = { location: { href: 'http://127.0.0.1:5173/anime/133' }, localStorage: store }
  try {
    const {
      MAX_PROGRESS_CACHE_ENTRIES,
      readEpisodeProgress,
      writeEpisodeProgress,
    } = await import(pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/playerCache.ts')))
    for (let index = 0; index < MAX_PROGRESS_CACHE_ENTRIES + 5; index++) {
      values.set(`sanye:player:progress:1:${index}`, JSON.stringify({
        episodeId: index,
        currentTime: 30,
        duration: 1200,
        updatedAt: Date.now() - index,
      }))
    }
    values.set('sanye:player:progress:1:stale', JSON.stringify({
      episodeId: 9999,
      currentTime: 40,
      duration: 1200,
      updatedAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
    }))
    writeEpisodeProgress(1, { ...episodes[0], id: 5000 }, { currentTime: 55, duration: 1200 })

    const progressKeys = [...values.keys()].filter(key => key.startsWith('sanye:player:progress:'))
    assert.equal(progressKeys.length, MAX_PROGRESS_CACHE_ENTRIES)
    assert.equal(values.has('sanye:player:progress:1:stale'), false, '过期进度必须删除')
    assert.ok(values.has('sanye:player:progress:1:5000'), '当前进度必须保留')

    values.set('sanye:player:progress:1:bad', '{broken')
    assert.equal(readEpisodeProgress(1, 'bad'), 0)
    assert.equal(values.has('sanye:player:progress:1:bad'), false, '损坏进度读取后必须删除')
  } finally {
    global.window = originalWindow
  }
})

test('片库归零同步服务端继续观看，加载阶段的零值不覆盖历史', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let serverPosition = 180
    let revision = 1
    const puts = []
    await page.route('**/api/v1/**', route => {
      if (route.request().url().includes('/continue-watching')) {
        if (route.request().method() === 'PUT') {
          const value = route.request().postDataJSON()
          puts.push(value.positionSeconds)
          serverPosition = value.positionSeconds
          return route.fulfill({ json: { code: 0, data: { ...value, revision: ++revision } } })
        }
        const item = { animeId: 133, episodeId: 101, positionSeconds: serverPosition, durationSeconds: 1200, completed: false, revision }
        return route.fulfill({ json: { code: 0, data: new URL(route.request().url()).pathname.endsWith('/133/101') ? item : [item] } })
      }
      return route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } })
    })
    await page.route('**/api/v1/anime/133', route => route.fulfill({ json: { code: 0, data: detail } }))
    await page.route('**/api/v1/anime/133/episodes', route => route.fulfill({ json: { code: 0, data: episodes } }))
    await page.route('https://media.example.test/**', () => new Promise(() => {}))
    await page.goto(`${origin}/anime/133`)
    await page.locator('video').waitFor()
    await page.locator('video').evaluate(video => {
      window.__position = 0
      Object.defineProperty(video, 'readyState', { configurable: true, get: () => 4 })
      Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
      Object.defineProperty(video, 'currentTime', { configurable: true, get: () => window.__position, set: value => { window.__position = value } })
      video.dispatchEvent(new Event('loadeddata'))
      video.dispatchEvent(new Event('pause'))
    })
    await page.waitForFunction(() => document.querySelector('video').currentTime === 180)
    assert.equal(puts.length, 0)
    const saved = page.waitForResponse(response => response.request().method() === 'PUT'
      && response.url().endsWith('/continue-watching/133/101') && response.ok())
    await page.locator('video').evaluate(video => {
      window.__position = 0
      video.dispatchEvent(new Event('seeked'))
      video.dispatchEvent(new Event('pause'))
    })
    await saved
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('sanye:player:progress:133:101') || 'null') === null)
    await page.goto(`${origin}/mine`)
    await page.locator('.mine-continue-card').first().waitFor()
    assert.equal(serverPosition, 0)
    assert.match(await page.locator('.mine-continue-card').first().getAttribute('href'), /t=0$/)
    assert.equal(puts.at(-1), 0)
  } finally { await browser.close() }
})

test('PC 自动连播有五秒倒计时，可取消，开启后能切到下一集', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: null } }))
    await page.route('**/api/v1/anime/133', route => route.fulfill({ json: { code: 0, data: detail } }))
    await page.route('**/api/v1/anime/133/episodes', route => route.fulfill({ json: { code: 0, data: episodes } }))
    await page.route('https://media.example.test/**', () => new Promise(() => {}))
    await page.goto(`${origin}/anime/133`)
    await page.locator('video').waitFor()
    await page.getByRole('checkbox', { name: '自动连播下一集' }).check()
    await page.locator('video').evaluate(video => video.dispatchEvent(new Event('ended')))
    await page.getByText('5 秒后播放下一集', { exact: true }).waitFor()
    await page.getByRole('button', { name: '取消自动连播', exact: true }).click()
    await page.getByText('本集播放结束', { exact: true }).waitFor()
    await page.locator('video').evaluate(video => video.dispatchEvent(new Event('ended')))
    await page.waitForFunction(() => document.querySelector('video')?.src.includes('two.mp4'), { timeout: 8000 })
    assert.match(await page.locator('.episode-button[aria-pressed="true"]').first().textContent(), /第 2 集/)
  } finally { await browser.close() }
})

test('PC 手动切集恢复目标集自己的进度，已看完的目标集从头播放', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    for (const previousTime of [180, 1198]) {
      const page = await browser.newPage()
      await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: null } }))
      await page.route('**/api/v1/anime/133', route => route.fulfill({ json: { code: 0, data: detail } }))
      await page.route('**/api/v1/anime/133/episodes', route => route.fulfill({ json: { code: 0, data: episodes } }))
      await page.route('https://media.example.test/**', () => new Promise(() => {}))
      await page.addInitScript(position => localStorage.setItem('sanye:player:progress:133:102', JSON.stringify({
        episodeId: 102, currentTime: position, duration: 1200, updatedAt: Date.now(),
      })), previousTime)
      await page.goto(`${origin}/anime/133`)
      await page.locator('video').waitFor()
      await page.locator('.episode-button').filter({ hasText: '第 2 集' }).first().click()
      await page.waitForFunction(() => document.querySelector('video')?.src.includes('two.mp4'))
      const actual = await page.locator('video').evaluate(video => {
        let position = 0
        Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
        Object.defineProperty(video, 'currentTime', { configurable: true, get: () => position, set: value => { position = value } })
        video.dispatchEvent(new Event('loadedmetadata'))
        return position
      })
      assert.equal(actual, previousTime === 180 ? 180 : 0)
      await page.close()
    }
  } finally { await browser.close() }
})

test('普通 MP4 不强制 CORS，支持没有跨域响应头的公开直链', async () => {
  const browser = await chromium.launch()
  let server
  try {
    const page = await browser.newPage()
    // 固定的小型 VP8 WebM，避免 MediaRecorder 在并发门禁中偶发不产出可用样本。
    const bytes = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAH7EU2bdLlNu4tTq4QVSalmU6yBbk27i1OrhBZUrmtTrIGTTbuLU6uEH0O2dVOsgcFNu4xTq4QcU7trU6yCAensrgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBEiYRDidwpTYCGQ2hyb21lV0GGQ2hyb21lFlSua6mup9eBAXPFh+5kQzuO8YqDgQFV7oEBhoVWX1ZQOOCKsIEguoEgU8CBAR9DtnUBAAAAAAABHOeBAKDsob+BAAAAMAMAnQEqIAAgAAAHCIWFiJmEiAEkEBOtUB/AH9AQQskNJoD+/W7z/+o1fqgN//UbP/3cQ/N5U//dnwB1oaimpu6BAaWhUAIAnQEqIAAgAAAHCIWFiJmEiAEkEAA8h55OAP7/uoMAoLehloEAWgDRAQAAEAkgAMAAwsF/oABDgAB1oZmml+6BAaWS0QEAABAJIADAAMLBf6AAQ4AA+4EAoLehloEAvwDRAQAAEAkgAMAAwsF/oABDgAB1oZmml+6BAaWS0QEAABAJIADAAMLBf6AAQ4AA+4FaoLehloEBEwDRAQAAEAkgAMAAwsF/oABDgAB1oZmml+6BAaWS0QEAABAJIADAAMLBf6AAQ4AA+4G/HFO7a427i7OBALeG94EB8YHB', 'base64')
    server = require('node:http').createServer((request, response) => {
      response.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': bytes.length })
      response.end(Buffer.from(bytes))
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const media = `http://127.0.0.1:${server.address().port}/sample.webm`
    await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: null } }))
    await page.route('**/api/v1/anime/133', route => route.fulfill({ json: { code: 0, data: detail } }))
    await page.route('**/api/v1/anime/133/episodes', route => route.fulfill({ json: { code: 0, data: [{ ...episodes[0], playbackUrl: media, mimeType: 'video/webm' }] } }))
    await page.goto(`${origin}/anime/133`)
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
    assert.equal(await page.locator('video').evaluate(video => video.crossOrigin), null)
    assert.equal(await page.locator('video').evaluate(video => video.error), null)
    await page.close()
  } finally {
    await browser.close()
    if (server) await new Promise(resolve => server.close(resolve))
  }
})

test('PC 缓冲有即时反馈，播完可在原位续播或进入下一集', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/anime/133', route => route.fulfill({ json: { code: 0, data: detail } }))
    await page.route('**/api/v1/anime/133/episodes', route => route.fulfill({ json: { code: 0, data: episodes } }))
    await page.route('https://media.example.test/**', () => new Promise(() => {}))
    await page.goto(`${origin}/anime/133`)
    const video = page.locator('video')
    await video.waitFor()

    await video.evaluate(element => {
      window.__paused = false
      window.__ended = false
      window.__time = 12
      Object.defineProperty(element, 'paused', { configurable: true, get: () => window.__paused })
      Object.defineProperty(element, 'ended', { configurable: true, get: () => window.__ended })
      Object.defineProperty(element, 'duration', { configurable: true, get: () => 120 })
      Object.defineProperty(element, 'currentTime', {
        configurable: true,
        get: () => window.__time,
        set: value => { window.__time = value },
      })
      element.dispatchEvent(new Event('loadeddata'))
      element.dispatchEvent(new Event('playing'))
      element.dispatchEvent(new Event('waiting'))
    })
    await page.getByText('网络较慢，正在缓冲…', { exact: true }).waitFor({ timeout: 1500 })
    await video.evaluate(element => {
      window.__paused = true
      element.dispatchEvent(new Event('playing'))
      window.__paused = false
    })
    await page.getByText('网络较慢，正在缓冲…', { exact: true }).waitFor({ state: 'detached', timeout: 1000 })

    await video.evaluate(element => {
      window.__ended = true
      window.__paused = true
      element.dispatchEvent(new Event('ended'))
    })
    const ended = page.locator('.anime-player-ended')
    await ended.waitFor()
    assert.equal(await ended.getByRole('button', { name: '下一集', exact: true }).isVisible(), true)
    assert.equal(await ended.getByRole('button', { name: '重播', exact: true }).isVisible(), true)

    await ended.getByRole('button', { name: '下一集', exact: true }).click()
    await ended.waitFor({ state: 'detached' })
    await page.locator('.episode-button[aria-pressed="true"]').filter({ hasText: '第 2 集' }).first().waitFor()
    await page.locator('video').waitFor()
  } finally {
    await browser.close()
  }
})
