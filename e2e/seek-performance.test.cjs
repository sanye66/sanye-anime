const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { createServer } = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5188'
const mediaOrigin = 'https://seek.example.test'
const output = path.resolve(__dirname, '../sanye_deploy/.local/seek-performance')
const fixture = path.resolve(__dirname, '../sanye_deploy/.local/realtime-interpolation/source-1080p.mp4')

test.before(async () => {
  await fs.mkdir(output, { recursive: true })
  let needMp4 = false, needHls = false
  try { await fs.access(fixture) } catch { needMp4 = true }
  try { await fs.access(path.join(output, 'stream.m3u8')) } catch { needHls = true }
  if (!needMp4 && !needHls) return
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage()
    await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
    await page.goto(origin)
    await page.exposeFunction('saveMedia', async (name, bytes) => {
      const target = name === 'source.mp4' ? fixture : path.join(output, path.basename(name))
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, Buffer.from(bytes))
    })
    await page.evaluate(async ({ needMp4, needHls }) => {
      const { FFmpeg } = await import('/node_modules/@ffmpeg/ffmpeg/dist/esm/index.js')
      const { interpolationAssets } = await import('/src/video/interpolation.ts')
      const engine = new FFmpeg()
      try {
        await engine.load(interpolationAssets)
        if (needMp4) {
          const status = await engine.exec(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '25', '-pix_fmt', 'yuv420p', 'source.mp4'], 180000)
          if (status !== 0) throw new Error('MP4 fixture generation failed')
          await window.saveMedia('source.mp4', Array.from(await engine.readFile('source.mp4')))
        }
        if (needHls) {
          const status = await engine.exec(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12', '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '60', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-f', 'hls', '-hls_time', '2', '-hls_list_size', '0', 'stream.m3u8'], 180000)
          if (status !== 0) throw new Error('HLS fixture generation failed')
          for (const file of await engine.listDir('/')) if (/^stream.*\.(ts|m3u8)$/.test(file.name)) await window.saveMedia(file.name, Array.from(await engine.readFile(file.name)))
        }
      } finally { engine.terminate() }
    }, { needMp4, needHls })
  } finally { await browser.close() }
}, { timeout: 240000 })

test('real ArtPlayer mouse and touch scrubs preview live and commit at most one final seek while retaining paused state', { timeout: 60000 }, async () => {
  await fs.mkdir(output, { recursive: true })
  const browser = await chromium.launch()
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, hasTouch: mobile, isMobile: mobile })
      await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
      await page.route('**/seek-fixture.mp4', route => route.fulfill({ path: fixture, contentType: 'video/mp4' }))
      await page.goto(origin)
      await page.evaluate(async () => {
        const { default: Artplayer } = await import('/node_modules/.vite/deps/artplayer.js')
        document.body.innerHTML = '<div id="seek-test" style="width:100%;max-width:960px;aspect-ratio:16/9"></div>'
        const url = URL.createObjectURL(await (await fetch('/seek-fixture.mp4')).blob())
        window.player = new Artplayer({ container: '#seek-test', url, muted: true, autoSize: false })
        await new Promise(resolve => player.video.addEventListener('loadeddata', resolve, { once: true }))
        window.seeks = []
        player.on('seek', (_actual, requested) => seeks.push(requested))
      })
      const bar = page.locator('.art-control-progress')
      const box = await bar.boundingBox()
      const duration = await page.evaluate(() => player.duration)
      const expected = duration * 0.7
      if (!mobile) {
        await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2)
        await page.mouse.down()
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 30 })
        await page.mouse.up()
      }
      const baseline = await page.evaluate(() => seeks.length)
      await page.evaluate(async () => {
        const { installSeekControl } = await import('/src/video/seekControl.ts')
        installSeekControl(player); seeks.length = 0
        window.started = 0; window.seekMs = null; window.seekEvents = 0
        window.dragStartTime = player.currentTime
        player.video.addEventListener('seeking', () => { started = performance.now(); seekEvents++ })
        player.video.addEventListener('seeked', () => { seekMs = performance.now() - started })
      })
      // 拖动期间允许预览定位（直接推进媒体元素），但不得提交播放器级定位。
      let dragged = null
      if (mobile) {
        const session = await page.context().newCDPSession(page)
        const y = box.y + box.height / 2
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width * 0.1, y }] })
        for (let i = 1; i <= 30; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width * (0.1 + 0.6 * i / 30), y }] })
        assert.equal(await page.evaluate(() => seeks.length), 0)
        dragged = await page.evaluate(() => ({ seeking: player.video.seeking, currentTime: player.currentTime }))
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2)
        await page.mouse.down()
        await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 30 })
        assert.equal(await page.evaluate(() => seeks.length), 0)
        dragged = await page.evaluate(() => ({ seeking: player.video.seeking, currentTime: player.currentTime }))
        await page.mouse.up()
      }
      // 快速甩动时预览定位允许落后指针，但画面必须朝目标推进而不是停在拖动前的位置。
      const startTime = await page.evaluate(() => dragStartTime)
      assert.ok(dragged.seeking || Math.abs(dragged.currentTime - expected) < Math.abs(startTime - expected),
        `拖动必须让画面朝目标推进：${JSON.stringify({ dragged, startTime, expected })}`)
      await page.waitForFunction(() => !player.video.seeking)
      await page.waitForFunction(target => !player.video.seeking && Math.abs(player.currentTime - target) < 0.35, expected)
      const result = await page.evaluate(() => ({ commits: seeks.length, previewSeeks: seekEvents,
        currentTime: player.currentTime, duration: player.duration, paused: player.video.paused, seekMs, width: player.video.videoWidth }))
      assert.ok(result.commits <= 1, `一次拖动最多提交一次定位，实际 ${result.commits}`)
      assert.ok(result.previewSeeks >= 1, '拖动期间必须先发生预览定位')
      assert.equal(result.paused, true)
      assert.equal(result.width, 1920)
      assert.ok(Math.abs(result.currentTime - expected) < 0.35, JSON.stringify(result))
      if (!mobile) assert.ok(baseline >= 25)
      await page.screenshot({ path: path.join(output, mobile ? 'mobile.png' : 'desktop.png') })
      await fs.writeFile(path.join(output, mobile ? 'mobile.json' : 'desktop.json'), JSON.stringify({ baseline, ...result }, null, 2))
      if (!mobile) {
        await page.evaluate(async () => { seeks.length = 0; await player.video.play() })
        await page.waitForFunction(() => !player.video.paused, null, { timeout: 3000 })
        await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2)
        await page.mouse.down()
        await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 10 })
        await page.evaluate(() => window.dispatchEvent(new Event('blur')))
        await page.mouse.up()
        await page.waitForFunction(() => !player.video.seeking && !player.video.paused, null, { timeout: 3000 })
        assert.deepEqual(await page.evaluate(() => ({ count: seeks.length, paused: player.video.paused })), { count: 0, paused: false })
        await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2)
        await page.mouse.down()
        await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 10 })
        await page.mouse.up()
        await page.waitForFunction(() => !player.video.seeking && !player.video.paused && player.currentTime >= 4 && player.currentTime < 5)
        assert.ok(await page.evaluate(() => seeks.length) <= 1)
      }
      await page.evaluate(() => player.destroy())
      await page.close()
    }
  } finally { await browser.close() }
})

