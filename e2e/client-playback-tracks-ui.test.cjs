const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4173'
const mediaHost = 'https://media.example'

async function routeHls(page) {
  const master = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-INDEPENDENT-SEGMENTS
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="audio-en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Spanish",LANGUAGE="sp",DEFAULT=NO,AUTOSELECT=YES,URI="audio-sp.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Chinese Simplified",LANGUAGE="zh",DEFAULT=YES,AUTOSELECT=YES,URI="sub-zh.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="French",LANGUAGE="fr",AUTOSELECT=YES,URI="sub-fr.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=250000,RESOLUTION=640x360,CODECS="avc1.42e01e,mp4a.40.2",AUDIO="audio",SUBTITLES="subs"
video.m3u8`
  const playlist = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:10
#EXT-X-MEDIA-SEQUENCE:0
#EXTINF:10,
segment.ts
#EXT-X-ENDLIST`
  await page.route(`${mediaHost}/**`, async route => {
    const pathname = new URL(route.request().url()).pathname
    const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
    if (pathname === '/master.m3u8') {
      await route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/vnd.apple.mpegurl' }, body: master })
      return
    }
    if (pathname.endsWith('.m3u8')) {
      await route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/vnd.apple.mpegurl' }, body: playlist })
      return
    }
    await new Promise(() => {})
  })
}

