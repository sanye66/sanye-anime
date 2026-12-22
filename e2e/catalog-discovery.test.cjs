const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const path = require('node:path')
const vm = require('node:vm')
const { chromium } = require('playwright')
const ts = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))('typescript')

const origin = process.env.SANYE_FRONTEND_URL || 'http://127.0.0.1:4173'
const source = readFileSync(path.resolve(__dirname, '../sanye_client/src/data/catalogDiscovery.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const discoveryModule = { exports: {} }
vm.runInNewContext(compiled, {
  module: discoveryModule,
  exports: discoveryModule.exports,
  require: () => ({}),
  Intl,
})
const discovery = discoveryModule.exports
const displaySource = readFileSync(path.resolve(__dirname, '../sanye_client/src/data/displayCatalog.ts'), 'utf8')
const compiledDisplay = ts.transpileModule(displaySource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const displayModule = { exports: {} }
vm.runInNewContext(compiledDisplay, {
  module: displayModule,
  exports: displayModule.exports,
  require: () => ({}),
})
const catalogSource = readFileSync(path.resolve(__dirname, '../sanye_client/src/data/animeCatalog.ts'), 'utf8')
const compiledCatalog = ts.transpileModule(catalogSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const catalogModule = { exports: {} }
vm.runInNewContext(compiledCatalog, {
  module: catalogModule,
  exports: catalogModule.exports,
  require: name => name === '@/desktop'
    ? { desktopMode: false }
    : name === './displayCatalog' ? displayModule.exports : name,
  Intl,
})
const catalog = catalogModule.exports

function card(id, title, overrides = {}) {
  const year = overrides.year ?? 2026
  return {
    id,
    title,
    originalTitle: '',
    type: '电视动画',
    year,
    score: 8,
    status: '已发布',
    tags: ['奇幻'],
    updateText: '已完结',
    language: 'ja',
    broadcastYear: year,
    broadcastQuarter: 1,
    ...overrides,
  }
}

test('正式目录包含展示授权数据，同时保留可播放白名单的授权边界', () => {
  const summary = catalog.catalogAuthorizationSummary()
  assert.equal(summary.total, 30)
  assert.equal(summary.displayOnly, 24)
  assert.equal(summary.playableVerified, 0)
  assert.equal(summary.verified, 24)
  assert.equal(summary.required, 20)
  assert.equal(summary.complete, true)
  assert.equal(summary.status, 'verified')
  for (const item of catalog.animeCatalog.filter(item => item.provenance.rightsStatus === 'blocked-external')) {
    assert.match(item.provenance.sourceUrl, /^https:\/\//)
    assert.equal(item.provenance.rightsStatus, 'blocked-external')
    assert.match(item.provenance.evidence, /GAP-005/)
  }
  for (const item of catalog.animeCatalog.filter(item => item.provenance.rightsStatus === 'display-only')) {
    assert.match(item.provenance.sourceUrl, /^https:\/\/anilist\.co\/anime\/\d+$/)
    assert.equal(item.provenance.rightsStatus, 'display-only')
    assert.match(item.provenance.evidence, /仅用于目录展示/)
    assert.match(item.cover, /^https:\/\/s4\.anilist\.co\//)
  }
  assert.equal(new Set(catalog.animeCatalog.map(item => `${item.seriesKey}:${item.seasonOrder}`)).size,
    catalog.animeCatalog.length)
  assert.ok(catalog.animeCatalog.every(item => item.language === 'ja'))
  assert.equal(catalog.animeCatalog.find(item => item.slug === '127').broadcastYear, 2016)
  assert.equal(catalog.animeCatalog.find(item => item.slug === '127').broadcastQuarter, 3)
  assert.equal(catalog.animeCatalog.find(item => item.slug === '128').broadcastQuarter, undefined)
})

test('目录身份区分同名杂项、跨季、Part、特别篇和剧场版，并按稳定顺序排列', () => {
  const seasons = [
    card(137, '无职转生 OAD 特别篇', { tags: ['特别篇'] }),
    card(128, '无职转生 第三季'),
    card(135, '无职转生 第二季 Part.2'),
    card(136, '无职转生 第二季'),
    card(133, '无职转生 第一季'),
  ]
  const identities = seasons.map(discovery.inferCatalogIdentity)
  assert.equal(new Set(identities.map(item => item.key)).size, seasons.length)
  assert.deepEqual(identities.map(item => item.kind), ['special', 'main', 'main', 'main', 'main'])
  assert.deepEqual(identities.map(item => item.order), [900, 300, 201, 200, 100])
  assert.deepEqual(
    [...seasons].sort(discovery.compareCatalogEntries).map(item => item.id),
    [133, 136, 135, 128, 137],
  )
  assert.notEqual(
    discovery.inferCatalogIdentity(card(1, '你的名字')).key,
    discovery.inferCatalogIdentity(card(2, '你的名字是玫瑰')).key,
  )
  assert.equal(
    discovery.inferCatalogIdentity(card(1, '你的名字。')).key,
    discovery.inferCatalogIdentity(card(2, '你的名字')).key,
  )
})

test('目录去重保留不同季度，只折叠同一作品同一篇的重复入口', () => {
  const values = [
    card(1, '无职转生 第一季', { coverUrl: 'first' }),
    card(2, '无职转生·第一季', { coverUrl: 'duplicate' }),
    card(3, '无职转生 第二季'),
    card(4, '无职转生 OAD', { tags: ['OAD'] }),
  ]
  const deduped = discovery.dedupeCatalogEntries(values, (current, candidate) => candidate.coverUrl === 'duplicate')
  assert.equal(deduped.length, 3)
  assert.equal(deduped.find(item => item.title.includes('第一季')).coverUrl, 'duplicate')
})

test('片库 URL 恢复组合筛选、排序和分页，提交请求且去重同季度卡片', {
  timeout: 45_000,
}, async () => {
  const allItems = [
    card(501, '无职转生 第一季', { score: 9.5 }),
    card(502, '无职转生 第一季', { score: 9.5 }),
    card(503, '无职转生 第二季', { score: 9.3 }),
    card(504, '无职转生 第二季 Part.2', { score: 9.2, year: 2024, broadcastYear: 2024, broadcastQuarter: 2 }),
    card(505, '无职转生 第三季', { score: 9.1 }),
    card(506, '无职转生 OAD', { tags: ['特别篇'], score: 9 }),
    card(507, '旧城记录', { year: 2024, score: 8.8 }),
    ...Array.from({ length: 8 }, (_, index) => card(600 + index, `目录作品 ${index + 1}`, {
      score: Number((8.7 - index * 0.1).toFixed(1)),
    })),
  ]
  const requests = []
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/**', route => {
      const request = new URL(route.request().url())
      if (!request.pathname.endsWith('/anime')) return route.fulfill({ json: { code: 0, data: null } })
      requests.push(Object.fromEntries(request.searchParams))
      const pageNumber = Number(request.searchParams.get('page') || 1)
      const size = Number(request.searchParams.get('size') || 12)
      const kind = request.searchParams.get('kind')
      const season = Number(request.searchParams.get('season') || 0)
      const language = request.searchParams.get('language')
      const broadcastYear = Number(request.searchParams.get('broadcastYear') || 0)
      const broadcastQuarter = Number(request.searchParams.get('broadcastQuarter') || 0)
      const matching = allItems.filter(item => {
        const identity = discovery.inferCatalogIdentity(item)
        return (!kind || identity.kind === kind) && (!season || identity.season === season)
          && (!language || item.language === language)
          && (!broadcastYear || item.broadcastYear === broadcastYear)
          && (!broadcastQuarter || item.broadcastQuarter === broadcastQuarter)
      })
      const start = (pageNumber - 1) * size
      return route.fulfill({
        json: {
          code: 0,
          data: {
            items: matching.slice(start, start + size),
            page: pageNumber,
            size,
            total: matching.length,
            totalPages: Math.ceil(matching.length / size),
          },
        },
      })
    })

    await page.goto(origin + '/anime-repository?type=' + encodeURIComponent('电视动画')
      + '&status=' + encodeURIComponent('已完结') + '&tag=' + encodeURIComponent('奇幻')
      + '&year=2026&sort=score&page=1&keep=1')
    await page.locator('.repository-card').first().waitFor()
    assert.equal(await page.getByLabel('按类型筛选').inputValue(), '电视动画')
    assert.equal(await page.getByLabel('按状态筛选').inputValue(), '已完结')
    assert.equal(await page.getByLabel('按标签筛选').inputValue(), '奇幻')
    assert.equal(await page.getByLabel('按年份筛选').inputValue(), '2026')
    assert.equal(await page.getByLabel('作品排序').inputValue(), 'score')
    assert.deepEqual(requests.at(-1), {
      type: '电视动画', status: '已完结', tag: '奇幻', year: '2026', sort: 'score', page: '1', size: '50',
    })
    assert.equal(await page.locator('.repository-card').count(), 12, '同季度重复入口必须合并，且每页限制为 12 部')
    const scores = await page.locator('.repository-popularity').allTextContents()
    assert.deepEqual(scores.slice(0, 3), ['★ 9.5', '★ 9.3', '★ 9.2'])

    await page.getByRole('button', { name: '下一页 →', exact: true }).click()
    await page.waitForFunction(() => new URL(location.href).searchParams.get('page') === '2')
    await page.locator('.repository-card').first().waitFor()
    assert.equal(requests.at(-1).page, '1')
    assert.equal(requests.at(-1).size, '50')
    assert.equal(await page.locator('.repository-card').count(), 2)

    await page.getByRole('button', { name: '清除筛选', exact: true }).click()
    await page.locator('.repository-card').first().waitFor()
    const cleared = new URL(page.url())
    assert.equal(cleared.searchParams.get('keep'), '1')
    assert.equal(cleared.searchParams.has('type'), false)
    assert.equal(cleared.searchParams.has('status'), false)
    assert.equal(cleared.searchParams.has('tag'), false)
    assert.equal(cleared.searchParams.has('year'), false)
    assert.equal(cleared.searchParams.has('sort'), false)
    assert.equal(cleared.searchParams.has('page'), false)

    await page.getByLabel('按作品形态筛选').selectOption('正篇')
    await page.getByLabel('按作品季序筛选').selectOption('2')
    await page.locator('.repository-card').first().waitFor()
    assert.equal(requests.at(-1).kind, 'main')
    assert.equal(requests.at(-1).season, '2')
    assert.equal(new URL(page.url()).searchParams.get('kind'), 'main')
    assert.equal(new URL(page.url()).searchParams.get('season'), '2')
    assert.equal(await page.locator('.repository-card').count(), 2)

    await page.getByLabel('按语言筛选').selectOption('ja')
    await page.getByLabel('按播出季度筛选').selectOption('2024-Q2')
    await page.locator('.repository-card').first().waitFor()
    assert.equal(requests.at(-1).language, 'ja')
    assert.equal(requests.at(-1).broadcastYear, '2024')
    assert.equal(requests.at(-1).broadcastQuarter, '2')
    assert.equal(new URL(page.url()).searchParams.get('language'), 'ja')
    assert.equal(new URL(page.url()).searchParams.get('broadcastQuarter'), '2024-Q2')
    assert.equal(await page.locator('.repository-card').count(), 1)
  } finally {
    await browser.close()
  }
})

test('远端空结果、远端不可用和随包快照使用不同可见状态，本地类型筛选按真实类型生效', {
  timeout: 45_000,
}, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/**', route => {
      const request = new URL(route.request().url())
      if (!request.pathname.endsWith('/anime')) return route.fulfill({ json: { code: 0, data: null } })
      if (!['down', '无职', '你的名字'].includes(request.searchParams.get('keyword') || '')) {
        return route.fulfill({
          json: { code: 0, data: { items: [], page: 1, size: 12, total: 0, totalPages: 0 } },
        })
      }
      return route.fulfill({ status: 503, json: { code: 5002, message: 'unavailable' } })
    })

    await page.goto(origin + '/anime-repository?keyword=' + encodeURIComponent('真正为空'))
    await page.getByRole('heading', { name: '没有找到匹配作品' }).waitFor()
    assert.equal(await page.locator('.feed-error').count(), 0)

    await page.goto(origin + '/anime-repository?keyword=down&type=' + encodeURIComponent('电视动画'))
    await page.getByRole('status').filter({ hasText: '随包目录也没有匹配作品' }).waitFor()
    assert.equal(await page.getByRole('heading', { name: '没有找到匹配作品' }).count(), 0)

    await page.goto(origin + '/anime-repository?keyword=' + encodeURIComponent('无职')
      + '&type=' + encodeURIComponent('电视动画'))
    await page.getByRole('status').filter({ hasText: '正在显示随包目录' }).waitFor()
    assert.equal(await page.locator('.repository-card').count(), 5)

    await page.goto(origin + '/anime-repository?keyword=' + encodeURIComponent('你的名字'))
    await page.getByRole('status').filter({ hasText: '正在显示随包目录' }).waitFor()
    assert.equal(await page.locator('.repository-card').count(), 1)
    await page.locator('.repository-card-title strong').getByText('你的名字', { exact: true }).waitFor()
  } finally {
    await browser.close()
  }
})

test('热门展示目录提供真实资料但不冒充可播放资源', {
  timeout: 45_000,
}, async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.route('**/api/v1/**', route => route.fulfill({
      status: 503,
      json: { code: 5002, message: 'unavailable' },
    }))
    await page.goto(origin + '/anime/16498')
    await page.getByRole('heading', { name: '进击的巨人', exact: true }).waitFor()
    await page.getByText('热门目录展示：当前仅提供作品资料与封面来源，不提供视频播放或下载。请通过合法授权的来源观看。').waitFor()
    const source = page.getByRole('link', { name: '查看来源资料' })
    assert.equal(await source.getAttribute('href'), 'https://anilist.co/anime/16498')
    assert.equal(await page.getByText('站内观看', { exact: true }).count(), 0)
  } finally {
    await browser.close()
  }
})
