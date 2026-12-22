const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('../sanye_client/node_modules/typescript')
const vue = require('../sanye_client/node_modules/vue')
const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4180'
const subscriptionUrl = 'https://saved.example.org/rules.json'
const rules = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [
  { factoryId: 'unsupported', version: 1, arguments: { name: '不可用' } },
  ...['慢源', '快源', '失败源', '第四源'].map((name, index) => ({ factoryId: 'web-selector', version: 2,
    arguments: { name, searchConfig: { searchUrl: `https://source${index}.example.org/search?q={keyword}` } } })),
] } })

function aggregateFixture(searchSavedSubscription) {
  const module = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/api/search.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, URLSearchParams, AbortController, setTimeout, clearTimeout,
    require: () => ({ savedSubscriptionContexts: () => [1, 2, 3, 4].map(sourceIndex => ({ subscriptionUrl, sourceIndex, generation: 'v1', sourceName: `来源${sourceIndex}` })), searchSavedSubscription }) })
  return module.exports.searchAllSavedSubscriptions
}

test('聚合最多三个并发、快源先显示、超时失败独立且重试重新请求', async () => {
  let active = 0
  let maximum = 0
  let calls = 0
  const search = aggregateFixture(async (_, context, options) => {
    calls++
    active++
    maximum = Math.max(maximum, active)
    try {
      if (context.sourceIndex === 1) await new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('取消')), { once: true }))
      if (context.sourceIndex === 3) throw new Error('失败')
      await new Promise(resolve => setTimeout(resolve, 5))
      return [{ title: `同名 第${context.sourceIndex}季`, sourceUrl: 'https://same.example.org/work' }]
    } finally { active-- }
  })
  const updates = []
  await search('作品', (hits, states) => updates.push({ hits, states }), { timeout: 35 })
  assert.equal(maximum, 3)
  assert.ok(updates.some(update => update.hits.length && update.states[0].status === 'loading'))
  assert.deepEqual(Array.from(updates.at(-1).states, state => state.status), ['timeout', 'success', 'error', 'success'])
  assert.equal(updates.at(-1).hits.length, 2)
  assert.equal(updates.at(-1).hits[0].subscriptionUrl, subscriptionUrl)
  assert.equal(updates.at(-1).hits[0].generation, 'v1')
  await search('作品', () => {}, { timeout: 35 })
  assert.equal(calls, 8)
})

test('取消聚合后忽略未遵守取消的旧响应', async () => {
  const search = aggregateFixture(async () => { await new Promise(resolve => setTimeout(resolve, 25)); return [{ title: '旧结果' }] })
  const controller = new AbortController()
  let updates = 0
  const operation = search('旧词', () => updates++, { signal: controller.signal })
  controller.abort()
  const before = updates
  await operation
  await new Promise(resolve => setTimeout(resolve, 35))
  assert.equal(updates, before)
})

test('聚合区分空结果、网络失败、契约不兼容与成功来源', async () => {
  const search = aggregateFixture(async (_, context) => {
    if (context.sourceIndex === 2) return []
    if (context.sourceIndex === 3) throw new Error('API 来源 JSONPath 格式无效')
    if (context.sourceIndex === 4) throw new Error('网络不可用')
    return [{ title: '可用作品', sourceUrl: 'https://ok.example/work' }]
  })
  let latest
  await search('作品', (hits, states) => { latest = { hits, states } }, { timeout: 200 })
  assert.deepEqual(Array.from(latest.states, state => state.status), ['success', 'empty', 'invalid', 'error'])
  assert.equal(latest.hits.length, 1)
})

async function setup(page) {
  await page.addInitScript(({ subscriptionUrl, rules }) => {
    localStorage.setItem('sanye:subscriptions:site-presets:v1', '1')
    localStorage.setItem('sanye:subscriptions:v1', JSON.stringify({ active: subscriptionUrl, activeSourceIndex: 1,
      items: [{ url: subscriptionUrl, name: '已保存合集', content: rules, updatedAt: 100 }] }))
  }, { subscriptionUrl, rules })
}