test('enhanced video surface toggles playback without swallowing controls on mouse or touch', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, hasTouch: mobile, isMobile: mobile,
        ...(mobile ? { userAgent: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' } : {}) })
      await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
      await page.route('**/seek-fixture.mp4', route => route.fulfill({ path: fixture, contentType: 'video/mp4' }))
      await page.goto(origin)
      await page.evaluate(async () => {
        const { default: Artplayer } = await import('/node_modules/.vite/deps/artplayer.js')
        const { installPlaybackControl } = await import('/src/video/playbackControl.ts')
        document.body.innerHTML = '<div class="anime-player-frame" style="width:100%;max-width:960px;aspect-ratio:16/9"><div id="click-test" class="artplayer-container"></div></div>'
        const url = URL.createObjectURL(await (await fetch('/seek-fixture.mp4')).blob())
        window.player = new Artplayer({ container: '#click-test', url, muted: true, autoSize: false })
        installPlaybackControl(player)
        await new Promise(resolve => player.video.addEventListener('loadeddata', resolve, { once: true }))
        player.video.closest('.art-video-player').classList.add('sanye-realtime-interpolation-active')
        const canvas = document.createElement('canvas')
        canvas.className = 'realtime-interpolation-canvas'
        player.video.parentElement.append(canvas)
        window.videoClicks = 0
        window.doubleClicks = 0
        player.video.addEventListener('click', () => videoClicks++)
        player.on('dblclick', () => doubleClicks++)
      })
      const surface = page.locator('.art-video')
      const box = await surface.boundingBox()
      assert.equal(await page.evaluate(() => getComputedStyle(player.video).visibility), 'visible')
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      if (mobile) await page.touchscreen.tap(center.x, center.y)
      else await page.mouse.click(center.x, center.y)
      await page.waitForFunction(() => !player.video.paused && videoClicks === 1)
      await page.waitForTimeout(450)
      if (mobile) await page.touchscreen.tap(center.x, center.y)
      else await page.mouse.click(center.x, center.y)
      await page.waitForFunction(() => player.video.paused && videoClicks === 2)
      if (!mobile) {
        const controls = page.locator('.art-control-playAndPause')
        await controls.click()
        await page.waitForFunction(() => !player.video.paused)
        assert.equal(await page.evaluate(() => videoClicks), 2, 'control click must not bubble into video playback')
        await page.waitForTimeout(450)
        await page.mouse.dblclick(center.x, center.y, { delay: 50 })
        assert.equal(await page.evaluate(() => doubleClicks), 1)
      }
      await page.screenshot({ path: path.join(output, mobile ? 'mobile-click.png' : 'desktop-click.png') })
      await page.evaluate(() => player.destroy())
      await page.close()
    }
  } finally { await browser.close() }
})

