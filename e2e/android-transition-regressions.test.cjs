const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const ts = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))('typescript')
const routeScope = { exports: {} }
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/playbackRoute.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, routeScope)
const { androidPlaybackRoute } = routeScope.exports
const source = fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/androidApp.vue'), 'utf8').match(/<script setup[^>]*>([\s\S]*?)<\/script>/)[1]
const parsed = ts.createSourceFile('androidApp.ts', source, ts.ScriptTarget.Latest, true)
function load(scope, names) {
  const body = parsed.statements.filter(statement => ts.isFunctionDeclaration(statement) && names.includes(statement.name?.text)).map(statement => statement.getText(parsed)).join('\n')
  scope.androidPlaybackRoute ??= androidPlaybackRoute
  scope.recordExperience ??= () => {}
  scope.nativeRetryAvailable ??= { value: false }
  vm.createContext(scope)
  vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  return scope
}
test('原生归零退出保留明确起播证据，未起播的零值不覆盖历史', async () => {
  for (const [started, observedPosition] of [[false, 0], [true, 0], [undefined, 40], [false, 500]]) {
    const writes = []
    let finish
    let progress
    const scope = load({
      downloadedPlaybackUrl: '', downloadedNativeUrl: '', nextNativeSessionId: () => 'native', activeEpisodeId: { value: 'ep' }, activeEpisodeTitle: { value: '第1集' },
      activeLineId: { value: 'two' }, activeCoverUrl: { value: '' }, playerEpisodes: { value: [] }, nextEpisode: { value: null }, episodeGroups: { value: [] },
      bestHistoryRecord: () => ({ positionSeconds: 500, durationSeconds: 1000 }), AbortController,
      openNativePlayback: async (request, listener) => { progress = listener; return { close() {}, result: new Promise(resolve => { finish = resolve }) } }, activeSourceEpisode: () => ({}),
      settings: { value: { playbackRate: 1, autoPlay: true } }, playbackVolume: { value: 1 }, bundledTakeoverAvailable: () => false,
      appearanceLight: { value: false }, qualityProfile: { value: 'off' }, nativeEnhancementMode: () => 'off',
      nativeMediaMimeType: type => `video/${type}`, episodeLabel: episode => episode.title || episode.id,
      retainedNativeId: '', playbackGeneration: 1, lastSavedAt: 0, progressQueue: Promise.resolve(),
      safeLabel: value => value, displayText: value => value, safeCoverUrl: value => value, withNativeTimeout: promise => promise,
      androidCatalog: { recordProgress: async entry => { writes.push(entry); return { item: entry } } }, history: { value: [] }, notifyOnce() {},
      recordPlaybackSample() {}, healthKey() {}, sourceError: { value: '' },
      sourcePreview: { value: null }, disposePlayer() {}, selected: { value: null }, watchPage: { value: false },
      releaseMedia3Lifecycle: undefined, androidLifecycleTally: { open: () => () => {} }, nativeOpening: undefined,
      media3Session: undefined, closeRetainedNativePlayback: async () => {}, failRetainedNativePlayback: async () => {},
    }, ['startMedia3Playback', 'saveNativeProgress'])
    await scope.startMedia3Playback({ url: 'https://source.example.org/show', title: '测试' }, 'https://cdn.example.org/test.mp4', 'mp4', 1, null, true)
    progress({ positionSeconds: observedPosition, durationSeconds: 1000, playing: started === undefined, buffering: false, completed: false })
    scope.playbackGeneration = 2
    finish({ positionSeconds: 0, durationSeconds: 1000, completed: false, started, action: 'close' })
    await new Promise(resolve => setImmediate(resolve))
    await scope.progressQueue
    const expectedZero = started === true || started === undefined && observedPosition > 0
    assert.equal(writes.length, Number(observedPosition > 0) + Number(expectedZero))
    if (expectedZero) assert.equal(writes.at(-1).positionSeconds, 0)
  }
})
test('重试通过选集与线路共同定位，保留该线路来源与请求头', async () => {
  const calls = []
  const scope = load({
    sourcePreview: { value: { episodes: [{ id: 'ep', lineId: 'one', sourceUrl: 'https://one.example.org' }, { id: 'ep', lineId: 'two', sourceUrl: 'https://two.example.org', requestHeaders: { Referer: 'https://two.example.org' } }] } },
    activeEpisodeId: { value: 'ep' }, activeLineId: { value: 'two' }, playerError: { value: '' }, lineNotice: { value: '' },
    lineFallbackTried: new Set(), previewCache: new Map(), sourceCacheKey: value => value, playSourceEpisode: async (...args) => calls.push(args),
  }, ['retryCurrentLine'])
  await scope.retryCurrentLine()
  assert.equal(calls[0][0].sourceUrl, 'https://two.example.org')
  assert.equal(calls[0][0].requestHeaders.Referer, 'https://two.example.org')
  assert.equal(calls[0][1], 'two')
})
test('重新解析不再要求请求头时清除旧头，让目标引擎按最新线路选择', async () => {
  const preview = { title: '测试', sourceUrl: 'https://source.example.org/show', episodes: [{ id: 'ep', lineId: 'two', sourceUrl: 'https://source.example.org/ep', requestHeaders: { Referer: 'https://old.example.org' } }] }
  const calls = []
  const scope = load({
    cancelAutoNext() {}, sourcePreview: { value: preview }, previewRequest: 0, episodeRequest: 0,
    sourceError: { value: '' }, lineNotice: { value: '' }, sourceLoading: { value: false },
    androidSource: { resolve: async () => ({ playbackUrl: 'https://cdn.example.org/fresh.mp4', mimeType: 'video/mp4' }) },
    episodeMediaType: () => 'mp4', resolvePlayableLine: options => options[0],
    watch: async (...args) => calls.push(args), scheduleAdjacentWarm() {},
  }, ['playSourceEpisode'])
  await scope.playSourceEpisode({ ...preview.episodes[0], playbackUrl: '' }, 'two')
  assert.equal(calls.length, 1)
  assert.equal(preview.episodes[0].requestHeaders, undefined)
  assert.equal(calls[0][1], 'https://cdn.example.org/fresh.mp4')
})
function watchScope(close) {
  const item = { url: 'https://source.example.org/show', title: '测试' }
  const trace = []
  const scope = load({
    playbackType: () => 'mp4', nativePlaybackPosition: { positionSeconds: 40, playing: true }, video: { value: null }, episodeRequest: 0,
    sourceLoading: { value: false }, selected: { value: item }, activeSourceEpisode: () => ({ id: 'ep', lineId: 'one' }), sameHistorySource: () => true, sameEpisode: () => true,
    sourcePreview: { value: { episodes: [{ id: 'ep', lineId: 'two' }] } },
    switchingLine: { value: false }, activePlaybackUrl: { value: '' }, warmMediaHost() {}, persistProgress: async () => {},
    disposePlayer(preserve) { trace.push(['dispose', preserve]); scope.playbackGeneration++ }, retainedNativeId: 'old', retainedNativeClosing: undefined, nativePlaybackAvailable: () => true, playbackGeneration: 1,
    closeRetainedNativePlayback: async id => { trace.push(['close', id]); await close() },
    downloadedPlaybackUrl: '', downloadedPlaybackId: '', offlineResumePosition: 0, activeEpisodeId: { value: 'ep' }, activeEpisodeTitle: { value: '' }, activeLineId: { value: 'one' },
    playerError: { value: '' }, lastSavedAt: 0, nextTick: async () => trace.push(['webview']),
    nativePlaybackActive: { value: false }, settings: { value: { autoPlay: true } },
    startMedia3Playback: async () => trace.push(['native']),
  }, ['watch', 'closeTrackedRetainedNativePlayback'])
  return { scope, trace, item }
}
test('原生切至无头 WebView 线路时先确认旧窗口关闭', async () => {
  let release
  const { scope, trace, item } = watchScope(() => new Promise(resolve => { release = resolve }))
  const switching = scope.watch(item, 'https://cdn.example.org/next.mp4', 'ep', '第1集', 'two')
  assert.equal(scope.retainedNativeId, 'old')
  assert.deepEqual(trace, [['dispose', true], ['close', 'old']])
  release()
  await switching
  assert.deepEqual(trace.at(-1), ['webview'])
  assert.equal(scope.retainedNativeId, '')
})
test('旧原生窗口关闭失败时显示可重试错误，不启动被遮挡的 WebView', async () => {
  const { scope, trace, item } = watchScope(async () => { throw new Error('close failed') })
  await scope.watch(item, 'https://cdn.example.org/next.mp4', 'ep', '第1集', 'two')
  assert.match(scope.playerError.value, /未能关闭/)
  assert.equal(scope.retainedNativeId, 'old')
  assert.equal(trace.some(entry => entry[0] === 'webview'), false)
})
test('连续切换共享原生关闭操作，完成前网页和新原生均不能启动', async () => {
  for (const nativeTarget of [false, true]) {
    let release
    const { scope, trace, item } = watchScope(() => new Promise(resolve => { release = resolve }))
    const first = scope.watch(item, 'https://cdn.example.org/first.mp4', 'ep', '第1集', 'two')
    if (nativeTarget) scope.sourcePreview.value.episodes[0].requestHeaders = { Referer: 'https://source.example.org' }
    const second = scope.watch(item, 'https://cdn.example.org/second.mp4', 'ep', '第1集', 'two')
    assert.equal(scope.retainedNativeId, 'old')
    assert.equal(trace.filter(entry => entry[0] === 'close').length, 1)
    assert.equal(trace.some(entry => entry[0] === 'webview' || entry[0] === 'native'), false)
    release()
    await Promise.all([first, second])
    assert.equal(scope.retainedNativeId, '')
    assert.equal(trace.filter(entry => entry[0] === (nativeTarget ? 'native' : 'webview')).length, 1)
  }
})
test('连续切换共用关闭失败后仍保留原窗口标识，下次重试可以关闭', async () => {
  let rejectClose
  let fail = true
  const { scope, trace, item } = watchScope(() => fail ? new Promise((resolve, reject) => { rejectClose = reject }) : Promise.resolve())
  const first = scope.watch(item, 'https://cdn.example.org/first.mp4', 'ep', '第1集', 'two')
  const second = scope.watch(item, 'https://cdn.example.org/second.mp4', 'ep', '第1集', 'two')
  assert.equal(trace.filter(entry => entry[0] === 'close').length, 1)
  assert.equal(trace.some(entry => entry[0] === 'webview'), false)
  rejectClose(new Error('close failed'))
  await Promise.all([first, second])
  assert.equal(scope.retainedNativeId, 'old')
  assert.equal(scope.retainedNativeClosing, undefined)
  assert.match(scope.playerError.value, /未能关闭/)
  assert.equal(trace.some(entry => entry[0] === 'webview'), false)
  fail = false
  await scope.watch(item, 'https://cdn.example.org/retry.mp4', 'ep', '第1集', 'two')
  assert.equal(trace.filter(entry => entry[0] === 'close' && entry[1] === 'old').length, 2)
  assert.equal(scope.retainedNativeId, '')
  assert.equal(trace.filter(entry => entry[0] === 'webview').length, 1)
})
test('旧关闭操作成功只清理对应原窗口，不清除新窗口身份', async () => {
  let release
  const { scope } = watchScope(() => new Promise(resolve => { release = resolve }))
  const closing = scope.closeTrackedRetainedNativePlayback('old')
  scope.retainedNativeId = 'new'
  release()
  await closing
  assert.equal(scope.retainedNativeId, 'new')
})
function searchScope(requestHits) {
  return load({
    searchTimer: null, sourceKeyword: { value: '作品' }, usingSubscription: { value: false }, activeSubscriptionScope: () => 'scope',
    searchScope: { value: 'current' }, searchScopeKey: () => 'scope', cancelAggregate() {}, aggregateStates: { value: [] },
    searchNotice: { value: '' }, showingPreviousSearchResults: { value: false },
    searchLoading: { value: false }, searchInFlightKeyword: '', searchRequest: 0, searchProgress: { value: '' }, sourceError: { value: '' },
    failedCovers: { value: new Set() },
    sourceSearched: { value: false }, recentKeywords: { value: [] }, rememberSearch: () => [], lastHitsKeyword: 'scope\u0000作品',
    sourceHits: { value: [{ sourceUrl: 'old' }] }, sourcePreview: { value: null }, sourceHitKey: hit => hit.sourceUrl,
    warmTopHit: async () => {}, requestHits, section: { value: 'search' }, searchVersionChecks: { enqueue() {}, cancel() {} },
    bundledSearchResults: { value: [] }, verifiedSearchVersions: { value: new Set() }, searchSourceFilter: { value: '' },
  }, ['searchSources'])
}
test('同词成功刷新替换旧结果，同时保留本次渐进结果', async () => {
  const scope = searchScope(async (keyword, request, publish) => {
    publish({ hits: [{ sourceUrl: 'progress' }], total: 2, completed: 1 })
    return { hits: [{ sourceUrl: 'final' }], total: 2, completed: 2 }
  })
  await scope.searchSources()
  assert.deepEqual(Array.from(scope.sourceHits.value, hit => hit.sourceUrl), ['progress', 'final'])
  scope.requestHits = async () => ({ hits: [] })
  await scope.searchSources()
  assert.equal(scope.sourceHits.value.length, 0)
})
test('失败或部分失败刷新保留旧结果与已到达的渐进结果', async () => {
  for (const outcome of ['failure', 'warnings', 'incomplete']) {
    const scope = searchScope(async (keyword, request, publish) => {
      publish({ hits: [{ sourceUrl: 'progress' }] })
      if (outcome === 'failure') throw new Error('timeout')
      return { hits: [], ...(outcome === 'warnings' ? { warnings: ['timeout'] } : { total: 2, completed: 1 }) }
    })
    await scope.searchSources()
    assert.deepEqual(Array.from(scope.sourceHits.value, hit => hit.sourceUrl), ['old', 'progress'])
  }
})
test('输入关键词变化后旧搜索结果不发布、不启动旧版本预热', async () => {
  let complete
  const scope = searchScope(() => new Promise(resolve => { complete = resolve }))
  const searching = scope.searchSources()
  scope.sourceKeyword.value = '另一作品'
  complete({ hits: [{ sourceUrl: 'stale' }] })
  await searching
  assert.deepEqual(Array.from(scope.sourceHits.value, hit => hit.sourceUrl), ['old'])
})
test('输入关键词变化后旧搜索异常不污染当前搜索提示', async () => {
  let reject
  const scope = searchScope(() => new Promise((resolve, fail) => { reject = fail }))
  const searching = scope.searchSources()
  scope.sourceKeyword.value = '另一作品'
  reject(new Error('old request failed'))
  await searching
  assert.equal(scope.sourceError.value, '')
})