function subscriptionFixture(post) {
  const storage = new Map([
    ['sanye:subscriptions:site-presets:v1', '1'],
    ['sanye:subscriptions:v1', JSON.stringify({ active: subscriptionUrl, activeSourceIndex: 1,
      items: [{ url: subscriptionUrl, name: '合集', content: rules, updatedAt: 100 }] })],
  ])
  const module = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/subscriptions.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, URL, TextEncoder, setTimeout, clearTimeout,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    require: name => name === 'vue' ? vue : name === '@capacitor/core'
      ? { Capacitor: { isNativePlatform: () => false }, registerPlugin: () => ({}) } : { http: { post } } })
  return module.exports
}

test('显式已保存上下文验证原索引、规则代次；普通调用保持当前选择隔离', async () => {
  const calls = []
  const sub = subscriptionFixture(async (endpoint, body) => { calls.push({ endpoint, body }); return endpoint.endsWith('/search') ? [{ title: '作品' }] : { url: 'https://media.example.org/one.mp4' } })
  const context = sub.savedSubscriptionContexts().find(context => context.sourceIndex === 2)
  const before = JSON.stringify(sub.subscriptionState.value)
  await sub.searchSavedSubscription('作品', context)
  await sub.previewSubscription('https://source2.example.org/work', 2, undefined, '作品', context)
  await sub.resolveSubscription('https://source2.example.org/episode/1', 2, undefined, context)
  assert.deepEqual(calls.map(call => call.body.sourceIndex), [2, 2, 2])
  assert.equal(JSON.stringify(sub.subscriptionState.value), before)
  await assert.rejects(sub.previewSubscription('https://source2.example.org/work', 2), /来源已改变/)
  await assert.rejects(sub.resolveSubscription('https://source2.example.org/work', 1, undefined, context), /来源已改变/)
  assert.throws(() => sub.validateSavedSubscriptionContext({ ...context, subscriptionUrl: 'https://unsaved.example.org/rules' }), /来源已变更/)
  sub.subscriptionState.value.items[0].content = rules.replace('快源', '替换来源')
  await assert.rejects(sub.searchSavedSubscription('作品', context), /来源已变更/)
  await assert.rejects(sub.previewSubscription('https://source2.example.org/work', 2, undefined, '作品', context), /来源已变更/)
  await assert.rejects(sub.resolveSubscription('https://source2.example.org/work', 2, undefined, context), /来源已变更/)
  assert.equal(calls.length, 3)
})

test('来源规则变更与普通选择切换后，在途响应不得进入预览或解析结果', async () => {
  let finish
  const sub = subscriptionFixture(() => new Promise(resolve => { finish = resolve }))
  const context = sub.savedSubscriptionContexts().find(context => context.sourceIndex === 2)
  const pending = sub.searchSavedSubscription('作品', context)
  sub.subscriptionState.value.items[0].updatedAt++
  finish([{ title: '旧结果' }])
  await assert.rejects(pending, /来源已变更/)
  const ordinary = sub.previewSubscription('https://source1.example.org/work', 1)
  sub.selectSubscription(subscriptionUrl, 2)
  finish({ title: '旧预览' })
  await assert.rejects(ordinary, /来源已改变/)
  const resolve = sub.resolveSubscription('https://source2.example.org/episode/1', 2)
  sub.selectSubscription(subscriptionUrl, 1)
  finish({ url: 'https://media.example.org/old.mp4' })
  await assert.rejects(resolve, /来源已改变/)
})

test('聚合包含已保存RSS原数组索引，只提供资源而不允许预览或播放', async () => {
  const sub = subscriptionFixture(async () => [{ title: '资源', sourceUrl: 'https://resource.example.org/work', type: 'resource', resourceUrl: 'magnet:?xt=urn:btih:test' }])
  const item = sub.subscriptionState.value.items[0]
  item.content = JSON.stringify({ exportedMediaSourceDataList: { mediaSources: [
    { factoryId: 'unsupported', version: 1, arguments: { name: '不可用' } },
    { factoryId: 'rss', version: 1, arguments: { name: '资源订阅' } },
  ] } })
  item.sources = sub.parseSubscription(item.content)
  const context = sub.savedSubscriptionContexts()[0]
  assert.equal(context.sourceIndex, 1)
  const hits = await sub.searchSavedSubscription('作品', context)
  assert.equal(hits[0].kind, 'resource')
  assert.equal(hits[0].sourceIndex, 1)
  await assert.rejects(sub.previewSubscription(hits[0].sourceUrl, 1, undefined, '资源', context), /不支持在线播放/)
  await assert.rejects(sub.resolveSubscription(hits[0].sourceUrl, 1, undefined, context), /不支持在线播放/)
})