test('backward unbuffered seek preempts an unrelated slow fragment', { timeout: 60000 }, async () => {
  const browser = await chromium.launch()
  try {
    const timings = []
    for (const fixed of [false, true]) {
      const page = await browser.newPage()
      let releaseSlow
      const slow = new Promise(resolve => { releaseSlow = resolve })
      let startedSlow
      const requested = new Promise(resolve => { startedSlow = resolve })
      await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
      await page.route('**/slow-seek/*', async route => {
        const name = path.basename(new URL(route.request().url()).pathname)
        if (name === 'stream5.ts') { startedSlow(); await slow }
        await route.fulfill({ path: path.join(output, name), contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl' }).catch(() => {})
      })
      await page.goto(origin)
      await page.evaluate(async fixed => {
        const { default: Hls } = await import('/node_modules/.vite/deps/hls__js.js')
        const video = document.createElement('video'); video.muted = true
        document.body.replaceChildren(video)
        window.slowVideo = video
        window.slowHls = new Hls({ startPosition: 8, maxBufferLength: 60 })
        slowHls.loadSource('/slow-seek/stream.m3u8'); slowHls.attachMedia(video)
        if (fixed) {
          const { installHlsSeekControl } = await import('/src/video/seekControl.ts')
          installHlsSeekControl(video, slowHls)
        }
      }, fixed)
      await requested
      await page.waitForFunction(() => slowVideo.readyState >= 2 && slowVideo.currentTime >= 8)
      await page.evaluate(() => {
        window.backwardStarted = performance.now(); window.backwardMs = null
        slowVideo.addEventListener('seeked', () => { backwardMs = performance.now() - backwardStarted }, { once: true })
        slowVideo.currentTime = 2.5
      })
      if (!fixed) {
        await page.waitForTimeout(1500)
        assert.equal(await page.evaluate(() => backwardMs), null, 'baseline waits for the unrelated download')
        releaseSlow()
      }
      await page.waitForFunction(() => backwardMs !== null, { }, { timeout: 3000 })
      const ms = await page.evaluate(() => backwardMs)
      timings.push({ fixed, ms })
      if (fixed) assert.ok(ms < 1500, `backward seek waited ${ms} ms`)
      releaseSlow()
      await page.evaluate(() => slowHls.destroy())
      await page.close()
    }
    await fs.writeFile(path.join(output, 'backward-seek.json'), JSON.stringify(timings, null, 2))
    console.log('BACKWARD_SEEK', timings)
  } finally { await browser.close() }
})

test('松开进度条后最终位置立即取代尚未完成的 HLS 预览', { timeout: 20000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  let releasePreview
  const previewGate = new Promise(resolve => { releasePreview = resolve })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const requests = []
    await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
    await page.route('**/scrub-wait/*', async route => {
      const name = path.basename(new URL(route.request().url()).pathname)
      requests.push(name)
      if (name === 'stream2.ts') await previewGate
      await route.fulfill({ path: path.join(output, name), contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl' })
        .catch(() => {})
    })
    await page.goto(origin)
    await page.evaluate(async () => {
      const { default: Artplayer } = await import('/node_modules/.vite/deps/artplayer.js')
      const { default: Hls } = await import('/node_modules/.vite/deps/hls__js.js')
      const { installSeekControl, installHlsSeekControl } = await import('/src/video/seekControl.ts')
      document.body.innerHTML = '<div id="seek-test" style="width:960px;aspect-ratio:16/9"></div>'
      window.player = new Artplayer({ container: '#seek-test', url: '/scrub-wait/stream.m3u8', type: 'm3u8', muted: true,
        customType: { m3u8(video, url, art) {
          const hls = new Hls({ maxBufferLength: 1, maxMaxBufferLength: 2 })
          hls.loadSource(url)
          hls.attachMedia(video)
          installHlsSeekControl(video, hls)
          art.on('destroy', () => hls.destroy())
        } },
      })
      installSeekControl(player)
    })
    await page.waitForFunction(() => player.video.readyState >= 2)
    const bar = page.locator('.art-control-progress')
    const box = await bar.boundingBox()
    const duration = await page.evaluate(() => player.duration)
    const x = seconds => box.x + box.width * seconds / duration
    const y = box.y + box.height / 2
    const preview = page.waitForRequest('**/scrub-wait/stream2.ts', { timeout: 3500 })
    await page.mouse.move(x(4.5), y)
    await page.mouse.down()
    await preview
    assert.equal(await page.evaluate(() => player.video.seeking), true)
    await page.mouse.move(x(9), y)
    const finalRequest = page.waitForRequest('**/scrub-wait/stream4.ts', { timeout: 3000 })
    await page.evaluate(() => { window.releasedAt = performance.now() })
    await page.mouse.up()
    await finalRequest
    await page.waitForFunction(() => !player.video.seeking && Math.abs(player.currentTime - 9) < 0.25, null, { timeout: 3000 })
    assert.equal(await page.evaluate(() => player.video.paused), true)
    assert.equal(requests.filter(name => name === 'stream4.ts').length, 1)
    const recoveryMs = await page.evaluate(() => performance.now() - window.releasedAt)
    await fs.writeFile(path.join(output, 'final-scrub-preempts-preview.json'), JSON.stringify({ recoveryMs, requests }, null, 2))
  } finally {
    releasePreview()
    await browser.close()
  }
})

test('HLS 起播时持续等待首个分片，播放卡顿计时器不会重新请求它', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  let releaseFragment
  const fragmentGate = new Promise(resolve => { releaseFragment = resolve })
  try {
    const page = await browser.newPage()
    const media = `${mediaOrigin}/slow-start/stream.m3u8`
    let firstRequests = 0
    const firstRequest = page.waitForRequest('**/slow-start/stream0.ts')
    await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
    await page.route('**/api/v1/anime/external-preview?*', route => route.fulfill({ json: { code: 0, data: {
      title: '慢分片起播验收片', type: '电影', tags: [], episodes: [
        { id: 901, episodeNo: 1, title: '正片', playbackUrl: media, mimeType: 'application/vnd.apple.mpegurl' },
      ],
    } } }))
    await page.route('**/slow-start/*', async route => {
      const name = path.basename(new URL(route.request().url()).pathname)
      if (name === 'stream0.ts') {
        firstRequests += 1
        if (firstRequests === 1) await fragmentGate
      }
      await route.fulfill({ path: path.join(output, name), contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
        headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } })
    })
    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(media)}`)
    await firstRequest
    await page.clock.install()
    await page.locator('.anime-player-frame video').evaluate(video => {
      void video.play().catch(() => undefined)
      video.dispatchEvent(new Event('pause'))
      video.dispatchEvent(new Event('waiting'))
    })
    await page.clock.fastForward(10_500)
    const restarted = await page.getByText('网络较慢，正在重试…', { exact: true }).count()
    assert.equal(restarted, 0, '首帧前不应由播放卡顿逻辑重连')
    releaseFragment()
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.2)
    assert.equal(firstRequests, 1, '首次请求应持续到收完首个分片')
  } finally {
    releaseFragment()
    await browser.close()
  }
})

test('正在接收首分片时保留起播提示，停滞时显示重新加载', { timeout: 50000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  const fragment = await fs.readFile(path.join(output, 'stream0.ts'))
  let firstResponse
  const server = createServer(async (request, response) => {
    const name = path.basename(request.url)
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Content-Type', name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl')
    if (name === 'stream0.ts') {
      if (request.url.startsWith('/no-data/')) return
      response.setHeader('Content-Length', fragment.length)
      response.write(fragment.subarray(0, fragment.length >> 1))
      firstResponse = response
      return
    }
    try { response.end(await fs.readFile(path.join(output, name))) } catch { response.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const serverOrigin = `http://127.0.0.1:${server.address().port}`
    for (const outcome of ['finish', 'stall', 'no-data']) {
      const media = `${serverOrigin}/${outcome}/stream.m3u8`
      const page = await browser.newPage()
      const firstRequest = page.waitForRequest(`**/${outcome}/stream0.ts`, { timeout: 6000 })
      await page.clock.install()
      await page.addInitScript(() => {
        window.firstFragmentBytes = 0
        const open = XMLHttpRequest.prototype.open
        XMLHttpRequest.prototype.open = function (method, url, ...options) {
          if (String(url).endsWith('/stream0.ts')) this.addEventListener('progress', event => { window.firstFragmentBytes = event.loaded })
          return open.call(this, method, url, ...options)
        }
      })
      await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
      await page.route('**/api/v1/anime/external-preview?*', route => route.fulfill({ json: { code: 0, data: {
        title: '首分片传输验收片', type: '电影', tags: [], episodes: [
          { id: 901, episodeNo: 1, title: '正片', playbackUrl: media, mimeType: 'application/vnd.apple.mpegurl' },
        ],
      } } }))
      await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(`${mediaOrigin}/slow-start`)}`)
      await firstRequest
      const loading = page.getByText('当前线路连接较慢', { exact: true })
      const reload = page.getByRole('button', { name: '重新加载', exact: true })
      if (outcome === 'no-data') {
        await page.clock.fastForward(15_500)
        await reload.waitFor({ timeout: 2500 })
        await page.close()
        continue
      }
      await page.waitForFunction(() => window.firstFragmentBytes > 0, null, { polling: 100, timeout: 6000 })
      await page.clock.fastForward(15_500)
      assert.equal(await loading.count(), 1, '首分片已有数据时继续显示加载')
      assert.equal(await reload.count(), 0)
      if (outcome === 'finish') {
        firstResponse.end(fragment.subarray(fragment.length >> 1))
        await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.2)
        assert.equal(await reload.count(), 0)
      } else {
        await page.clock.fastForward(5_500)
        await reload.waitFor({ timeout: 2500 })
      }
      await page.close()
    }
  } finally {
    await browser.close()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})

test('桌面播放器控制栏随可用宽度换行，设置和全屏可点按', { timeout: 30000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage()
    const media = `${mediaOrigin}/narrow-player/stream.m3u8`
    await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
    await page.route('**/api/v1/anime/external-preview?*', route => route.fulfill({ json: { code: 0, data: {
      title: '控制栏排版验收片', type: '电影', tags: [], episodes: [
        { id: 901, episodeNo: 1, title: '正片', playbackUrl: media, mimeType: 'application/vnd.apple.mpegurl' },
      ],
    } } }))
    await page.route('**/narrow-player/*', route => {
      const name = path.basename(new URL(route.request().url()).pathname)
      return route.fulfill({ path: path.join(output, name), headers: { 'Access-Control-Allow-Origin': '*' },
        contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl' })
    })
    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(media)}`)
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.1)
    const frame = page.locator('.anime-player-frame')
    await frame.locator('video').evaluate(video => video.pause())
    for (const width of [1280, 800, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await frame.hover()
      const clipped = await frame.evaluate(frame => {
        const outer = frame.getBoundingClientRect()
        return [...frame.querySelectorAll('.art-controls .art-control')].filter(control => {
          if (!control.getClientRects().length) return false
          const rect = control.getBoundingClientRect()
          return rect.left < outer.left - 1 || rect.right > outer.right + 1 || rect.top < outer.top - 1 || rect.bottom > outer.bottom + 1
        }).map(control => control.className)
      })
      assert.deepEqual(clipped, [], `宽度 ${width} 有控件被裁切`)
      await frame.locator('.art-control-fullscreen').click({ trial: true, timeout: 2500 })
      await frame.locator('.art-control-setting').click({ timeout: 2500 })
      await frame.locator('.art-settings').waitFor({ state: 'visible' })
      await frame.locator('.art-control-setting').click({ timeout: 2500 })
      for (const name of ['interpolation', 'anime4k', 'localSubtitle']) {
        const selector = frame.locator(`.art-control-${name}`)
        await selector.hover()
        const list = selector.locator('.art-selector-list')
        await page.waitForFunction(control => {
          const menu = control.querySelector('.art-selector-list')
          return menu && getComputedStyle(menu).opacity === '1'
        }, await selector.elementHandle(), { timeout: 2500 })
        assert.equal(await list.evaluate(menu => {
          const frame = menu.closest('.anime-player-frame').getBoundingClientRect()
          const box = menu.getBoundingClientRect()
          return box.left >= frame.left && box.right <= frame.right && box.top >= frame.top
        }), true, `${width} 像素下 ${name} 菜单完整显示`)
        const choices = list.locator('.art-selector-item')
        await choices.first().click({ trial: true, timeout: 2500 })
        if (width === 320) await choices.last().click({ trial: true, timeout: 2500 })
      }
    }
    const subtitleMenu = frame.locator('.art-control-localSubtitle')
    const chooser = page.waitForEvent('filechooser')
    await subtitleMenu.getByText('导入本地字幕', { exact: true }).click()
    await (await chooser).setFiles([])
    await page.mouse.move(0, 0)
    const rate = frame.locator('.art-control-interpolation')
    const trigger = rate.locator('.art-selector-value')
    await trigger.focus()
    assert.equal(await trigger.evaluate(node => document.activeElement === node), true, '帧率入口可获键盘焦点')
    await page.keyboard.press('Enter')
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
    assert.equal(await rate.locator('.art-selector-item.art-current').evaluate(node => document.activeElement === node), true)
    await page.keyboard.press('Home')
    await page.keyboard.press('Enter')
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    assert.equal(await rate.locator('.art-selector-item.art-current').textContent(), '原始')
    assert.equal(await trigger.evaluate(node => document.activeElement === node), true)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    assert.equal(await trigger.evaluate(node => document.activeElement === node), true)
    await page.keyboard.press('Tab')
    const nextFocus = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 180))
    assert.ok(nextFocus && !nextFocus.startsWith('<body'), nextFocus)
    const play = frame.getByRole('button', { name: '播放', exact: true })
    await play.focus({ timeout: 2000 })
    await page.keyboard.press('Enter')
    await frame.getByRole('button', { name: '暂停', exact: true }).waitFor({ timeout: 3000 })
    assert.equal(await frame.locator('video').evaluate(video => video.paused), false)
    await page.keyboard.press('Space')
    await play.waitFor({ timeout: 3000 })
    assert.equal(await frame.locator('video').evaluate(video => video.paused), true)
    const full = frame.getByRole('button', { name: '网页全屏', exact: true })
    await full.focus()
    await page.keyboard.press('Enter')
    const webFullscreen = page.locator('.art-fullscreen-web')
    await webFullscreen.waitFor({ timeout: 3000 })
    assert.equal(await webFullscreen.locator('.art-control-fullscreenWeb').evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Enter')
    await webFullscreen.waitFor({ state: 'hidden', timeout: 3000 })
    assert.equal(await full.evaluate(node => node === document.activeElement), true)
    const volume = frame.locator('.art-control-volume')
    const wasMuted = await frame.locator('video').evaluate(video => video.muted)
    await volume.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(muted => document.querySelector('video')?.muted === muted, !wasMuted)
    await frame.getByRole('button', { name: wasMuted ? '静音' : '取消静音', exact: true }).waitFor({ timeout: 3000 })
    const settings = frame.locator('.art-control-setting')
    await settings.focus()
    await page.keyboard.press('Enter')
    await frame.locator('.art-settings').waitFor({ state: 'visible' })
    await page.keyboard.press('Enter')
    await frame.locator('.art-settings').waitFor({ state: 'hidden' })
  } finally { await browser.close() }
})

