const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:5173'
const sourceUrl = 'https://www.yhdmtv.cc/p/210580/153/0'
const entry = `${origin}/watch/external?sourceUrl=${encodeURIComponent(sourceUrl)}`
const episode = (id, number, name) => ({
  id, episodeNo: number, title: `第 ${number} 集`,
  sourcePageUrl: `https://www.yhdmtv.cc/p/210580/153/${number}`,
  playbackUrl: `https://media.example.test/${name}.mp4`, mimeType: 'video/mp4',
})

async function fixture(page, remoteEpisodes) {
  let readRemote = false
  await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }))
  await page.route('**/api/v1/anime/133/episodes', route => {
    readRemote = true
    return route.fulfill({ json: { code: 0, data: remoteEpisodes } })
  })
  await page.route('**/api/v1/anime/external-preview**', route => route.fulfill({ json: { code: 0, data: {
    title: '无职转生：到了异世界就拿出真本事', type: '电视动画', tags: [], sourceUrl,
    episodes: [episode(201, 1, 'external-one'), episode(202, 2, 'external-two')],
  } } }))
  await page.route('https://media.example.test/**', () => new Promise(() => {}))
  await page.goto(entry)
  await page.locator('video').waitFor()
  await page.locator('.episode-button').filter({ hasText: '第 2 集' }).first().click()
  await page.waitForFunction(() => document.querySelector('video')?.src.includes('external-two'))
  for (let i = 0; i < 40 && !readRemote; i++) await page.waitForTimeout(25)
  assert.equal(readRemote, true)
  await page.waitForTimeout(100)
}

test('外部第 2 集故障只切到随包第 2 集，缺少同集时显示失败', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    for (const sameEpisodeAvailable of [true, false]) {
      const page = await browser.newPage()
      await fixture(page, [episode(301, 1, 'bundled-one'), ...(sameEpisodeAvailable ? [episode(302, 2, 'bundled-two')] : [])])
      await page.locator('video').evaluate(video => video.dispatchEvent(new Event('error')))
      if (sameEpisodeAvailable) await page.waitForFunction(() => document.querySelector('video')?.src.includes('bundled-two'))
      else await page.locator('.player-overlay').filter({ hasText: '重新加载' }).waitFor()
      assert.match(await page.locator('.episode-button[aria-pressed="true"]').first().textContent(), /第 2 集/)
      assert.equal(await page.locator('video').evaluate(video => video.src.includes('bundled-one')), false)
      await page.close()
    }
  } finally { await browser.close() }
})

test('外部观看保存本机历史，个人页可返回原集并恢复进度', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await fixture(page, [episode(301, 1, 'bundled-one'), episode(302, 2, 'bundled-two')])
    await page.locator('video').evaluate(video => {
      Object.defineProperty(video, 'readyState', { configurable: true, get: () => 4 })
      Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
      Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 180, set: () => {} })
      video.dispatchEvent(new Event('loadedmetadata'))
      video.dispatchEvent(new Event('loadeddata'))
      video.dispatchEvent(new Event('timeupdate'))
      video.dispatchEvent(new Event('pause'))
    })
    await page.waitForFunction(() => !!localStorage.getItem('sanye:external-watch-history:v1'))
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:external-watch-history:v1')))
    assert.equal(saved[0].episodeId, 202)
    assert.equal(saved[0].positionSeconds, 180)
    await page.goto(`${origin}/mine`)
    await page.getByRole('region', { name: '外部观看记录', exact: true }).getByRole('link').click()
    await page.locator('video').waitFor()
    assert.match(await page.locator('.episode-button[aria-pressed="true"]').first().textContent(), /第 2 集/)
    const resumedAt = await page.locator('video').evaluate(video => {
      let position = 0
      Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
      Object.defineProperty(video, 'currentTime', { configurable: true, get: () => position, set: value => { position = value } })
      video.dispatchEvent(new Event('loadedmetadata'))
      return position
    })
    assert.equal(resumedAt, 180)
  } finally { await browser.close() }
})

