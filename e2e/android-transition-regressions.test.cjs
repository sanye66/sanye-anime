const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const clientRequire = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))
const ts = clientRequire('typescript')
const { effectScope, ref } = clientRequire('vue')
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
  scope.nativeLineFailure ??= { value: undefined }
  scope.canRetryFailedNativeLine ??= { value: false }
  vm.createContext(scope)
  vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  return scope
}
test('换线按同集候选的观测评分排序，不重复当前地址或跳到下一集', async () => {
  const current = { id: 'current', title: '第1集', lineId: 'main', playbackUrl: 'https://cdn.example.org/main.mp4' }
  const weak = { ...current, id: 'weak', lineId: 'weak', playbackUrl: 'https://cdn.example.org/weak.mp4' }
  const stable = { ...current, id: 'stable', lineId: 'stable', playbackUrl: 'https://cdn.example.org/stable.mp4' }
  const duplicate = { ...current, id: 'duplicate', lineId: 'duplicate' }
  const next = { ...stable, id: 'next', title: '第2集' }
  const calls = []
  const scope = load({
    activeSourceEpisode: () => current, episodeNumberKey: episode => episode.title, episodeRouteKey: episode => episode.lineId,
    selected: ref({ url: 'https://source.example.org/show' }), sourceHealthRevision: ref(0),
    playerEpisodes: ref([current, weak, stable, duplicate, next]), activeEpisodeId: ref('current'), activeLineId: ref('main'),
    activePlaybackUrl: ref(current.playbackUrl), sameEpisode: (left, right) => left.title === right.title,
    healthKey: (_, __, line) => line, sourcePlaybackHealth: line => ({ score: line === 'stable' ? 95 : 20 }),
    lineFallbackTried: new Set(), fallbackKey: episode => episode.id, computed: clientRequire('vue').computed,
    playerError: ref(''), switchingLine: ref(false), playbackGeneration: 1,
    clearStallWatchdog() {}, clearPlaybackStallWatchdog() {},
    playSourceEpisode: async episode => {
      assert.equal(scope.switchingLine.value, true)
      calls.push(episode.id)
    },
  }, ['switchToFallbackLine'])
  const declaration = parsed.statements.find(statement => ts.isVariableStatement(statement)
    && statement.declarationList.declarations[0].name.getText(parsed) === 'alternatePlayableEpisodes')
  vm.runInContext(ts.transpileModule(declaration.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, scope)
  await scope.switchToFallbackLine()
  await scope.switchToFallbackLine()
  await scope.switchToFallbackLine()
  assert.deepEqual(calls, ['stable', 'weak'])
  assert.ok(scope.lineFallbackTried.has('current'))
  assert.match(scope.playerError.value, /没有其他可用线路/)
})
test('原生归零退出保留明确起播证据，未起播的零值不覆盖历史', async () => {
  for (const [started, observedPosition] of [[false, 0], [true, 0], [undefined, 40], [false, 500]]) {
    const writes = []
    let finish
    let progress
    let request
    const alternate = { id: 'ep', lineId: 'three' }
    const scope = load({
      downloadedPlaybackUrl: '', downloadedNativeUrl: '', nextNativeSessionId: () => 'native', activeEpisodeId: { value: 'ep' }, activeEpisodeTitle: { value: '第1集' },
      activeLineId: { value: 'two' }, activeCoverUrl: { value: '' }, playerEpisodes: { value: [] }, nextEpisode: { value: null }, episodeGroups: { value: [] },
      bestHistoryRecord: () => ({ positionSeconds: 500, durationSeconds: 1000 }), AbortController,
      openNativePlayback: async (options, listener) => { request = options; progress = listener; return { close() {}, result: new Promise(resolve => { finish = resolve }) } }, activeSourceEpisode: () => ({}),
      alternatePlayableEpisodes: { value: observedPosition ? [alternate] : [] },
      lineFallbackTried: new Set(started === undefined ? ['three'] : []), fallbackKey: episode => episode.lineId,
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
    assert.equal(request.hasAlternateLine, observedPosition > 0 && started !== undefined)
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
test('直接播放在错误提示中重试原媒体地址', async () => {
  const item = { url: 'https://cdn.example.org/video.mp4' }
  const calls = []
  const scope = load({
    sourcePreview: ref(null), activeEpisodeId: ref('direct'), activeEpisodeTitle: ref('视频'), activeLineId: ref('main'),
    selected: ref(item), activePlaybackUrl: ref(item.url), playerError: ref('播放失败'), lineNotice: ref(''),
    lineFallbackTried: new Set(), watch: async (...args) => calls.push(args),
  }, ['retryCurrentLine'])
  await scope.retryCurrentLine()
  assert.deepEqual(calls, [[item, item.url, 'direct', '视频', 'main']])
})
test('重新解析不再要求请求头时清除旧头，让目标引擎按最新线路选择', async () => {
  const preview = { title: '测试', sourceUrl: 'https://source.example.org/show', episodes: [{ id: 'ep', lineId: 'two', sourceUrl: 'https://source.example.org/ep', requestHeaders: { Referer: 'https://old.example.org' } }] }
  const calls = []
  const scope = load({
    cancelAutoNext() {}, sourcePreview: { value: preview }, previewRequest: 0, episodeRequest: 0,
    section: { value: 'detail' }, watchPage: { value: false },
    sourceError: { value: '' }, lineNotice: { value: '' }, sourceLoading: { value: false },
    androidSource: { resolve: async () => ({ playbackUrl: 'https://cdn.example.org/fresh.mp4', mimeType: 'video/mp4' }) },
    episodeMediaType: () => 'mp4', resolvePlayableLine: options => options[0],
    watch: async (...args) => calls.push(args), scheduleAdjacentWarm() {},
  }, ['playSourceEpisode'])
  await scope.playSourceEpisode({ ...preview.episodes[0], playbackUrl: '' }, 'two')
  assert.equal(scope.watchPage.value, true)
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
const androidSearchSource = fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/useAndroidSearchSession.ts'), 'utf8')
const androidSearchCode = ts.transpileModule(androidSearchSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

async function searchScope(t, search) {
  const checked = []
  const bridge = { search: async () => ({ hits: [{ sourceUrl: 'old' }] }) }
  const dependencies = {
    vue: clientRequire('vue'),
    '../../subscriptions': { activeSubscriptionScope: () => 'scope', activeSubscriptionContent: () => 'rule', subscriptionState: ref({}) },
    '../../data/bundledSearch': { searchBundledCatalog: () => [] },
    './inlineMediaLoader': {},
    './searchMemory': { recentSearches: () => [], rememberSearch: () => [] },
    './searchVersions': { createSearchVersionChecks: () => ({ enqueue: hits => checked.push(...hits), cancel() {} }) },
    './source': { androidSource: bridge, sourceHitKey: hit => hit.sourceUrl },
  }
  const exports = {}
  vm.runInNewContext(androidSearchCode, {
    exports, setTimeout, clearTimeout, require(name) {
      assert.ok(Object.hasOwn(dependencies, name), name)
      return dependencies[name]
    },
  })
  const effects = effectScope()
  const sourceError = ref('')
  const session = effects.run(() => exports.useAndroidSearchSession({
    usingSubscription: ref(true),
    repositoryHits: ref([]),
    sourceError,
    withNativeTimeout: promise => promise,
    warmTopHit: async () => {},
    isSearchPage: () => true,
    onSearchStart() {},
  }))
  t.after(() => {
    session.disposeSearch()
    effects.stop()
  })
  session.sourceKeyword.value = '作品'
  await session.searchSources()
  checked.length = 0
  bridge.search = search
  return { ...session, bridge, checked, sourceError }
}
test('同词成功刷新替换旧结果，同时保留本次渐进结果', async t => {
  const scope = await searchScope(t, async (_, publish) => {
    publish({ hits: [{ sourceUrl: 'progress' }], total: 2, completed: 1 })
    return { hits: [{ sourceUrl: 'final' }], total: 2, completed: 2 }
  })
  await scope.searchSources()
  assert.deepEqual(Array.from(scope.sourceHits.value, hit => hit.sourceUrl), ['progress', 'final'])
  scope.bridge.search = async () => ({ hits: [] })
  await scope.searchSources()
  assert.equal(scope.sourceHits.value.length, 0)
})
test('失败或部分失败刷新保留旧结果与已到达的渐进结果', async t => {
  for (const outcome of ['failure', 'warnings', 'incomplete']) {
    const scope = await searchScope(t, async (_, publish) => {
      publish({ hits: [{ sourceUrl: 'progress' }] })
      if (outcome === 'failure') throw new Error('timeout')
      return { hits: [], ...(outcome === 'warnings' ? { warnings: ['timeout'] } : { total: 2, completed: 1 }) }
    })
    await scope.searchSources()
    assert.deepEqual(Array.from(scope.sourceHits.value, hit => hit.sourceUrl), ['old', 'progress'])
  }
})
test('输入关键词变化后旧搜索结果不发布、不启动旧版本预热', async t => {
  let complete
  const scope = await searchScope(t, () => new Promise(resolve => { complete = resolve }))
  const searching = scope.searchSources()
  scope.sourceKeyword.value = '另一作品'
  complete({ hits: [{ sourceUrl: 'stale' }] })
  await searching
  assert.equal(scope.sourceHits.value.length, 0)
  assert.deepEqual(scope.checked, [])
})
test('输入关键词变化后旧搜索异常不污染当前搜索提示', async t => {
  let reject
  const scope = await searchScope(t, () => new Promise((resolve, fail) => { reject = fail }))
  const searching = scope.searchSources()
  scope.sourceKeyword.value = '另一作品'
  reject(new Error('old request failed'))
  await searching
  assert.equal(scope.sourceError.value, '')
})