test('单线路 HLS 定位久等后可重试，第一片从目标下载并恢复原播放意图', { timeout: 45000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  let releaseObsolete
  const obsolete = new Promise(resolve => { releaseObsolete = resolve })
  try {
    for (const wasPlaying of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
      const requests = []
      const media = `${mediaOrigin}/seek-retry/stream.m3u8`
      await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
      await page.route('**/api/v1/anime/external-preview?*', route => route.fulfill({ json: { code: 0, data: {
        title: '定位重试验收片', type: '电影', tags: [], episodes: [
          { id: 901, episodeNo: 1, title: '正片', playbackUrl: media, mimeType: 'application/vnd.apple.mpegurl' },
        ],
      } } }))
      await page.route('**/seek-retry/*', async route => {
        const name = path.basename(new URL(route.request().url()).pathname)
        requests.push(name)
        const attempts = requests.filter(item => item === 'stream.m3u8').length
        if (attempts === 1 && (name === 'stream1.ts' || name === 'stream4.ts')) await obsolete
        await route.fulfill({ path: path.join(output, name), contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
          headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } }).catch(() => {})
      })
      await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(media)}`)
      await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.2)
      const video = page.locator('.anime-player-frame video')
      if (!wasPlaying) await video.evaluate(element => element.pause())
      await page.clock.install()
      const bar = page.locator('.art-control-progress')
      const box = await bar.boundingBox()
      const duration = await video.evaluate(element => element.duration)
      assert.ok(box && duration > 9)
      const firstTargetRequest = page.waitForRequest('**/seek-retry/stream4.ts')
      await page.mouse.click(box.x + box.width * 8.6 / duration, box.y + box.height / 2)
      await firstTargetRequest
      await page.waitForFunction(() => document.querySelector('video')?.seeking)
      await page.clock.fastForward(600)
      const retry = page.getByRole('button', { name: '重试定位', exact: true })
      assert.equal(await retry.count(), 0)
      await page.clock.fastForward(7600)
      await retry.waitFor({ timeout: 3500 })
      const touchTarget = await retry.boundingBox()
      assert.ok(touchTarget?.height >= 44)
      await retry.focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(wasPlaying => {
        const element = document.querySelector('video')
        return element && !element.seeking && element.readyState >= 2
          && element.currentTime >= 8.3 && element.currentTime < 10.5 && element.paused === !wasPlaying
      }, wasPlaying, { timeout: 9500 })
      const secondManifest = requests.lastIndexOf('stream.m3u8')
      assert.ok(secondManifest > 0, '只重建一次播放器')
      assert.equal(requests[secondManifest + 1], 'stream4.ts', '重新定位直接取目标分片')
      assert.equal(await retry.count(), 0)
      assert.equal(await page.locator('.anime-player-frame').evaluate(frame => frame === document.activeElement), true,
        '键盘触发重试后，焦点应停留在播放器')
      await page.close()
    }
  } finally {
    releaseObsolete()
    await browser.close()
  }
})

test('fragment cache avoids repeat network requests and handles ranges, eviction, abort, live and no-store', { timeout: 60000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    let requests = 0
    await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
    await page.route('**/cache-fragment/**', async route => {
      requests++
      await new Promise(resolve => setTimeout(resolve, 150))
      await route.fulfill({ body: Buffer.alloc(32, 7), contentType: 'application/octet-stream', headers: { 'Cache-Control': route.request().url().includes('private') ? 'no-store' : 'max-age=600' } })
    })
    await page.goto(origin)
    const result = await page.evaluate(async () => {
      const { default: Hls } = await import('/node_modules/.vite/deps/hls__js.js')
      const { createFragmentCache } = await import('/src/video/hlsFragmentCache.ts')
      let vod = true
      const cache = createFragmentCache(Hls, () => vod, 64)
      const config = { loadPolicy: Hls.DefaultConfig.fragLoadPolicy.default, timeout: 5000, maxRetry: 0, retryDelay: 0, maxRetryDelay: 0 }
      const load = (name, extra = {}, abort = false) => new Promise((resolve, reject) => {
        const loader = new cache.Loader(Hls.DefaultConfig)
        const start = performance.now()
        loader.load({ url: `${location.origin}/cache-fragment/${name}`, responseType: 'arraybuffer', ...extra }, config, {
          onSuccess: response => { const data = response.data; loader.destroy(); resolve({ ms: performance.now() - start, data: [...new Uint8Array(data)] }); structuredClone(data, { transfer: [data] }) },
          onError: reject, onTimeout: reject,
          onAbort: () => { loader.destroy(); resolve({ aborted: true }) },
        })
        if (abort) loader.abort()
      })
      const cold = await load('a'), hot = await load('a')
      const abort = await load('a', {}, true)
      await load('a', { rangeStart: 32, rangeEnd: 64 })
      await load('b')
      const evicted = await load('a')
      await load('private'); await load('private')
      vod = false; await load('a'); await load('a')
      vod = true; cache.clear(); await load('a')
      return { cold, hot, abort, evicted }
    })
    assert.equal(requests, 9)
    assert.deepEqual(result.cold.data, result.hot.data)
    assert.ok(result.cold.ms >= 140)
    assert.ok(result.hot.ms < result.cold.ms / 2)
    assert.ok(result.evicted.ms >= 140)
    assert.deepEqual(result.abort, { aborted: true })
    await fs.mkdir(output, { recursive: true })
    await fs.writeFile(path.join(output, 'fragment-cache.json'), JSON.stringify({ requests, ...result }, null, 2))
  } finally { await browser.close() }
})

test('detail page HLS decodes and resumes interpolation after cached seek with no repeat fragment request', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const requests = []
    await page.route('**/api/v1/**', route => route.fulfill({ status: 503, body: '' }))
    await page.route('**/api/v1/anime/external-preview?*', route => route.fulfill({ json: { code: 0, message: 'ok', data: {
      title: '拖动定位测试', originalTitle: '', type: '电影', tags: [], episodes: [{ id: 901, episodeNo: 1, title: '测试片段', playbackUrl: `${mediaOrigin}/seek-hls/stream.m3u8`, mimeType: 'application/vnd.apple.mpegurl' }],
    } } }))
    await page.route('**/seek-hls/*', async route => {
      const name = path.basename(new URL(route.request().url()).pathname)
      if (name.endsWith('.ts')) { requests.push(name); await new Promise(resolve => setTimeout(resolve, 150)) }
      await route.fulfill({ path: path.join(output, name), contentType: name.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl',
        headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=600' } })
    })
    await page.goto(`${origin}/watch/external?sourceUrl=${encodeURIComponent(mediaOrigin + '/seek-hls/stream.m3u8')}`)
    await page.waitForFunction(() => { const video = document.querySelector('video'); return video && video.currentTime > 0.5 && video.buffered.length && video.buffered.end(video.buffered.length - 1) > 11.5 })
    await page.waitForSelector('.sanye-realtime-interpolation-active', { timeout: 15000 })
    await page.evaluate(async () => {
      const artModule = performance.getEntriesByType('resource').find(entry => entry.name.includes('/artplayer.js?'))
      const { default: Artplayer } = await import(artModule.name)
      window.player = Artplayer.instances[0]
      window.detailSeeks = 0
      window.hlsStartLoads = 0
      const startLoad = player.hls.startLoad.bind(player.hls)
      player.hls.startLoad = (...args) => { hlsStartLoads++; return startLoad(...args) }
      player.on('seek', () => detailSeeks++)
    })
    const progress = page.locator('.art-control-progress')
    const progressBox = await progress.boundingBox()
    const duration = await page.evaluate(() => player.duration)
    await page.mouse.move(progressBox.x + progressBox.width * 0.2, progressBox.y + progressBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(progressBox.x + progressBox.width * 0.35, progressBox.y + progressBox.height / 2, { steps: 20 })
    await page.evaluate(() => { window.scrubReleasedAt = performance.now() })
    await page.mouse.up()
    await page.waitForFunction(target => !player.video.seeking && Math.abs(player.currentTime - target) < 0.35, duration * 0.35)
    await page.waitForFunction(() => !document.querySelector('.art-video-player')?.classList.contains('sanye-media-pending'))
    const scrubRecoveryMs = await page.evaluate(() => performance.now() - scrubReleasedAt)
    assert.equal(await page.evaluate(() => hlsStartLoads), 0, '缓存命中的拖动不得重启 HLS 加载')
    assert.ok(await page.evaluate(() => detailSeeks) <= 1, '缓存命中的拖动最多提交一次播放器级定位')
    const bufferedDirections = []
    for (const [direction, fraction] of [['backward', 0.15], ['forward', 0.55]]) {
      const requestCount = requests.length
      await page.mouse.move(progressBox.x + progressBox.width * 0.35, progressBox.y + progressBox.height / 2)
      await page.mouse.down()
      await page.mouse.move(progressBox.x + progressBox.width * fraction, progressBox.y + progressBox.height / 2, { steps: 12 })
      await page.evaluate(() => { window.scrubReleasedAt = performance.now() })
      await page.mouse.up()
      await page.waitForFunction(target => !player.video.seeking && Math.abs(player.currentTime - target) < 0.35
        && player.video.readyState >= 2 && !player.video.closest('.art-video-player').classList.contains('sanye-media-pending'),
        duration * fraction)
      const measured = await page.evaluate(() => ({ ms: performance.now() - scrubReleasedAt,
        time: player.currentTime, duration: player.duration, startLoads: hlsStartLoads }))
      assert.equal(measured.startLoads, 0, 'buffered seeks must not restart HLS in either direction')
      assert.equal(requests.length, requestCount, 'buffered seeks must not repeat downloads')
      assert.ok(measured.ms < 1000 && Math.abs(measured.time - measured.duration * fraction) < 1, JSON.stringify(measured))
      bufferedDirections.push({ direction, ...measured })
    }
    const before = requests.length
    await page.evaluate(async () => {
      const { default: Hls } = await import('/node_modules/.vite/deps/hls__js.js')
      const hls = player.hls
      player.video.pause(); hls.stopLoad()
      await new Promise(resolve => { hls.once(Hls.Events.BUFFER_FLUSHED, resolve); hls.trigger(Hls.Events.BUFFER_FLUSHING, { startOffset: 0, endOffset: Infinity }) })
      window.seekStart = performance.now()
      player.video.currentTime = 6.5
      hls.startLoad(6.5)
      await player.video.play()
    })
    await page.waitForFunction(() => player.currentTime >= 6.7 && !player.video.seeking && player.video.videoWidth === 640)
    await page.waitForSelector('.sanye-realtime-interpolation-active')
    const result = await page.evaluate(() => ({ recoveryMs: performance.now() - seekStart, time: player.currentTime, readyState: player.video.readyState }))
    assert.equal(requests.length, before, 'warm fragments must be reused even after MediaSource buffer eviction')
    assert.ok(before >= 6)
    await page.screenshot({ path: path.join(output, 'detail-hls.png') })
    await fs.writeFile(path.join(output, 'detail-hls.json'), JSON.stringify({ scrubRecoveryMs, bufferedDirections, before, after: requests.length, ...result }, null, 2))
    const detailBox = await page.locator('.anime-player-frame .art-video').boundingBox()
    const detailCenter = { x: detailBox.x + detailBox.width / 2, y: detailBox.y + detailBox.height / 2 }
    await page.mouse.click(detailCenter.x, detailCenter.y)
    await page.waitForFunction(() => player.video.paused)
    await page.waitForTimeout(450)
    await page.mouse.click(detailCenter.x, detailCenter.y)
    await page.waitForFunction(() => !player.video.paused)
    await page.evaluate(async () => {
      const video = player.video
      const paused = new Promise(resolve => video.addEventListener('pause', resolve, { once: true }))
      video.pause()
      await paused
      Object.defineProperty(video, 'seeking', { configurable: true, value: true })
      video.dispatchEvent(new Event('seeking'))
    })
    const seekNotice = page.locator('.player-buffering-overlay').filter({ hasText: '正在跳转到所选进度' })
    await seekNotice.waitFor({ timeout: 3000 })
    await seekNotice.screenshot({ path: path.join(output, 'detail-hls-seek-waiting.png') })
    await page.evaluate(() => {
      delete player.video.seeking
      player.video.dispatchEvent(new Event('seeked'))
    })
    await seekNotice.waitFor({ state: 'hidden' })
    await page.evaluate(() => player.destroy())
  } finally { await browser.close() }
})
