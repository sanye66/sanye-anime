const { test } = require('node:test')
const assert = require('node:assert/strict')
const { access, mkdtemp, readFile, rm } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4173'

function contentType(file) {
  if (file.endsWith('.mpd')) return 'application/dash+xml'
  if (file.endsWith('.vtt')) return 'text/vtt; charset=utf-8'
  if (file.endsWith('.webm')) return 'video/webm'
  return 'video/mp4'
}

async function installFixtureRoutes(page, directory) {
  const requests = []
  await page.route('https://fixture.sanye.test/**', async route => {
    try {
      const request = route.request()
      const pathname = decodeURIComponent(new URL(request.url()).pathname)
      const relative = pathname.replace(/^\/+/, '')
      const file = path.resolve(directory, relative)
      if (!file.startsWith(path.resolve(directory) + path.sep)) throw new Error('越界路径')
      const body = await readFile(file)
      requests.push({ path: relative, range: request.headers.range || '', method: request.method })
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        'Cache-Control': 'no-store',
        'Content-Type': contentType(file),
        'Accept-Ranges': 'bytes',
      }
      if (request.method === 'HEAD') {
        return route.fulfill({ status: 200, headers: { ...headers, 'Content-Length': String(body.length) } })
      }
      const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '')
      if (match) {
        const start = Number(match[1])
        const end = match[2] ? Number(match[2]) : body.length - 1
        if (start >= body.length || end < start) {
          return route.fulfill({ status: 416, headers: { ...headers, 'Content-Range': `bytes */${body.length}` } })
        }
        const boundedEnd = Math.min(end, body.length - 1)
        return route.fulfill({
          status: 206,
          headers: {
            ...headers,
            'Content-Length': String(boundedEnd - start + 1),
            'Content-Range': `bytes ${start}-${boundedEnd}/${body.length}`,
          },
          body: body.subarray(start, boundedEnd + 1),
        })
      }
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Length': String(body.length) }, body })
    } catch {
      return route.fulfill({ status: 404, body: '' })
    }
  })
  return requests
}

async function playerState(page) {
  return page.evaluate(async () => {
    const video = document.querySelector('.anime-player-frame video')
    const moduleUrl = performance.getEntriesByType('resource')
      .map(entry => entry.name)
      .find(url => /\/assets\/artplayer-[^/]+\.js(?:\?|$)/.test(url))
    const Artplayer = moduleUrl ? (await import(moduleUrl)).default : null
    const player = Artplayer?.instances?.[0]
    const dash = player?.dash
    return {
      readyState: video?.readyState ?? -1,
      currentTime: video?.currentTime ?? -1,
      duration: video?.duration ?? -1,
      seeking: video?.seeking ?? false,
      videoWidth: video?.videoWidth ?? 0,
      error: video?.error ? { code: video.error.code, message: video.error.message } : null,
      textTracks: video ? [...video.textTracks].map(track => ({
        label: track.label,
        language: track.language,
        mode: track.mode,
        cues: track.cues?.length ?? 0,
        active: track.activeCues?.length ?? 0,
      })) : [],
      dash: dash ? {
        ready: dash.isReady(),
        audio: dash.getTracksFor('audio').map(track => ({
          id: track.id,
          lang: track.lang,
          labels: track.labels?.map(label => label.text),
        })),
        text: dash.getTracksFor('text').map(track => ({
          id: track.id,
          lang: track.lang,
          labels: track.labels?.map(label => label.text),
        })),
        currentAudio: dash.getCurrentTrackFor('audio')?.lang ?? null,
        currentText: dash.getCurrentTextTrackIndex(),
      } : null,
      sourceBuffers: window.__sanyeSourceBuffers ?? [],
      appended: window.__sanyeSourceAppends ?? [],
      notice: player?.notice?.show ?? '',
    }
  })
}