test('已有历史时备用来源抢先返回不会把第 2 集改成第 1 集，原来源失败可匹配同集', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    for (const originalFailed of [false, true]) {
      const page = await browser.newPage()
      const alternative = 'https://www.yhdmtv.cc/p/alternative/0'
      await page.addInitScript(({ sourceUrl }) => localStorage.setItem('sanye:external-watch-history:v1', JSON.stringify([{
        key: JSON.stringify([sourceUrl, '', '']), sourceUrl, previewSourceUrl: sourceUrl,
        title: '来源竞速验收', episodeId: 202, episodeSourceUrl: 'https://www.yhdmtv.cc/p/original/2',
        episodeTitle: '第 2 集', positionSeconds: 180, durationSeconds: 1200, completed: false, updatedAt: Date.now(),
      }])), { sourceUrl })
      await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: null } }))
      await page.route('**/api/v1/anime/external-preview**', async route => {
        const original = new URL(route.request().url()).searchParams.get('sourceUrl') === sourceUrl
        if (original) await new Promise(resolve => setTimeout(resolve, 350))
        if (original && originalFailed) return route.fulfill({ status: 400, json: { code: 400, message: '来源不可用' } })
        return route.fulfill({ json: { code: 0, data: {
          title: '来源竞速验收', type: '电视动画', tags: [], sourceUrl: original ? sourceUrl : alternative,
          episodes: [1, 2].map(number => ({ ...episode((original ? 200 : 300) + number, number, `${original ? 'original' : 'alternative'}-${number}`),
            sourcePageUrl: `https://www.yhdmtv.cc/p/${original ? 'original' : 'alternative'}/${number}` })),
        } } })
      })
      await page.route('https://media.example.test/**', () => new Promise(() => {}))
      await page.goto(`${entry}&alternatives=${encodeURIComponent(alternative)}`)
      await page.locator('video').waitFor()
      assert.match(await page.locator('.episode-button[aria-pressed="true"]').first().textContent(), /第 2 集/)
      assert.match(await page.locator('video').getAttribute('src'), originalFailed ? /alternative-2/ : /original-2/)
      const actual = await page.locator('video').evaluate(video => {
        let position = 0
        Object.defineProperty(video, 'duration', { configurable: true, get: () => 1200 })
        Object.defineProperty(video, 'currentTime', { configurable: true, get: () => position, set: value => { position = value } })
        video.dispatchEvent(new Event('loadedmetadata'))
        return position
      })
      assert.equal(actual, 180)
      await page.close()
    }
  } finally { await browser.close() }
})

test('外部历史原集不存在时不自动播放首集，保留记录与明确恢复提示', { timeout: 30000 }, async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.addInitScript(({ sourceUrl }) => localStorage.setItem('sanye:external-watch-history:v1', JSON.stringify([{
      key: JSON.stringify([sourceUrl, '', '']), sourceUrl, title: '缺集验收', episodeId: 202,
      episodeSourceUrl: 'https://www.yhdmtv.cc/p/missing/2', episodeTitle: '第 2 集',
      positionSeconds: 180, durationSeconds: 1200, completed: false, updatedAt: Date.now(),
    }])), { sourceUrl })
    await page.route('**/api/v1/anime/external-preview**', route => route.fulfill({ json: { code: 0, data: {
      title: '缺集验收', type: '电视动画', tags: [], sourceUrl, episodes: [episode(201, 1, 'first')],
    } } }))
    await page.goto(entry)
    await page.getByText('上次观看的选集在当前来源中暂不可用，请返回搜索选择其他来源。历史记录仍保留。', { exact: true }).waitFor()
    assert.equal(await page.locator('video').count(), 0)
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sanye:external-watch-history:v1'))[0].positionSeconds), 180)
    await page.getByRole('button', { name: '从第一集开始', exact: true }).click()
    await page.locator('video').waitFor()
    assert.match(await page.locator('.episode-button[aria-pressed="true"]').first().textContent(), /第 1 集/)
  } finally { await browser.close() }
})