test('PC ArtPlayer 接入多音轨与字幕控件并保存明确选择', { timeout: 45000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const failedRequests = []
    const consoleErrors = []
    const mediaRequests = []
    page.on('requestfailed', request => failedRequests.push(`${request.failure()?.errorText ?? 'failed'} ${request.url()}`))
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('request', request => { if (request.url().includes('media.example')) mediaRequests.push(request.url()) })
    await page.addInitScript(() => {
      const canPlayType = HTMLMediaElement.prototype.canPlayType
      HTMLMediaElement.prototype.canPlayType = function (type) {
        if (type === 'application/vnd.apple.mpegurl') return ''
        return canPlayType.call(this, type)
      }
    })
    await page.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      const data = path.endsWith('/anime/127')
        ? {
            id: 127,
            title: '多轨 PC 验收',
            originalTitle: '',
            type: '电视动画',
            year: 2026,
            status: '连载中',
            tags: [],
            updateText: '',
            summary: '',
            characters: [],
            similar: [],
            schedule: [],
          }
        : path.endsWith('/anime/127/episodes')
          ? [{ id: 1, episodeNo: 1, title: '第1集', sourcePageUrl: `${mediaHost}/source/1`,
              playbackUrl: `${mediaHost}/master.m3u8`, mimeType: 'application/vnd.apple.mpegurl', sourceLabel: '多轨清单' }]
          : path.endsWith('/favorites/127/status') ? { favorite: false }
            : path.endsWith('/history/127') ? null : null
      await route.fulfill({ json: { code: 0, data } })
    })
    await routeHls(page)
    await page.goto(origin + '/')
    const manifestPreview = await page.evaluate(async url => {
      try {
        const response = await fetch(url)
        return { status: response.status, text: (await response.text()).slice(0, 80) }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    }, `${mediaHost}/master.m3u8`)
    assert.equal(manifestPreview.status, 200, `本地 HLS 路由不可读：${JSON.stringify(manifestPreview)}`)
    await page.goto(`${origin}/anime/127`)
    const frame = page.locator('.anime-player-frame')
    await frame.locator('.art-video-player').waitFor()
    const loading = frame.locator('.player-loading-overlay')
    await loading.waitFor()
    assert.equal(await loading.locator('.sanye-loading-mark img').count(), 0)
    assert.match(await loading.textContent(), /三叶动漫/)
    assert.match(await loading.textContent(), /正在加载视频/)
    const audioControl = frame.locator('.art-control-audioTrack')
    const subtitleControl = frame.locator('.art-control-subtitleTrack')
    const localSubtitleControl = frame.locator('.art-control-localSubtitle')
    try {
      await audioControl.waitFor({ state: 'attached', timeout: 15000 })
      await subtitleControl.waitFor({ state: 'attached' })
      await localSubtitleControl.waitFor({ state: 'attached' })
    } catch (error) {
      const state = await page.evaluate(async () => {
        const video = document.querySelector('video')
        const moduleUrl = performance.getEntriesByType('resource')
          .map(entry => entry.name)
          .find(url => /\/assets\/artplayer-[^/]+\.js(?:\?|$)/.test(url))
        const Artplayer = moduleUrl ? (await import(moduleUrl)).default : null
        const player = Artplayer?.instances?.[0]
        return {
          playerText: document.querySelector('.anime-player-frame')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 500),
          controls: [...document.querySelectorAll('[class*="art-control"]')].map(node => node.className),
          readyState: video?.readyState,
          networkState: video?.networkState,
          src: video?.currentSrc,
          tracks: video ? [...video.textTracks].map(track => ({ label: track.label, language: track.language, mode: track.mode })) : [],
          resources: performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /media\.example|m3u8/.test(name)),
          hls: player?.hls ? {
            url: player.hls.url,
            levels: player.hls.levels?.length,
            audioGroups: player.hls.levels?.map(level => level.audioGroups),
            subtitleGroups: player.hls.levels?.map(level => level.subtitleGroups),
            audioTracks: player.hls.audioTracks?.map(track => ({ name: track.name, lang: track.lang })),
            subtitleTracks: player.hls.subtitleTracks?.map(track => ({ name: track.name, lang: track.lang })),
            mediaAttached: player.hls.media !== null,
          } : null,
        }
      })
      throw new Error(`PC 多轨控件未出现：${JSON.stringify({ state, failedRequests, consoleErrors, mediaRequests }, null, 2)}\n${error.message}`)
    }

    await audioControl.locator('.art-selector-value').dispatchEvent('click')
    const audioItems = await audioControl.locator('.art-selector-item').allTextContents()
    assert.ok(audioItems.includes('英语 · English'), `音轨控件缺少英语：${JSON.stringify(audioItems)}`)
    assert.ok(audioItems.includes('西班牙语 · Spanish'), `音轨控件缺少西语：${JSON.stringify(audioItems)}`)
    await audioControl.getByText('西班牙语 · Spanish', { exact: true }).dispatchEvent('click')

    await subtitleControl.locator('.art-selector-value').dispatchEvent('click')
    const subtitleItems = await subtitleControl.locator('.art-selector-item').allTextContents()
    assert.ok(subtitleItems.some(label => /中文/.test(label)), `字幕控件缺少中文：${JSON.stringify(subtitleItems)}`)
    assert.ok(subtitleItems.includes('法语 · French'), `字幕控件缺少法语：${JSON.stringify(subtitleItems)}`)
    await subtitleControl.locator('.art-selector-item').filter({ hasText: /中文/ }).dispatchEvent('click')
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:playback:tracks:v1') || '{}'))
    const preference = Object.values(saved)[0]
    assert.match(preference.audio, /^sp\|/)
    assert.match(preference.subtitle, /^zh\|/)

    await subtitleControl.locator('.art-selector-value').dispatchEvent('click')
    await subtitleControl.getByText('关闭字幕', { exact: true }).dispatchEvent('click')
    const closed = await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:playback:tracks:v1') || '{}'))
    assert.equal(Object.values(closed)[0].subtitle, null)

    await localSubtitleControl.locator('.art-selector-value').dispatchEvent('click')
    const chooserPromise = page.waitForEvent('filechooser')
    await localSubtitleControl.getByText('导入本地字幕', { exact: true }).dispatchEvent('click')
    const chooser = await chooserPromise
    await chooser.setFiles({
      name: 'PC 本地字幕.ass',
      mimeType: 'text/plain',
      buffer: Buffer.from('[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:03.50,Default,,0,0,0,,{\\i1}PC 本地字幕内容{\\i0}'),
    })
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      return video && [...video.textTracks].some(track => track.label === '本地字幕'
        && track.mode === 'showing' && track.cues?.length === 1)
    })
    assert.equal(await page.evaluate(() => {
      const video = document.querySelector('.anime-player-frame video')
      return [...video.textTracks].find(track => track.label === '本地字幕').cues[0].text
    }), 'PC 本地字幕内容')
    assert.equal((await localSubtitleControl.locator('.art-selector-value').textContent())?.trim(), '本地字幕')
    await localSubtitleControl.locator('.art-selector-value').dispatchEvent('click')
    await localSubtitleControl.getByText('关闭 · PC 本地字幕.ass', { exact: true }).dispatchEvent('click')
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      const track = video && [...video.textTracks].find(item => item.label === '本地字幕')
      return track && track.mode === 'disabled' && (track.cues?.length ?? 0) === 0
    })
  } finally {
    await browser.close()
  }
})
