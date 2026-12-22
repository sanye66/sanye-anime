const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')
const os = require('node:os')

async function fixture(run, sourceSelectionRequired = false) {
  const root = path.resolve(__dirname, '../sanye_client/dist-android')
  const server = createServer(async (request, response) => {
    try {
      const file = path.resolve(root, '.' + new URL(request.url, 'http://localhost').pathname)
      if (file !== root && !file.startsWith(root + path.sep)) return response.writeHead(403).end()
      response.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html')
      response.end(await fs.readFile(file === root ? path.join(root, 'index.html') : file))
    } catch { response.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.setDefaultTimeout(6000)
    await page.addInitScript(sourceSelectionRequired => {
      window.androidBridge = {}
      const rule = names => JSON.stringify({ exportedMediaSourceDataList: { mediaSources: names.map(name => ({ factoryId: 'web-selector', version: 2, arguments: { name } })) } })
      const first = rule(['当前站']), second = rule(['已退役', '快站', '慢站', '坏站'])
      localStorage.setItem('sanye:subscriptions:site-presets:v1', '1')
      localStorage.setItem('sanye:subscriptions:v1', JSON.stringify({ active: 'https://first.example/sub', activeSourceIndex: 0, sourceSelectionRequired, items: [
        { url: 'https://first.example/sub', content: first, updatedAt: Date.now() },
        { url: 'https://second.example/sub', content: second, updatedAt: Date.now() },
      ] }))
      window.__calls = []; window.__pending = []; window.__history = []; window.__slow = false
      window.__native = false; window.__opens = []; window.__nativeListeners = []
      window.__release = () => { const pending = window.__pending.splice(0); for (const finish of pending) finish() }
      HTMLMediaElement.prototype.play = async function () { window.__played = this.src }
      const methods = { SanyeCatalog: ['list', 'listHistory', 'getSettings', 'recordProgress'], SanyeSource: ['subscriptionSearch', 'subscriptionPreview', 'subscriptionResolve', 'cancelSearch'], SanyeMedia3: ['capabilities', 'open', 'close', 'addListener', 'removeListener'] }
      window.Capacitor = {
        getPlatform: () => 'android',
        PluginHeaders: Object.entries(methods).map(([name, methods]) => ({ name, methods: methods.map(name => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' })) })),
        nativeCallback: (plugin, method, options, callback) => { if (plugin === 'SanyeMedia3') window.__nativeListeners.push(callback); return 'listener' },
        nativePromise: async (plugin, method, options) => {
          window.__calls.push({ method, ...options })
          if (plugin === 'SanyeMedia3') {
            if (method === 'capabilities') return { supported: true, inPlaceSwitch: true }
            if (method === 'open') { window.__opens.push(options); return { accepted: true } }
            return {}
          }
          if (method === 'list' || method === 'listHistory') return { items: [] }
          if (method === 'getSettings') return { settings: { theme: 'dark', qualityProfile: 'off', frameTarget: 'off', playbackRate: 1 } }
          if (method === 'recordProgress') { window.__history.push(options); return { item: options } }
          if (method === 'subscriptionSearch') {
            const name = JSON.parse(options.content).exportedMediaSourceDataList.mediaSources[options.sourceIndex].arguments.name
            if (name === '坏站' || window.__offline) throw new Error('来源断开')
            if (name === '慢站' || window.__slow) await new Promise(resolve => window.__pending.push(resolve))
            if (name !== '快站') return { hits: [] }
            return { hits: [2, 1].map(season => ({ title: options.keyword + ' 第' + season + '季', sourceUrl: 'https://shared.example/work/' + season, coverUrl: '', summary: '', sourceIndex: options.sourceIndex })) }
          }
          if (method === 'subscriptionPreview') return { title: '聚合作品 第2季', sourceUrl: options.sourceUrl, coverUrl: '', summary: '', episodes: [1, 2].map(number => ({ id: 'episode' + number, title: '第' + number + '集', sourceUrl: 'https://shared.example/play/' + number, playbackUrl: '', mimeType: '', lineId: 'main' })) }
          if (method === 'subscriptionResolve') return { playbackUrl: 'https://media.example/aggregate' + (options.sourceUrl.endsWith('/2') ? '-2' : '') + '.mp4', mimeType: 'video/mp4', ...(window.__native ? { requestHeaders: { Referer: 'https://shared.example/' } } : {}) }
          return {}
        },
      }
    }, sourceSelectionRequired)
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await page.locator('.android-top-search').click()
    await run(page)
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)) }
}

test('来源身份变化时直接打开选择器，保留搜索词与随包线路', { timeout: 15000 }, async () => fixture(async page => {
  const input = page.getByLabel('作品关键词')
  await input.fill('你的名字')
  const choose = page.getByRole('button', { name: '选择来源', exact: true })
  await choose.waitFor()
  assert.equal(await page.getByRole('button', { name: '重新搜索', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: '站内观看 你的名字' }).isEnabled(), true)
  assert.equal(await page.evaluate(() => window.__calls.filter(call => call.method === 'subscriptionSearch').length), 0)
  await choose.click()
  const dialog = page.getByRole('dialog', { name: '选择订阅' })
  await dialog.getByRole('button', { name: /当前站/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await input.inputValue(), '你的名字')
  await page.getByRole('button', { name: '搜索来源', exact: true }).click()
  await page.waitForFunction(() => window.__calls.some(call => call.method === 'subscriptionSearch' && call.keyword === '你的名字'))
}, true))

test('聚合快源先展示、失败可见、跨订阅原索引播放与历史不改变当前来源', { timeout: 25000 }, async () => fixture(async page => {
  assert.equal(await page.getByRole('button', { name: '当前来源', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('聚合作品')
  await page.locator('.android-search-form').getByRole('button', { name: '搜索来源' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.android-source-results li').length === 2)
  const sourceProgress = page.getByText('各来源进度', { exact: true })
  await sourceProgress.waitFor({ timeout: 1500 })
  assert.equal(await page.getByLabel('各来源搜索状态').isVisible(), false, '先显示快源作品，详细进度按需展开')
  await sourceProgress.click()
  assert.equal(await page.getByLabel('各来源搜索状态').isVisible(), true)
  assert.match(await page.getByLabel('各来源搜索状态').innerText(), /慢站\s+搜索中/)
  assert.match(await page.getByLabel('各来源搜索状态').innerText(), /坏站\s+失败/)
  await sourceProgress.click()
  await page.screenshot({ path: path.join(os.tmpdir(), 'sanye-android-aggregate-search.png'), fullPage: true })
  assert.equal((await page.evaluate(() => window.__calls.filter(call => call.method === 'subscriptionPreview'))).length, 0)
  await page.locator('.android-source-results li').first().getByRole('button', { name: '立即观看' }).click()
  await page.waitForFunction(() => document.querySelector('video')?.src === 'https://media.example/aggregate.mp4')
  await page.locator('.android-detail h3').filter({ hasText: /^选集/ }).waitFor()
  assert.equal(await page.locator('.android-detail .android-episode-grid button').count(), 2, '详情页应显示来源返回的全部选集')
  await page.locator('.android-player-next-tool[aria-label="下一集 · 第2集"]').waitFor({ state: 'attached' })
  await page.getByRole('button', { name: '播放第2集', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('video')?.src === 'https://media.example/aggregate-2.mp4')
  await page.getByRole('button', { name: '播放第1集', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('video')?.src === 'https://media.example/aggregate.mp4')
  const calls = await page.evaluate(() => window.__calls)
  const previews = calls.filter(call => call.method === 'subscriptionPreview')
  const resolves = calls.filter(call => call.method === 'subscriptionResolve')
  assert.ok(previews.length && resolves.length)
  assert.ok([...previews, ...resolves].every(call => call.sourceIndex === 1 && call.content.includes('快站')))
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:subscriptions:v1')))
  assert.equal(state.active, 'https://first.example/sub')
  assert.equal(state.activeSourceIndex, 0)
  await page.evaluate(() => {
    const video = document.querySelector('video')
    Object.defineProperty(video, 'currentTime', { configurable: true, value: 120 })
    Object.defineProperty(video, 'duration', { configurable: true, value: 1800 })
    video.dispatchEvent(new Event('pause'))
  })
  await page.waitForFunction(() => window.__history.length > 0)
  assert.ok((await page.evaluate(() => window.__history)).some(entry => entry.sourceContext?.sourceIndex === 1 && entry.sourceContext.content.includes('快站')))
}))

test('取消、切关键词与部分失败重试隔离迟到结果并重新请求', { timeout: 25000 }, async () => fixture(async page => {
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('旧作品')
  await page.locator('.android-search-form').getByRole('button', { name: '搜索来源' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.android-source-results li').length === 2)
  await page.getByRole('button', { name: '取消搜索', exact: true }).click()
  await page.getByText('各来源进度', { exact: true }).click()
  await page.locator('.android-search-source-states [data-status="cancelled"]').first().waitFor()
  await page.getByText('已取消搜索', { exact: true }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.getByLabel('作品关键词').fill('新作品')
  await page.waitForFunction(() => document.querySelector('.android-source-results')?.innerText.includes('新作品'))
  await page.evaluate(() => window.__release())
  await page.waitForFunction(() => document.querySelector('[role=alert]')?.innerText.includes('部分来源暂不可用'))
  assert.doesNotMatch(await page.locator('.android-source-results').innerText(), /旧作品/)
  const before = await page.evaluate(() => window.__calls.filter(call => call.method === 'subscriptionSearch' && call.keyword === '新作品').length)
  await page.evaluate(() => { window.__slow = true })
  await page.getByRole('button', { name: '重新搜索', exact: true }).click()
  await page.waitForFunction(before => window.__calls.filter(call => call.method === 'subscriptionSearch' && call.keyword === '新作品').length > before, before)
  await page.getByText('当前显示上次搜索结果', { exact: true }).waitFor()
  await page.getByRole('button', { name: '取消搜索', exact: true }).click()
  await page.getByText('已取消搜索，当前显示上次搜索结果', { exact: true }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.doesNotMatch(await page.locator('.android-panel').last().innerText(), /没有找到匹配作品/)
  const cancelled = await page.evaluate(() => window.__calls.filter(call => call.method === 'cancelSearch'))
  assert.ok(cancelled.length >= 2)
  assert.ok(cancelled.every(call => call.searchGroup.startsWith('android-aggregate-')))
}))

test('跨订阅聚合原生选集菜单及下一集使用作品冻结来源', { timeout: 15000 }, async () => fixture(async page => {
  await page.evaluate(() => { window.__native = true })
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('聚合作品')
  await page.locator('.android-search-form').getByRole('button', { name: '搜索来源' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.android-source-results li').length === 2)
  await page.locator('.android-source-results li').first().getByRole('button', { name: '立即观看' }).click()
  await page.waitForFunction(() => window.__opens.length === 1).catch(async cause => { throw new Error(`${cause.message}; 调用=${JSON.stringify(await page.evaluate(() => window.__calls))}; 页面=${await page.locator('body').innerText()}`) })
  const opening = await page.evaluate(() => window.__opens[0])
  assert.deepEqual(opening.choices.map(choice => choice.id), ['episode1\u0000main', 'episode2\u0000main'])
  assert.equal(opening.hasNext, true)
  assert.equal(opening.hasPrevious, false)
  await page.evaluate(() => {
    const request = window.__opens[0]
    for (const listener of window.__nativeListeners) listener({ id: request.id, reason: 'transition', action: 'next', position: 20, duration: 100, firstFrame: true, playing: false, closed: false })
  })
  await page.waitForFunction(() => window.__opens.length === 2)
  const next = await page.evaluate(() => window.__opens[1])
  assert.equal(next.url, 'https://media.example/aggregate-2.mp4')
  assert.equal(next.hasPrevious, true)
  assert.equal(next.choices.find(choice => choice.selected).id, 'episode2\u0000main')
  const resolves = await page.evaluate(() => window.__calls.filter(call => call.method === 'subscriptionResolve'))
  assert.ok(resolves.every(call => call.sourceIndex === 1 && call.content.includes('快站')))
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:subscriptions:v1')).active), 'https://first.example/sub')
}))

test('跨来源同名作品合并为一张卡片并显示来源数量', { timeout: 15000 }, async () => fixture(async page => {
  await page.evaluate(() => {
    const original = window.Capacitor.nativePromise
    window.Capacitor.nativePromise = async (plugin, method, options) => {
      if (method === 'subscriptionSearch') {
        const name = JSON.parse(options.content).exportedMediaSourceDataList.mediaSources[options.sourceIndex].arguments.name
        return { hits: [{
          title: '同名作品 第二季', sourceUrl: `https://${name}.example.org/p/1`,
          coverUrl: `https://${name}.example.org/cover.jpg`, summary: '', sourceIndex: options.sourceIndex,
        }] }
      }
      return original(plugin, method, options)
    }
  })
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('同名作品')
  await page.locator('.android-search-form').getByRole('button', { name: '搜索来源' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.android-source-results:not(.android-bundled-search-results) li').length === 1)
  const row = page.locator('.android-source-results:not(.android-bundled-search-results) li')
  assert.match(await row.innerText(), /5 个来源/)
  await row.getByRole('button', { name: '立即观看' }).click()
  await page.waitForFunction(() => window.__calls.some(call => call.method === 'subscriptionPreview'))
  const previews = await page.evaluate(() => window.__calls.filter(call => call.method === 'subscriptionPreview'))
  assert.equal(previews[0].sourceIndex, 0)
  assert.equal(JSON.parse(previews[0].content).exportedMediaSourceDataList.mediaSources[0].arguments.name, '当前站')
}))

test('真实桥接慢源十二秒超时，快源结果保留并可重试', { timeout: 22000 }, async () => fixture(async page => {
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('超时作品')
  await page.locator('.android-search-form').getByRole('button', { name: '搜索来源' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.android-source-results li').length === 2)
  await page.getByText('各来源进度', { exact: true }).click()
  await page.locator('.android-search-source-states [data-status="timeout"]').first().waitFor({ timeout: 15000 })
  assert.match(await page.getByLabel('各来源搜索状态').innerText(), /慢站\s+超时/)
  assert.equal(await page.locator('.android-source-results li').count(), 2)
  assert.match(await page.getByRole('alert').innerText(), /部分来源暂不可用/)
  assert.ok((await page.evaluate(() => window.__calls.filter(call => call.method === 'cancelSearch'))).length)
}))

test('全部来源失败时明确区分搜索失败与无匹配', { timeout: 10000 }, async () => fixture(async page => {
  await page.evaluate(() => { window.__offline = true })
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('来源全部失败验收')
  await page.getByRole('button', { name: '搜索来源', exact: true }).click()
  const failure = page.getByRole('alert')
  await failure.waitFor()
  assert.match(await failure.innerText(), /所有在线来源暂不可用/)
  assert.equal(await page.getByText('没有找到匹配作品', { exact: true }).count(), 0)
  await page.getByText('各来源进度', { exact: true }).click()
  const states = page.getByLabel('各来源搜索状态')
  assert.equal(await states.locator('[data-status="failed"]').count(), await states.locator('li').count())
  await page.evaluate(() => { window.__offline = false })
  await failure.getByRole('button', { name: '重新搜索', exact: true }).click()
  await page.locator('.android-source-results li').first().waitFor()
  await page.evaluate(() => window.__release())
}))

test('首次无结果时主动取消只提示已取消，不显示失败或无匹配', { timeout: 10000 }, async () => fixture(async page => {
  await page.evaluate(() => { window.__slow = true })
  await page.getByRole('button', { name: '全部已保存来源', exact: true }).click()
  await page.getByLabel('作品关键词').fill('取消前无结果')
  await page.locator('.android-search-form').getByRole('button', { name: '搜索来源' }).click()
  await page.getByRole('button', { name: '取消搜索', exact: true }).click()
  await page.getByText('已取消搜索', { exact: true }).waitFor()
  await page.waitForFunction(() => !document.querySelector('.android-search-form button').disabled)
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.equal(await page.getByText('没有找到匹配作品', { exact: true }).count(), 0)
  assert.equal(await page.locator('.android-source-results li').count(), 0)
}))