test('个人页可删除单条或清空外部历史，取消清空不丢记录', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 } })
    await page.addInitScript(() => {
      if (localStorage.getItem('history-seeded')) return
      localStorage.setItem('history-seeded', '1')
      localStorage.setItem('sanye:external-watch-history:v1', JSON.stringify([1, 2].map(id => ({
        key: `test-${id}`, sourceUrl: `https://example.org/show/${id}`, title: `记录${id}`, episodeId: id,
        episodeTitle: '第1集', positionSeconds: 18, durationSeconds: 1200, completed: false, updatedAt: Date.now(),
      }))))
    })
    await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }))
    await page.goto(`${origin}/mine`)
    await page.evaluate(() => {
      void navigator.locks.request('sanye-external-watch-history', () => new Promise(resolve => { window.releaseDelete = resolve }))
    })
    await page.waitForFunction(() => typeof window.releaseDelete === 'function')
    const remove = page.getByRole('button', { name: '删除 记录1 的外部观看记录', exact: true })
    await remove.focus()
    await page.keyboard.press('Enter')
    assert.equal(await remove.getAttribute('aria-disabled'), 'true')
    assert.equal(await remove.evaluate(node => node === document.activeElement), true)
    if (process.env.SANYE_HISTORY_FOCUS_SCREENSHOT) {
      await page.screenshot({ path: process.env.SANYE_HISTORY_FOCUS_SCREENSHOT })
    }
    await page.keyboard.press('Enter')
    const queuedDeletes = await page.evaluate(async () => (await navigator.locks.query()).pending
      .filter(lock => lock.name === 'sanye-external-watch-history').length)
    assert.equal(queuedDeletes, 1)
    await page.evaluate(() => window.releaseDelete())
    await page.getByRole('button', { name: '删除 记录1 的外部观看记录', exact: true }).waitFor({ state: 'detached' })
    assert.equal(await page.getByRole('button', { name: '删除 记录1 的外部观看记录', exact: true }).count(), 0)
    assert.equal(await page.getByRole('button', { name: '删除 记录2 的外部观看记录', exact: true })
      .evaluate(node => node === document.activeElement), true, '删除后应将焦点移到相邻记录')
    await page.getByRole('status').filter({ hasText: '已删除这条外部观看记录。' }).waitFor()
    const clear = page.getByRole('button', { name: '清空外部记录', exact: true })
    const confirm = page.getByRole('dialog', { name: '清空外部记录？' })
    await clear.click()
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    assert.equal(await clear.evaluate(node => node === document.activeElement), true)
    assert.equal(await page.getByRole('region', { name: '外部观看记录', exact: true }).getByRole('link').count(), 1)
    await clear.click()
    await confirm.getByRole('button', { name: '确认清空', exact: true }).click()
    await page.getByRole('region', { name: '外部观看记录', exact: true }).waitFor({ state: 'detached' })
    assert.equal(await page.getByRole('heading', { name: '观看记录备份', exact: true }).evaluate(node => node === document.activeElement), true)
    await page.reload()
    assert.equal(await page.getByRole('region', { name: '外部观看记录', exact: true }).count(), 0)
    assert.equal(await page.evaluate(() => localStorage.getItem('sanye:external-watch-history:v1')), null)
  } finally { await browser.close() }
})

