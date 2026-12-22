const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { chromium } = require('playwright')
const { createRequire } = require('node:module')
const ts = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))('typescript')
const routeScope = { exports: {} }
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/playbackRoute.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, routeScope)
const { androidPlaybackRoute } = routeScope.exports
const source = fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/androidApp.vue'), 'utf8').match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1]
const parsed = ts.createSourceFile('androidApp.ts', source, ts.ScriptTarget.Latest, true)
function loadFunctions(scope, names) {
  const body = parsed.statements.filter(statement => ts.isFunctionDeclaration(statement) && names.includes(statement.name?.text)).map(statement => statement.getText(parsed)).join('\n')
  scope.androidPlaybackRoute ??= androidPlaybackRoute
  scope.recordExperience ??= () => {}
  scope.nativeRetryAvailable ??= { value: false }
  vm.createContext(scope)
  vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  return scope
}
function progressFixture() {
  const writes = []
  const item = { url: 'https://source.example.org/show', title: '测试作品', sourceContext: { content: '规则', sourceIndex: 0 } }
  const record = (position, lineId = 'one', updatedAt = 1) => ({ mediaUrl: item.url, episodeId: 'ep1', lineId, sourceContext: item.sourceContext, positionSeconds: position, durationSeconds: 1200, completed: false, updatedAt })
  const scope = loadFunctions({
    selected: { value: item }, video: { value: { currentTime: 10, duration: 1200, seeking: false, paused: true } },
    history: { value: [record(900)] }, playbackGeneration: 1, explicitSeekGeneration: -1, explicitSeekSequence: 0,
    activeEpisodeId: { value: 'ep1' }, activeLineId: { value: 'one' }, activeEpisodeTitle: { value: '第1集' }, activeCoverUrl: { value: '' },
    downloadedPlaybackUrl: '', seekMax: { value: 1200 }, seekDragging: { value: false }, seekingPlayback: { value: false }, playbackSeconds: { value: 10 },
    playbackEnded: { value: false }, pendingSeekTarget: null, motionGuardResumeAt: 0, performance: { now: () => 0 }, motionStability: { reset() {} },
    cancelAutoNext() {}, syncPlaybackDuration() {}, scheduleChromeHide() {}, enhancementSession: null,
    clearSeekRetry() {}, hls: null,
    clearPlaybackStallWatchdog() {}, armPlaybackStallWatchdog() {}, progressQueue: Promise.resolve(),
    section: { value: 'detail' }, displayText: value => value, safeCoverUrl: value => value, withNativeTimeout: promise => promise,
    androidCatalog: { recordProgress: async entry => { writes.push(entry); return { item: { ...entry, updatedAt: 2 + writes.length } } } },
    persistSourceContext() {}, historySourceBindingKey() {}, notifyOnce() {},
  }, ['persistProgress', 'safeLabel', 'sameHistorySource', 'bestHistoryRecord', 'commitSeekTo', 'onSeekSettled'])
  return { scope, writes, record, item }
}
test('安卓 HLS 定位重试只重启目标分片，旧会话计时器不能显示按钮', () => {
  const calls = []
  let fire
  const element = { seeking: true, paused: true }
  const scope = loadFunctions({
    video: { value: element }, seekDragging: { value: false }, seekRetryAvailable: { value: false },
    seekRetryTimer: undefined, playbackGeneration: 1, playbackSeconds: { value: 37 },
    hls: { stopLoad: () => calls.push('stop'), startLoad: position => calls.push(position) },
    window: { setTimeout(callback, delay) { assert.equal(delay, 8000); fire = callback; return 1 }, clearTimeout() {} },
    document: { activeElement: null }, seekBar: { value: null },
  }, ['clearSeekRetry', 'armSeekRetry', 'retryHlsSeek'])
  scope.armSeekRetry(element)
  scope.playbackGeneration++
  fire()
  assert.equal(scope.seekRetryAvailable.value, false)
  scope.armSeekRetry(element)
  fire()
  assert.equal(scope.seekRetryAvailable.value, true)
  scope.retryHlsSeek({ currentTarget: {} })
  scope.retryHlsSeek({ currentTarget: {} })
  assert.deepEqual(calls, ['stop', 37])
  assert.equal(element.paused, true)
  element.seeking = false
  fire()
  assert.equal(scope.seekRetryAvailable.value, false)
})
test('异常回退仍受保护，明确回拖保存并覆盖跨线路旧进度，下一次异常回退继续受保护', async () => {
  const { scope, writes, record, item } = progressFixture()
  await scope.persistProgress()
  assert.equal(writes.length, 0)
  scope.video.value.currentTime = 900
  scope.history.value.push(record(950, 'two', 0))
  scope.commitSeekTo(200)
  await scope.progressQueue
  assert.equal(writes[0].positionSeconds, 200)
  assert.equal(scope.bestHistoryRecord(item.url, 'ep1').positionSeconds, 200)
  scope.video.value.currentTime = 5
  await scope.persistProgress()
  assert.equal(writes.length, 1)
})
test('主动定位到零秒可保存，取消拖动不授予回退覆盖权限，定位异常不保存虚假目标', async () => {
  const zero = progressFixture()
  zero.scope.commitSeekTo(0)
  await zero.scope.progressQueue
  assert.equal(zero.writes[0].positionSeconds, 0)
  const cancelled = progressFixture()
  cancelled.scope.commitSeekTo(10, false)
  await cancelled.scope.progressQueue
  assert.equal(cancelled.writes.length, 0)
  const rejected = progressFixture()
  Object.defineProperty(rejected.scope.video.value, 'currentTime', { get: () => 900, set: () => { throw Error('无法定位') } })
  rejected.scope.commitSeekTo(20)
  await rejected.scope.progressQueue
  assert.equal(rejected.writes[0].positionSeconds, 900)
  assert.equal(rejected.scope.explicitSeekGeneration, -1)
})
test('等待媒体落位后保存真实位置，旧播放代次的拖动不会覆盖新会话', async () => {
  const { scope, writes } = progressFixture()
  scope.video.value.seeking = true
  scope.commitSeekTo(180)
  assert.equal(writes.length, 0)
  scope.video.value.seeking = false
  scope.onSeekSettled()
  await scope.progressQueue
  assert.equal(writes[0].positionSeconds, 180)
  scope.video.value.seeking = true
  scope.commitSeekTo(50)
  scope.playbackGeneration++
  scope.video.value.currentTime = 180
  scope.video.value.seeking = false
  scope.onSeekSettled()
  await scope.progressQueue
  assert.equal(writes.at(-1).positionSeconds, 180)
})
test('旧桥接省略来源字段时仍保留当前来源，后续跨线续播能选中主动回拖的新记录', async () => {
  const { scope, item } = progressFixture()
  scope.androidCatalog.recordProgress = async entry => ({ item: { ...entry, sourceContext: undefined, updatedAt: 5 } })
  scope.commitSeekTo(150)
  await scope.progressQueue
  assert.equal(scope.bestHistoryRecord(item.url, 'ep1').positionSeconds, 150)
  assert.deepEqual(scope.history.value[0].sourceContext, item.sourceContext)
})
test('重复选集标识按线路取请求头，带请求头的 MP4 与 HLS 交给原生播放器', async () => {
  for (const type of ['mp4', 'hls']) {
    const calls = []
    const item = { url: 'https://source.example.org/show', title: '测试' }
    const scope = loadFunctions({
      playbackType: () => type, nativePlaybackPosition: undefined, video: { value: null }, episodeRequest: 0,
      sourceLoading: { value: false }, selected: { value: null }, activeSourceEpisode: () => ({}),
      sourcePreview: { value: { episodes: [{ id: 'ep1', lineId: 'one', requestHeaders: { Referer: 'https://wrong.example.org/' } }, { id: 'ep1', lineId: 'two', requestHeaders: { Referer: 'https://right.example.org/' } }] } },
      switchingLine: { value: false }, activePlaybackUrl: { value: '' }, warmMediaHost() {}, persistProgress: async () => {},
      disposePlayer() {}, retainedNativeId: '', nativePlaybackAvailable: () => true, playbackGeneration: 1,
      downloadedPlaybackUrl: '', downloadedPlaybackId: '', offlineResumePosition: 0, activeEpisodeId: { value: '' }, activeEpisodeTitle: { value: '' }, activeLineId: { value: '' },
      playerError: { value: '' }, lastSavedAt: 0, nativePlaybackActive: { value: false }, settings: { value: { autoPlay: true } },
      nativeLineFailure: { value: undefined },
      loadHlsModule: async () => ({}), inlineMediaAvailable: () => false, prewarmInlineManifest() {}, prefetchHlsManifest() {},
      startMedia3Playback: async (...args) => calls.push(args),
    }, ['watch'])
    await scope.watch(item, `https://cdn.example.org/video.${type}`, 'ep1', '第1集', 'two')
    assert.equal(calls.length, 1)
    assert.equal(scope.nativePlaybackActive.value, true)
    assert.equal(scope.activeLineId.value, 'two')
    scope.sourcePreview.value.episodes[1].requestHeaders = {}
    scope.inlineMediaAvailable = () => false
    scope.nextTick = async () => {}
    scope.selected.value = null
    await scope.watch(item, `https://cdn.example.org/plain.${type}`, 'ep1', '第1集', 'two')
    assert.equal(calls.length, 1, '无请求头的线路保持内嵌播放')
  }
})
test('原生能力缺失时明确提示请求头不受支持，不向 video 静默发送缺头请求', async () => {
  const scope = loadFunctions({
    playbackType: () => 'mp4', nativePlaybackPosition: undefined, video: { value: null }, episodeRequest: 0,
    sourceLoading: { value: false }, selected: { value: null }, activeSourceEpisode: () => ({}),
    sourcePreview: { value: { episodes: [{ id: 'ep1', lineId: 'main', requestHeaders: { Referer: 'https://source.example.org/' } }] } },
    switchingLine: { value: false }, activePlaybackUrl: { value: '' }, warmMediaHost() {}, persistProgress: async () => {},
    disposePlayer() {}, retainedNativeId: '', nativePlaybackAvailable: () => false, playbackGeneration: 1,
    downloadedPlaybackUrl: '', downloadedPlaybackId: '', offlineResumePosition: 0, activeEpisodeId: { value: '' }, activeEpisodeTitle: { value: '' }, activeLineId: { value: '' },
    playerError: { value: '' }, lastSavedAt: 0,
      settings: { value: { autoPlay: true, backgroundPlayback: false } },
  }, ['watch'])
  await scope.watch({ url: 'https://source.example.org/show' }, 'https://cdn.example.org/video.mp4', 'ep1')
  assert.match(scope.playerError.value, /请求头/)
})
test('浏览器实际回拖后退出保存新位置，带头线路真实打开 Media3 并传递当前线路请求头', { timeout: 30000 }, async () => {
  const { createServer } = require('node:http')
  const root = path.resolve(__dirname, '../sanye_client/dist-android')
  const server = createServer((request, response) => {
    const target = path.resolve(root, '.' + new URL(request.url, 'http://localhost').pathname)
    if (target !== root && !target.startsWith(root + path.sep)) return response.writeHead(403).end()
    const file = target === root ? path.join(root, 'index.html') : target
    response.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html')
    fs.readFile(file, (error, data) => error ? response.writeHead(404).end() : response.end(data))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(5000)
    await page.addInitScript(() => {
      window.androidBridge = {}; window.__progress = []; window.__opens = []; window.__listeners = []; window.__closes = []
      const mediaUrl = 'https://www.yhdmtv.cc/p/intent/1'
      const content = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [{ factoryId: 'web-selector', version: 2, arguments: { name: '测试订阅', searchConfig: { searchUrl: 'https://www.yhdmtv.cc/search?wd={keyword}', subjectFormatId: 'a', channelFormatId: 'no-channel' } } }] } })
      localStorage.setItem('sanye:subscriptions:v1', JSON.stringify({ active: 'https://example.org/a.json', activeSourceIndex: 0, items: [{ url: 'https://example.org/a.json', content, updatedAt: Date.now() }] }))
      window.__history = [{ mediaUrl, title: '回拖验收', episodeId: 'ep1', lineId: 'one', episodeTitle: '第1集', positionSeconds: 900, durationSeconds: 1200, completed: false, updatedAt: 1, sourceContext: { content, sourceIndex: 0 } }]
      Object.defineProperties(HTMLMediaElement.prototype, {
        src: { configurable: true, get() { return this.__src || '' }, set(value) { this.__src = value; this.__time = 0; queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata'))) } },
        currentSrc: { configurable: true, get() { return this.__src || '' } }, duration: { configurable: true, get: () => 1200 },
        readyState: { configurable: true, get: () => 4 }, currentTime: { configurable: true, get() { return this.__time || 0 }, set(value) { this.__time = value } },
        paused: { configurable: true, get() { return !this.__playing } },
      })
      HTMLMediaElement.prototype.load = function () { queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata'))) }
      HTMLMediaElement.prototype.play = async function () { this.__playing = true; this.dispatchEvent(new Event('play')); this.dispatchEvent(new Event('playing')) }
      HTMLMediaElement.prototype.pause = function () { this.__playing = false; this.dispatchEvent(new Event('pause')) }
      const methods = { SanyeCatalog: ['list', 'listHistory', 'getSettings', 'recordProgress', 'setSettings'], SanyeSource: ['subscriptionPreview', 'subscriptionResolve', 'addListener', 'removeListener'], SanyeMedia3: ['capabilities', 'open', 'close', 'addListener', 'removeListener'], App: ['getInfo', 'addListener', 'removeListener'] }
      window.Capacitor = {
        PluginHeaders: Object.entries(methods).map(([name, methods]) => ({ name, methods: methods.map(name => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' })) })),
        nativeCallback: (plugin, method, options, callback) => { if (plugin === 'SanyeMedia3') window.__listeners.push(callback); return `${plugin}-${window.__listeners.length}` },
        nativePromise: async (plugin, method, options) => {
          if (method === 'capabilities') return { supported: true, inPlaceSwitch: true }
          if (method === 'open') { window.__opens.push(options); return { accepted: true } }
          if (plugin === 'SanyeMedia3' && method === 'close') { window.__closes.push(options.id); return {} }
          if (method === 'list') return { items: [] }
          if (method === 'listHistory') return { items: window.__history }
          if (method === 'getSettings' || method === 'setSettings') return { settings: { theme: 'light', autoPlay: true, playbackRate: 1, volume: 1, qualityProfile: 'off', frameTarget: 'off' } }
          if (method === 'recordProgress') {
            window.__progress.push(options)
            const entry = { ...options, sourceContext: undefined, updatedAt: Date.now() }
            window.__history = [{ ...entry, sourceContext: options.sourceContext }, ...window.__history.filter(value => value.episodeId !== entry.episodeId || value.lineId !== entry.lineId)]
            return { item: entry }
          }
          if (method === 'subscriptionPreview') return { title: '回拖验收', sourceUrl: mediaUrl, episodes: [
            { id: 'ep1', title: '第1集', sourceUrl: `${mediaUrl}/1`, playbackUrl: 'https://cdn.example.org/plain.mp4', mimeType: 'video/mp4', lineId: 'one' },
            { id: 'ep1', title: '第1集', sourceUrl: `${mediaUrl}/2`, playbackUrl: 'https://cdn.example.org/headers.mp4', mimeType: 'video/mp4', lineId: 'two', requestHeaders: { Referer: 'https://second.example.org/', 'User-Agent': 'sanye-test' } },
          ] }
          if (method === 'getInfo') return { version: '测试', build: '1' }
          return {}
        },
      }
    })
    await page.goto(`http://127.0.0.1:${server.address().port}`)
    await page.getByRole('button', { name: '历史', exact: true }).click()
    await page.getByRole('button', { name: /继续播放/ }).click()
    await page.waitForFunction(() => document.querySelector('video')?.currentTime === 900)
    const slider = page.getByRole('slider', { name: /播放进度/ })
    await slider.focus()
    await slider.press('Home')
    await page.waitForFunction(() => window.__progress.some(entry => entry.positionSeconds === 0))
    await slider.press('ArrowRight')
    await page.getByRole('button', { name: '我的', exact: true }).click()
    await page.waitForFunction(() => window.__progress.at(-1)?.positionSeconds === 5)
    await page.getByRole('button', { name: '历史', exact: true }).click()
    await page.getByRole('button', { name: /继续播放/ }).first().click()
    await page.waitForFunction(() => document.querySelector('video')?.currentTime === 5)
    const episodeButtons = page.getByRole('button', { name: '播放two', exact: true })
    await episodeButtons.last().click()
    await page.waitForFunction(() => window.__opens.length > 0)
    const request = await page.evaluate(() => window.__opens.at(-1))
    assert.deepEqual(request.requestHeaders, { Referer: 'https://second.example.org/', 'User-Agent': 'sanye-test' })
    assert.equal(request.url, 'https://cdn.example.org/headers.mp4')
    assert.equal(request.position, 5)
    assert.equal(await page.locator('video').count(), 0)
    await page.evaluate(() => window.__listeners.at(-1)({
      id: window.__opens.at(-1).id, reason: 'transition', action: 'ep1\u0000one', closed: false,
      position: 0, duration: 1200, playing: false, ended: false, firstFrame: true, watchedSeconds: 10, rate: 1,
    }))
    await page.waitForFunction(() => window.__progress.some(entry => entry.lineId === 'two' && entry.positionSeconds === 0))
    await page.waitForFunction(() => window.__closes.includes(window.__opens.at(-1).id))
    await page.waitForFunction(() => document.querySelector('video')?.currentTime === 0)
    assert.equal(await page.locator('video').count(), 1)
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)) }
})