test('PC DASH 使用真实 MP4 分段验证首帧、定位、音轨、字幕、切轨与失败回退，WebM 可播放定位', {
  timeout: 120_000,
}, async () => {
  const reusedDirectory = process.env.SANYE_DASH_FIXTURE_DIR
  const directory = reusedDirectory
    ? path.resolve(reusedDirectory)
    : await mkdtemp(path.join(os.tmpdir(), 'sanye-dash-media-'))
  const { generateMediaFixtures } = await import('./generate-media-fixture.mjs')
  if (reusedDirectory) {
    await access(path.join(directory, 'fixture.mpd')).catch(async () => {
      await generateMediaFixtures(directory)
    })
  } else {
    await generateMediaFixtures(directory)
  }
  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const consoleErrors = []
    const failedRequests = []
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    page.on('requestfailed', request => failedRequests.push(`${request.failure()?.errorText ?? 'failed'} ${request.url()}`))
    await page.addInitScript(() => {
      window.__sanyeSourceBuffers = []
      window.__sanyeSourceAppends = []
      const addSourceBuffer = MediaSource.prototype.addSourceBuffer
      MediaSource.prototype.addSourceBuffer = function (mimeType) {
        window.__sanyeSourceBuffers.push(mimeType)
        const sourceBuffer = addSourceBuffer.call(this, mimeType)
        const appendBuffer = sourceBuffer.appendBuffer
        sourceBuffer.appendBuffer = function (data) {
          const bytes = new Uint8Array(data)
          window.__sanyeSourceAppends.push({
            mimeType,
            length: bytes.length,
            head: Array.from(bytes.subarray(0, 16)),
            ascii: String.fromCharCode(...bytes.subarray(0, 64)).replace(/[^\x20-\x7e]/g, '.'),
          })
          return appendBuffer.call(this, data)
        }
        return sourceBuffer
      }
    })
    await page.route('**/api/v1/**', route => {
      const request = new URL(route.request().url())
      if (!request.pathname.endsWith('/anime/external-preview')) return route.fulfill({ status: 503, body: '' })
      const source = request.searchParams.get('sourceUrl') || ''
      const isWebm = source.endsWith('/webm-source')
      const playbackUrl = isWebm
        ? 'https://fixture.sanye.test/fixture-webm.mpd'
        : source.endsWith('/missing-source')
          ? 'https://fixture.sanye.test/missing.mpd'
          : 'https://fixture.sanye.test/fixture.mpd'
      return route.fulfill({
        json: {
          code: 0,
          message: 'ok',
          data: {
            title: 'PC DASH 媒体夹具',
            originalTitle: '',
            type: '电影',
            tags: [],
            episodes: [{
              id: 1,
              episodeNo: 1,
              title: '测试片段',
              playbackUrl,
              mimeType: 'application/dash+xml',
            }],
          },
        },
      })
    })
    const requests = await installFixtureRoutes(page, directory)

    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent('https://fixture.sanye.test/valid-source')}`)
    try {
      await page.waitForFunction(() => {
        const video = document.querySelector('.anime-player-frame video')
        return video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime > 0.2
      }, null, { timeout: 30_000 })
    } catch (error) {
      const state = await playerState(page)
      throw new Error(`DASH 首帧未到达：${JSON.stringify({
        state,
        requests,
        consoleErrors,
        failedRequests,
        body: await page.locator('.anime-player-frame').innerText().catch(() => ''),
      }, null, 2)}\n${error.message}`)
    }
    const initial = await playerState(page)
    assert.ok(initial.videoWidth > 0, `首帧必须具有实际视频尺寸：${JSON.stringify(initial)}`)
    assert.equal(initial.dash?.audio.length, 2, `DASH 应提供两个真实音轨：${JSON.stringify(initial)}`)
    assert.equal(initial.dash?.text.length, 2, `DASH 应提供两个字幕轨：${JSON.stringify(initial)}`)
    assert.ok(requests.some(item => item.path === 'video-init.mp4'))
    assert.ok(requests.some(item => /^video-\d+\.m4s$/.test(item.path)))
    assert.ok(requests.some(item => /^audio-(?:ja|zh)-\d+\.m4s$/.test(item.path)))

    await page.locator('.anime-player-frame video').evaluate(video => { video.currentTime = 5 })
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      return video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        && !video.seeking && video.currentTime >= 4.5
    }, null, { timeout: 15_000 })

    const audioControl = page.locator('.anime-player-frame .art-control-audioTrack')
    const subtitleControl = page.locator('.anime-player-frame .art-control-subtitleTrack')
    await audioControl.waitFor({ state: 'attached', timeout: 15_000 })
    await subtitleControl.waitFor({ state: 'attached', timeout: 15_000 })
    await audioControl.locator('.art-selector-value').dispatchEvent('click')
    await audioControl.locator('.art-selector-item').filter({ hasText: /中文/ }).dispatchEvent('click')
    await page.waitForFunction(async () => {
      const moduleUrl = performance.getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/assets\/artplayer-[^/]+\.js(?:\?|$)/.test(url))
      const Artplayer = moduleUrl ? (await import(moduleUrl)).default : null
      return Artplayer?.instances?.[0]?.dash?.getCurrentTrackFor('audio')?.lang === 'zh'
    })

    await subtitleControl.locator('.art-selector-value').dispatchEvent('click')
    await subtitleControl.locator('.art-selector-item').filter({ hasText: /英语/ }).dispatchEvent('click')
    await page.waitForFunction(async () => {
      const moduleUrl = performance.getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/assets\/artplayer-[^/]+\.js(?:\?|$)/.test(url))
      const Artplayer = moduleUrl ? (await import(moduleUrl)).default : null
      const dash = Artplayer?.instances?.[0]?.dash
      return dash?.getCurrentTrackFor('text')?.lang === 'en'
    })
    const switched = await playerState(page)
    const preference = await page.evaluate(() => Object.values(
      JSON.parse(localStorage.getItem('sanye:playback:tracks:v1') || '{}'),
    ).at(-1))
    assert.equal(preference.audio.startsWith('zh|'), true)
    assert.equal(preference.subtitle.startsWith('en|'), true)

    await subtitleControl.locator('.art-selector-value').dispatchEvent('click')
    await subtitleControl.getByText('关闭字幕', { exact: true }).dispatchEvent('click')
    await page.waitForFunction(async () => {
      const moduleUrl = performance.getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/assets\/artplayer-[^/]+\.js(?:\?|$)/.test(url))
      const Artplayer = moduleUrl ? (await import(moduleUrl)).default : null
      return Artplayer?.instances?.[0]?.dash?.getCurrentTextTrackIndex() === -1
    })
    assert.notEqual(switched.notice, false, '切换轨道后应给出播放器提示')

    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent('https://fixture.sanye.test/missing-source')}`)
    await page.waitForFunction(() => {
      const frame = document.querySelector('.anime-player-frame')
      return frame && /DASH 线路不可用|线路不可用|重新加载/.test(frame.textContent || '')
    }, null, { timeout: 20_000 })

    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent('https://fixture.sanye.test/webm-source')}`)
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      return video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0
    }, null, { timeout: 20_000 })
    await page.locator('.anime-player-frame video').evaluate(video => { video.currentTime = 5 })
    await page.waitForFunction(() => {
      const video = document.querySelector('.anime-player-frame video')
      return video && !video.seeking && video.currentTime >= 4.5
    }, null, { timeout: 15_000 })
    assert.ok(requests.some(item => item.path === 'webm-init.webm'))
    assert.ok(requests.some(item => /^webm-\d+\.webm$/.test(item.path)))
    const unexpectedConsoleErrors = consoleErrors.filter(error =>
      !/Failed to load resource: the server responded with a status of (?:404|503)/.test(error))
    assert.deepEqual(unexpectedConsoleErrors, [], `PC DASH/WebM 不应有未捕获脚本错误`)
    const unexpectedFailedRequests = failedRequests.filter(item =>
      !item.includes('missing.mpd')
      && !(item.startsWith('net::ERR_ABORTED') && item.includes('fixture.sanye.test')))
    assert.deepEqual(unexpectedFailedRequests, [], `DASH/WebM 媒体请求不应失败`)
  } finally {
    await browser.close()
    if (!reusedDirectory) await rm(directory, { recursive: true, force: true })
  }
})