test('观看历史备份可以下载并恢复，损坏导入保留已有记录', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ acceptDownloads: true })
    await page.addInitScript(() => {
      if (localStorage.getItem('backup-seeded')) return
      localStorage.setItem('backup-seeded', '1')
      const sourceUrl = 'https://example.org/show/1'
      localStorage.setItem('sanye:external-watch-history:v1', JSON.stringify([{
        key: JSON.stringify([sourceUrl, '', '']), sourceUrl, title: '备份验收', episodeId: 1, episodeTitle: '第1集',
        positionSeconds: 18, durationSeconds: 1200, completed: false, updatedAt: Date.now(),
      }]))
    })
    await page.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }))
    await page.goto(`${origin}/mine`)
    const downloaded = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出观看记录', exact: true }).click()
    const download = await downloaded
    const text = require('node:fs').readFileSync(await download.path(), 'utf8')
    assert.equal(JSON.parse(text).entries[0].positionSeconds, 18)
    await page.getByLabel('观看记录备份文件').setInputFiles({ name: '坏文件.json', mimeType: 'application/json', buffer: Buffer.from('{') })
    await page.getByRole('alert').filter({ hasText: '备份不是有效的 JSON 文件' }).waitFor()
    assert.equal(await page.getByRole('region', { name: '外部观看记录', exact: true }).getByRole('link').count(), 1)
    await page.getByRole('button', { name: '清空外部记录', exact: true }).click()
    await page.getByRole('dialog', { name: '清空外部记录？' }).getByRole('button', { name: '确认清空', exact: true }).click()
    await page.getByRole('region', { name: '外部观看记录', exact: true }).waitFor({ state: 'detached' })
    await page.getByLabel('观看记录备份文件').setInputFiles({ name: '备份.json', mimeType: 'application/json', buffer: Buffer.from(text) })
    await page.getByRole('status').filter({ hasText: '已合并 1 条较新的观看记录' }).waitFor()
    assert.equal(await page.getByRole('region', { name: '外部观看记录', exact: true }).getByRole('link').count(), 1)
  } finally { await browser.close() }
})

test('两个标签页的删除与旧进度写入共享锁，删除后记录不会复活', async () => {
  const browser = await chromium.launch()
  try {
    const compiled = require('../sanye_client/node_modules/typescript').transpileModule(
      require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../sanye_client/src/video/externalWatchHistory.ts'), 'utf8'),
      { compilerOptions: { module: 1, target: 9 } }).outputText
    const context = await browser.newContext()
    const first = await context.newPage(), second = await context.newPage()
    await context.route('**/api/v1/**', route => route.fulfill({ json: { code: 0, data: { items: [], total: 0 } } }))
    await first.goto(`${origin}/mine`); await second.goto(`${origin}/mine`)
    await first.evaluate(async code => {
      window.__historyModule = new Function('exports', `${code}; return exports`)({})
      window.__oldSession = Date.now() - 1000
      window.__entry = { key: 'shared', sourceUrl: 'https://example.org/show', title: '跨页验收', episodeId: 1,
        episodeTitle: '第1集', positionSeconds: 18, durationSeconds: 1200, completed: false, updatedAt: Date.now() }
      await window.__historyModule.saveExternalWatchHistory(window.__entry, window.__oldSession)
      window.__holding = navigator.locks.request('sanye-external-watch-history', () => new Promise(resolve => { window.__unlock = resolve }))
    }, compiled)
    await first.waitForFunction(() => !!window.__unlock)
    await first.evaluate(() => { window.__removing = window.__historyModule.removeExternalWatchHistory('shared') })
    const stale = second.evaluate(async code => {
      const module = new Function('exports', `${code}; return exports`)({})
      await module.saveExternalWatchHistory({ key: 'shared', sourceUrl: 'https://example.org/show', title: '跨页验收', episodeId: 1,
        episodeTitle: '第1集', positionSeconds: 99, durationSeconds: 1200, completed: false, updatedAt: Date.now() }, Date.now() - 1000)
    }, compiled)
    await first.evaluate(async () => { window.__unlock(); await window.__removing })
    await stale
    assert.equal(await second.evaluate(() => JSON.parse(localStorage.getItem('sanye:external-watch-history:v1') || '[]').length), 0)
  } finally { await browser.close() }
})