test('搜索到非当前来源选集并解析当前集，保持原来源选择与原数组索引', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await setup(page)
    const calls = []
    await page.route('**/api/v1/**', async route => {
      const endpoint = new URL(route.request().url()).pathname
      const body = route.request().postDataJSON() || {}
      calls.push({ endpoint, body })
      let data = []
      if (endpoint.endsWith('/subscription/search')) {
        if (body.sourceIndex === 1) await new Promise(resolve => setTimeout(resolve, 650))
        if (body.sourceIndex === 3) return route.fulfill({ status: 503, json: { code: 503, message: '来源离线' } })
        data = [{ title: `测试作品 第${body.sourceIndex}季`, sourceUrl: `https://source${body.sourceIndex}.example.org/work` }]
      }
      if (endpoint.endsWith('/subscription/preview')) data = { title: '测试作品 第2季', tags: [], type: '电视动画', sourceUrl: body.sourceUrl,
        episodes: [{ id: 501, episodeNo: 1, title: '第一集', sourcePageUrl: 'https://source2.example.org/episode/1', playbackUrl: '' },
          { id: 502, episodeNo: 2, title: '第二集', sourcePageUrl: 'https://source2.example.org/episode/2', playbackUrl: '' }] }
      if (endpoint.endsWith('/subscription/resolve')) data = { url: 'https://media.example.org/episode.mp4', mimeType: 'video/mp4' }
      await route.fulfill({ json: { code: 0, data } })
    })
    await page.route('https://media.example.org/**', route => route.abort())
    await page.goto(`${origin}/search?keyword=测试作品`)
    assert.equal(await page.getByLabel('搜索范围').inputValue(), 'current')
    await page.getByRole('link', { name: '直接观看', exact: true }).first().waitFor()
    assert.deepEqual(calls.filter(call => call.endpoint.endsWith('/subscription/search')).map(call => call.body.sourceIndex), [1])
    await page.getByLabel('搜索范围').selectOption('saved')
    const fast = page.locator('.external-result-row').filter({ hasText: '测试作品 第2季' })
    await fast.waitFor()
    assert.match(await page.getByLabel('来源搜索状态').innerText(), /慢源：正在搜索/)
    await fast.getByRole('link', { name: '直接观看' }).click()
    await page.waitForFunction(() => location.search.includes('aggregate=saved'))
    await page.getByRole('button', { name: '第二集', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('video'))
    await new Promise(resolve => setTimeout(resolve, 150))
    const preview = calls.find(call => call.endpoint.endsWith('/subscription/preview') && call.body.sourceIndex === 2)
    assert.equal(preview.body.sourceIndex, 2)
    assert.equal(JSON.parse(preview.body.content).exportedMediaSourceDataList.mediaSources[2].arguments.name, '快源')
    assert.ok(calls.some(call => call.endpoint.endsWith('/subscription/resolve') && call.body.sourceIndex === 2 && call.body.sourceUrl.endsWith('/2')))
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:subscriptions:v1')).activeSourceIndex), 1)
  } finally { await browser.close() }
})

test('PC 聚合搜索可主动取消并隔离迟到结果', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.route('**/api/v1/search/subscription/search', async route => {
      await new Promise(resolve => setTimeout(resolve, 1000))
      await route.fulfill({ json: { code: 0, data: [{ title: '迟到结果', sourceUrl: 'https://slow.example.org/work' }] } }).catch(() => {})
    })
    await page.goto(`${origin}/search?keyword=${encodeURIComponent('取消测试')}&scope=saved`)
    const cancel = page.getByRole('button', { name: '取消搜索', exact: true })
    await cancel.waitFor()
    await cancel.click()
    await page.getByText('已取消搜索', { exact: true }).waitFor()
    await page.waitForTimeout(1200)
    assert.equal(await page.locator('.external-result-row').filter({ hasText: '迟到结果' }).count(), 0)
  } finally {
    await browser.close()
  }
})

