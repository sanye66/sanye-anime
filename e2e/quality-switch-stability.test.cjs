const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs/promises')
const path = require('node:path')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'
const media = path.resolve(__dirname, '../sanye_deploy/.local/quality-fluctuation/media')
const mediaOrigin = 'https://quality.sanye.test'

test('manual HLS quality switches keep playback and use the actual level in the menu', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await page.addInitScript(() => {
      localStorage.setItem('sanye:playback:preferences:v1', JSON.stringify({ frameRate: 'off', quality: 'off' }))
    })
    await page.route('**/api/v1/**', route => {
      if (!new URL(route.request().url()).pathname.endsWith('/anime/external-preview')) {
        return route.fulfill({ status: 503, body: '' })
      }
      return route.fulfill({ json: {
        code: 0,
        message: 'ok',
        data: {
          title: '画质切换稳定性', originalTitle: '', type: '电影', tags: [],
          episodes: [{
            id: 904,
            episodeNo: 1,
            title: '测试片段',
            playbackUrl: `${mediaOrigin}/master.m3u8`,
            mimeType: 'application/vnd.apple.mpegurl',
          }],
        },
      } })
    })
    await page.route(`${mediaOrigin}/*`, route => {
      const name = path.basename(new URL(route.request().url()).pathname)
      return route.fulfill({
        path: path.join(media, name),
        contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
        headers: { 'Cache-Control': 'no-store' },
      })
    })
    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(`${mediaOrigin}/master.m3u8`)}`)
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      return video && video.readyState >= 3 && video.currentTime > 0.5
    }, null, { timeout: 30000 })

    const result = await page.evaluate(async () => {
      const moduleUrl = performance.getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/assets\/artplayer-[^/]+\.js|\/(?:src\/)?node_modules\/\.vite\/deps\/artplayer/.test(url))
      const { default: Artplayer } = await import(moduleUrl)
      const player = Artplayer.instances[0]
      const hls = player.hls
      if (!hls) throw new Error('HLS instance missing')
      const video = player.video
      const control = document.querySelector('.art-control-quality')
      if (!control) throw new Error('quality control missing')
      const current = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel
      const target = hls.levels.map((_, index) => index).find(index => index !== current)
      if (target === undefined) throw new Error('second HLS level missing')
      const events = []
      for (const type of ['hlsLevelSwitching', 'hlsLevelSwitched']) {
        hls.on(type, (_event, data) => events.push({ type, level: data.level, at: performance.now() }))
      }
      for (const type of ['waiting', 'stalled', 'seeking', 'pause']) {
        video.addEventListener(type, () => events.push({ type, at: performance.now(), currentTime: video.currentTime }), { once: true })
      }
      const before = { currentTime: video.currentTime, paused: video.paused }
      const switched = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('quality switch timeout')), 15000)
        hls.once('hlsLevelSwitched', (_event, data) => {
          if (data.level === target) { clearTimeout(timer); resolve() }
        })
      })
      const item = control.querySelector(`.art-selector-item[data-value="${target}"]`)
      if (!item) throw new Error(`quality item ${target} missing`)
      item.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await switched
      await new Promise(resolve => setTimeout(resolve, 400))
      return {
        target,
        level: hls.currentLevel,
        height: hls.levels[target].height,
        before,
        after: { currentTime: video.currentTime, paused: video.paused },
        events,
        label: control.querySelector('.art-selector-value')?.textContent?.trim(),
        selected: control.querySelector('.art-selector-item.art-current')?.getAttribute('data-value'),
      }
    })

    assert.equal(result.level, result.target)
    assert.equal(result.after.paused, false, '切档不得暂停播放')
    assert.ok(result.after.currentTime > result.before.currentTime + 0.3, '切档期间媒体时间必须继续推进')
    assert.equal(result.events.some(event => event.type === 'seeking' || event.type === 'pause'), false,
      '手动切档不得触发定位或暂停')
    assert.equal(result.events.filter(event => event.type === 'waiting' || event.type === 'stalled').length, 0,
      '切档不得清空正在播放的缓冲')
    assert.equal(result.label, `${result.height}P`)
    assert.equal(result.selected, String(result.target))

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      return video && video.readyState >= 2
    }, null, { timeout: 30000 })
    const restored = await page.evaluate(async () => {
      const moduleUrl = performance.getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/assets\/artplayer-[^/]+\.js|\/(?:src\/)?node_modules\/\.vite\/deps\/artplayer/.test(url))
      const { default: Artplayer } = await import(moduleUrl)
      const hls = Artplayer.instances[0].hls
      return { manualLevel: hls.manualLevel, currentLevel: hls.currentLevel }
    })
    assert.equal(restored.manualLevel, result.target, '手动清晰度选择必须在下次起播继续锁定')
    assert.deepEqual(pageErrors, [])
  } finally {
    await browser.close()
  }
})

test('fullscreen and resize surface churn are excluded from PC stability judgement', { timeout: 60000 }, async () => {
  const mediaOrigin = 'https://quality.sanye.test'
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const pageErrors = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await page.addInitScript(() => {
      localStorage.setItem('sanye:playback:preferences:v1', JSON.stringify({ frameRate: 60, quality: 'fast' }))
      window.__presentationGraceMessages = []
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args)
          if (!String(args[0]).includes('interpolationRenderer')) return
          const postMessage = this.postMessage.bind(this)
          this.postMessage = (message, ...rest) => {
            if (message?.type === 'grace') {
              window.__presentationGraceMessages.push({
                ms: message.ms,
                rearm: message.rearm === true,
                at: Math.round(performance.now()),
              })
            }
            return postMessage(message, ...rest)
          }
        }
      }
    })
    await page.route('**/api/v1/**', route => {
      if (!new URL(route.request().url()).pathname.endsWith('/anime/external-preview')) {
        return route.fulfill({ status: 503, body: '' })
      }
      return route.fulfill({ json: { code: 0, message: 'ok', data: {
        title: '呈现变化静默窗口', originalTitle: '', type: '电影', tags: [],
        episodes: [{ id: 905, episodeNo: 1, title: '测试片段',
          playbackUrl: `${mediaOrigin}/master.m3u8`, mimeType: 'application/vnd.apple.mpegurl' }],
      } } })
    })
    await page.route(`${mediaOrigin}/*`, route => {
      const name = path.basename(new URL(route.request().url()).pathname)
      return route.fulfill({
        path: path.join(media, name),
        contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
        headers: { 'Cache-Control': 'no-store' },
      })
    })
    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(`${mediaOrigin}/master.m3u8`)}`)
    await page.waitForSelector('.sanye-realtime-interpolation-active', { timeout: 30000 })

    const emit = event => page.evaluate(async eventName => {
      const moduleUrl = performance.getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/assets\/artplayer-[^/]+\.js|\/(?:src\/)?node_modules\/\.vite\/deps\/artplayer/.test(url))
        ?? '/node_modules/.vite/deps/artplayer.js'
      const { default: Artplayer } = await import(moduleUrl)
      const player = Artplayer.instances[0]
      if (eventName === 'fullscreen') player.emit('fullscreen', true)
      else player.emit('resize')
    }, event)

    await emit('resize')
    await page.waitForFunction(() => window.__presentationGraceMessages.length >= 1)
    const resize = await page.evaluate(() => window.__presentationGraceMessages.at(-1))
    assert.equal(resize.ms, 1500)
    assert.equal(resize.rearm, false, '普通窗口缩放只静默判定，不改写已稳定的帧率档')

    await emit('fullscreen')
    await page.waitForFunction(() => window.__presentationGraceMessages.at(-1)?.rearm === true)
    const fullscreen = await page.evaluate(() => window.__presentationGraceMessages.at(-1))
    assert.equal(fullscreen.ms, 1500)
    assert.equal(fullscreen.rearm, true, '全屏切换属于新的呈现条件，应恢复一次请求档位')
    assert.deepEqual(pageErrors, [])
  } finally {
    await browser.close()
  }
})
