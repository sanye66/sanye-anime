const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { resolveCurrentSource } = require('./live-subscription-source.cjs')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5188'
const watchSeconds = Math.min(300, Math.max(30, Number(process.env.SANYE_LIVE_WATCH_SECONDS) || 30))

async function routePlayback(page, resolved) {
  await page.route('https://**/*', async route => {
    const headers = { ...route.request().headers(), ...resolved.requestHeaders }
    await route.continue({ headers })
  })
  await page.route('**/api/v1/**', route => {
    const episodes = route.request().url().includes('/episodes')
    return route.fulfill({
      json: {
        code: 0,
        data: episodes
          ? [{ id: 1, episodeNo: 1, title: '正片', playbackUrl: resolved.media,
              mimeType: 'application/vnd.apple.mpegurl', sourcePageUrl: resolved.episodeUrl }]
          : { id: 127, title: resolved.keyword, type: '电视动画', tags: [], characters: [], similar: [] },
      },
    })
  })
}

function observeMediaRequests(page, mediaUrl) {
  const samples = []
  page.on('requestfinished', request => {
    const url = new URL(request.url())
    if (url.protocol !== 'https:' || !['xhr', 'fetch', 'media'].includes(request.resourceType())) return
    const type = /\.m3u8$/i.test(url.pathname) || request.url() === mediaUrl ? 'playlist'
      : /\.(ts|m4s|mp4)$/i.test(url.pathname) ? 'segment' : 'otherHttpsFetch'
    const timing = request.timing()
    if (timing.responseEnd >= 0) samples.push({ type, elapsedMs: Math.round(timing.responseEnd) })
  })
  return () => Object.fromEntries(['playlist', 'segment', 'otherHttpsFetch'].map(type => {
    const times = samples.filter(item => item.type === type).map(item => item.elapsedMs).sort((a, b) => a - b)
    const middle = Math.floor(times.length / 2)
    const medianMs = !times.length ? null : times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2
    return [type, { count: times.length, medianMs, maxMs: times.at(-1) ?? null }]
  }))
}

async function startPlayback(page) {
  await page.locator('video').evaluate(video => {
    video.muted = true
    const started = performance.now()
    window.livePlaybackTiming = { started, firstFrameMs: null }
    video.requestVideoFrameCallback?.(() => { window.livePlaybackTiming.firstFrameMs = Math.round(performance.now() - started) })
    void video.play().catch(() => {})
  })
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.5, null, { timeout: 30000 })
  return page.evaluate(() => ({ firstFrameMs: window.livePlaybackTiming.firstFrameMs,
    playToProgressMs: Math.round(performance.now() - window.livePlaybackTiming.started) }))
}

// 现场验收才执行；每次从当前订阅配置重新解析，避免绑定已失效的固定页面。
test('PC 当前订阅来源连续观看、定位后继续推进', {
  skip: process.env.SANYE_PC_REAL_SOURCE_CHECK !== '1',
  timeout: watchSeconds * 1000 + 70000,
}, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.addInitScript(() => localStorage.setItem('sanye:playback:preferences:v1', JSON.stringify({ frameRate: 'off', quality: 'off' })))
    const resolved = await resolveCurrentSource(page, { name: process.env.SANYE_LIVE_SOURCE || 'wedm', keyword: '无职转生' })
    console.log(JSON.stringify({ sourceName: resolved.sourceName, keyword: resolved.keyword, resolveMs: resolved.timingsMs }))
    const summarizeMediaRequests = observeMediaRequests(page, resolved.media)
    await routePlayback(page, resolved)
    await page.goto(`${origin}/anime/127`)
    const startup = await startPlayback(page)
    console.log(JSON.stringify({ sourceName: resolved.sourceName, keyword: resolved.keyword, ...startup }))
    const beginning = await page.locator('video').evaluate(video => video.currentTime)
    await page.waitForTimeout(watchSeconds * 1000)
    const continuous = await page.locator('video').evaluate(video => ({ time: video.currentTime, paused: video.paused, error: video.error?.code }))
    assert.equal(continuous.paused, false)
    assert.equal(continuous.error, undefined)
    assert.ok(continuous.time - beginning >= watchSeconds * 0.85,
      `连续观看 ${watchSeconds} 秒只推进 ${continuous.time - beginning} 秒`)
    const target = await page.locator('video').evaluate(video => {
      const started = performance.now()
      window.liveSeekEvents = []
      for (const name of ['seeking', 'seeked', 'waiting', 'playing']) {
        video.addEventListener(name, () => window.liveSeekEvents.push({ name,
          elapsedMs: Math.round(performance.now() - started), position: video.currentTime, readyState: video.readyState }))
      }
      const next = Math.min(video.duration - 20, video.currentTime + 120)
      video.currentTime = next
      return next
    })
    await page.waitForFunction(expected => {
      const video = document.querySelector('video')
      return video && !video.seeking && video.currentTime >= expected - 1
    }, target, { timeout: 15000 })
    const afterSeek = await page.locator('video').evaluate(video => video.currentTime)
    await page.waitForTimeout(10000)
    const resumed = await page.locator('video').evaluate(video => video.currentTime)
    console.log(JSON.stringify({
      sourceIndex: resolved.sourceIndex,
      sourceName: resolved.sourceName,
      ...startup,
      continuousAdvanceSeconds: continuous.time - beginning,
      seekResumeSeconds: resumed - afterSeek,
      seekEvents: await page.evaluate(() => window.liveSeekEvents),
      mediaRequests: summarizeMediaRequests(),
    }))
    assert.ok(resumed - afterSeek >= 8, `定位后 10 秒只推进 ${resumed - afterSeek} 秒`)
  } finally {
    await browser.close()
  }
})

test('PC 当前订阅另一作品实际出画并持续推进', {
  skip: process.env.SANYE_PC_REAL_SOURCE_CHECK !== '1',
  timeout: 75000,
}, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.addInitScript(() => localStorage.setItem('sanye:playback:preferences:v1', JSON.stringify({ frameRate: 'off', quality: 'off' })))
    const resolved = await resolveCurrentSource(page, { name: process.env.SANYE_LIVE_SOURCE || 'wedm', keyword: '葬送的芙莉莲' })
    console.log(JSON.stringify({ sourceName: resolved.sourceName, keyword: resolved.keyword, resolveMs: resolved.timingsMs }))
    const summarizeMediaRequests = observeMediaRequests(page, resolved.media)
    await routePlayback(page, resolved)
    await page.goto(`${origin}/anime/127`)
    const startup = await startPlayback(page)
    const beginning = await page.locator('video').evaluate(video => video.currentTime)
    await page.waitForTimeout(15000)
    const state = await page.locator('video').evaluate(video => ({ time: video.currentTime, paused: video.paused, error: video.error?.code }))
    console.log(JSON.stringify({
      sourceIndex: resolved.sourceIndex,
      sourceName: resolved.sourceName,
      ...startup,
      continuousAdvanceSeconds: state.time - beginning,
      mediaRequests: summarizeMediaRequests(),
    }))
    assert.equal(state.paused, false)
    assert.equal(state.error, undefined)
    assert.ok(state.time - beginning >= 12, `默认来源 15 秒只推进 ${state.time - beginning} 秒`)
  } finally {
    await browser.close()
  }
})