test('PC 聚合搜索合并同作品跨来源结果并保留来源选择', { timeout: 15000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await setup(page)
    await page.route('**/api/v1/search/subscription/search', async route => {
      const body = route.request().postDataJSON()
      await route.fulfill({ json: { code: 0, data: [{
        title: '作品 第2季',
        sourceUrl: `https://source${body.sourceIndex}.example.org/work`,
        sourceIndex: body.sourceIndex,
        coverUrl: `https://source${body.sourceIndex}.example.org/cover.jpg`,
      }] } })
    })
    await page.goto(`${origin}/search?keyword=${encodeURIComponent('作品')}&scope=saved`)
    const row = page.locator('.external-result-row').filter({ hasText: '作品 第2季' })
    await row.waitFor()
    await page.waitForFunction(() => (
      document.querySelectorAll('.external-result-row').length === 1
      && document.querySelectorAll('.external-result-row .source-choice option').length === 4
    ))
    assert.equal(await row.count(), 1)
    assert.equal(await row.locator('select.source-choice option').count(), 4)
    assert.deepEqual(await row.locator('select.source-choice option').allTextContents(), ['慢源', '快源', '失败源', '第四源'])
    await row.locator('select.source-choice').selectOption({ index: 1 })
    await page.waitForFunction(() => location.pathname === '/watch/external' && new URLSearchParams(location.search).get('sourceIndex') === '2')
  } finally {
    await browser.close()
  }
})

test('服务端进度冲突停止覆盖，用户明确读取后跳到最新并保留暂停倍速', { timeout: 20000 }, async context => {
  const browser = await chromium.launch()
  try {
    for (const scenario of [
      { completed: false, remote: 240, expected: 240 },
      { completed: true, remote: 1198, expected: 0 },
      { completed: false, remote: 1300, expected: 0 },
      { completed: false, remote: 530, expected: 530, delayedRead: true },
    ]) await context.test(scenario.delayedRead ? '首次读取未完成时本机已拖动' : `完成=${scenario.completed} 位置=${scenario.remote}`, async () => {
    const page = await browser.newPage()
    let reads = 0
    let cloud = { animeId: 133, episodeId: 101, positionSeconds: 30, durationSeconds: 1200, completed: false, revision: 8 }
    const saved = []
    const progress = { animeId: 133, episodeId: 101, positionSeconds: scenario.remote, durationSeconds: 1200, completed: scenario.completed, revision: 9 }
    let finishRead
    const delayed = new Promise(resolve => { finishRead = resolve })
    await page.route('**/api/v1/**', async route => {
      const endpoint = new URL(route.request().url()).pathname
      if (endpoint.endsWith('/continue-watching/133/101') && route.request().method() === 'PUT') {
        saved.push(route.request().postDataJSON())
        if (saved.at(-1).revision !== cloud.revision) return route.fulfill({ status: 409, json: { code: 409, message: '进度已更新' } })
        return route.fulfill({ json: { code: 0, data: { ...route.request().postDataJSON(), revision: 10 } } })
      }
      if (endpoint.endsWith('/continue-watching/133/101')) {
        if (++reads === 1 && scenario.delayedRead) await delayed
        return route.fulfill({ json: { code: 0, data: cloud } })
      }
      if (endpoint.endsWith('/continue-watching')) return route.fulfill({ json: { code: 0, data: [] } })
      if (endpoint.endsWith('/anime/133')) return route.fulfill({ json: { code: 0, data: { id: 133, title: '进度冲突验收', type: '电视动画', tags: [], characters: [], similar: [] } } })
      if (endpoint.endsWith('/anime/133/episodes')) return route.fulfill({ json: { code: 0, data: [{ id: 101, episodeNo: 1, title: '第一集', playbackUrl: 'https://media.example.org/conflict.mp4', mimeType: 'video/mp4', sourcePageUrl: 'https://source.example.org/1' }] } })
      return route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } })
    })
    await page.route('https://media.example.org/**', () => new Promise(() => {}))
    await page.goto(`${origin}/anime/133`)
    await page.locator('video').waitFor()
    await page.locator('video').evaluate(video => {
      window.__position = 0
      Object.defineProperty(video, 'readyState', { configurable: true, get: () => 4 })
      Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
      Object.defineProperty(video, 'currentTime', { configurable: true, get: () => window.__position, set: value => { window.__position = value } })
      video.pause()
      video.playbackRate = 1.5
      video.dispatchEvent(new Event('loadeddata'))
    })
    if (!scenario.delayedRead) await page.waitForFunction(() => document.querySelector('video').currentTime === 30)
    assert.equal(saved.length, 0)
    cloud = progress
    await page.locator('video').evaluate(video => {
      video.currentTime = 90
      video.dispatchEvent(new Event('seeked'))
    })
    finishRead()
    await page.getByLabel('观看进度冲突').waitFor()
    const writesBeforeReload = scenario.delayedRead ? 0 : 1
    assert.equal(saved.length, writesBeforeReload)
    if (!scenario.delayedRead) assert.equal(saved[0].revision, 8)
    assert.equal(await page.locator('video').evaluate(video => video.currentTime), 90)
    await page.locator('video').evaluate(video => { video.dispatchEvent(new Event('pause')); video.dispatchEvent(new Event('seeked')) })
    await page.waitForTimeout(80)
    assert.equal(saved.length, writesBeforeReload)
    await page.getByRole('button', { name: '读取并跳到最新进度' }).click()
    await page.getByLabel('观看进度冲突').waitFor({ state: 'hidden' })
    assert.equal(reads, 2)
    assert.deepEqual(await page.locator('video').evaluate(video => ({ position: video.currentTime, paused: video.paused, rate: video.playbackRate })), { position: scenario.expected, paused: true, rate: 1.5 })
    await page.locator('video').evaluate(video => video.dispatchEvent(new Event('seeked')))
    await page.waitForTimeout(80)
    assert.equal(saved.length, writesBeforeReload)
    const next = scenario.expected + 30
    const put = page.waitForResponse(response => response.request().method() === 'PUT'
      && response.url().endsWith('/continue-watching/133/101') && response.ok())
    await page.locator('video').evaluate((video, next) => {
      video.currentTime = next
      video.dispatchEvent(new Event('seeked'))
    }, next)
    await put
    assert.equal(saved.at(-1).positionSeconds, next)
    assert.equal(saved.at(-1).revision, 9)
    await page.close()
    })
  } finally { await browser.close() }
})

test('旧版收藏服务仍可本机续播，未回退到无条件写入', { timeout: 12000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const writes = []
    await page.route('**/api/v1/**', route => {
      const request = route.request()
      const endpoint = new URL(request.url()).pathname
      if (endpoint.includes('/continue-watching')) {
        if (request.method() !== 'GET') writes.push(endpoint)
        if (endpoint.endsWith('/continue-watching/133/101')) return route.fulfill({ status: 500, json: { code: 1000, data: null } })
        return route.fulfill({ json: { code: 0, data: [] } })
      }
      if (endpoint.endsWith('/anime/133')) return route.fulfill({ json: { code: 0, data: { id: 133, title: '旧版进度验收', type: '电视动画', tags: [], characters: [], similar: [] } } })
      if (endpoint.endsWith('/anime/133/episodes')) return route.fulfill({ json: { code: 0, data: [{ id: 101, episodeNo: 1, title: '第一集', playbackUrl: 'https://media.example.org/legacy.mp4', mimeType: 'video/mp4', sourcePageUrl: 'https://source.example.org/1' }] } })
      return route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } })
    })
    await page.route('https://media.example.org/**', () => new Promise(() => {}))
    const stubMedia = async () => {
      await page.locator('video').evaluate(video => {
        window.__position = 0
        Object.defineProperty(video, 'readyState', { configurable: true, get: () => 4 })
        Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
        Object.defineProperty(video, 'currentTime', { configurable: true, get: () => window.__position, set: value => { window.__position = value } })
        video.dispatchEvent(new Event('loadedmetadata'))
        video.dispatchEvent(new Event('loadeddata'))
      })
    }
    await page.goto(`${origin}/anime/133`)
    await page.getByText('当前进度仅保存在本机', { exact: false }).waitFor()
    await stubMedia()
    await page.locator('video').evaluate(video => {
      video.currentTime = 90
      video.dispatchEvent(new Event('pause'))
    })
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:player:progress:133:101')).currentTime), 90)
    await page.reload()
    await stubMedia()
    assert.equal(await page.locator('video').evaluate(video => video.currentTime), 90)
    assert.deepEqual(writes, [])
  } finally {
    await browser.close()
  }
})
