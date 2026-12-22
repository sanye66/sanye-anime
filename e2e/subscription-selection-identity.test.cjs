const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('../sanye_client/node_modules/typescript')
const vue = require('../sanye_client/node_modules/vue')

const url = 'https://example.org/sub.json'
const source = (name, host = name.toLowerCase(), extra = {}) => ({ factoryId: 'web-selector', version: 2, arguments: { name, searchConfig: { searchUrl: `https://${host}.example.org/search?wd={keyword}` }, ...extra } })
const apiSource = (name, searchHost = name.toLowerCase().replace(/\s+/g, '-'), detailHost = `${searchHost}-detail`) => ({
  factoryId: 'web-json-api', version: 1, arguments: {
    name,
    apiConfig: {
      searchUrl: `https://${searchHost}.example.org/search?wd={keyword}`,
      listPath: '$.data[*]', namePath: '$.name', sourcePath: '$.id',
      sourceTemplate: `https://${detailHost}.example.org/work/{source}`,
      episodesPath: '$.episodes[*]', episodeNamePath: '$.name', playbackPath: '$.media',
    },
  },
})
const content = sources => JSON.stringify({ exportedMediaSourceDataList: { mediaSources: sources } })
const compiled = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/subscriptions.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function fixture(sources, activeSourceIndex = 0, saved) {
  const storage = new Map(saved || [
    ['sanye:subscriptions:v1', JSON.stringify({ active: url, activeSourceIndex, items: [{ url, name: '合集', content: content(sources), updatedAt: 10 }] })],
    ['sanye:subscriptions:site-presets:v1', '1'],
  ])
  const calls = []
  let response = content(sources)
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, URL, TextEncoder, setTimeout, clearTimeout,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    require: name => name === 'vue' ? vue : name === '@capacitor/core'
      ? { Capacitor: { isNativePlatform: () => true }, registerPlugin: () => ({ async fetchSubscription() {
        if (response instanceof Error) throw response
        if (response instanceof Promise) return { content: await response }
        return { content: response }
      } }) }
      : { http: { async post(endpoint, body) { calls.push({ endpoint, body }); return [{ title: '作品', sourceUrl: 'https://a.example.org/work' }] } } },
  })
  return { sub: module.exports, storage, calls, respond(value) { response = value } }
}

test('刷新重排后保留来源身份，搜索与详情继续传递新的原数组索引', async () => {
  const f = fixture([source('A'), source('B')])
  const oldScope = f.sub.activeSubscriptionScope()
  f.respond(content([{ factoryId: 'unsupported', version: 1, arguments: { name: '不可用' } }, source('B'), source('A')]))
  await f.sub.refreshSubscription(url)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 2)
  assert.notEqual(f.sub.activeSubscriptionScope(), oldScope)
  await f.sub.searchSubscription('作品')
  await f.sub.previewSubscription('https://a.example.org/work', 2)
  await f.sub.resolveSubscription('https://a.example.org/work', 2)
  assert.deepEqual(f.calls.map(call => call.body.sourceIndex), [2, 2, 2])
  assert.equal(JSON.parse(f.calls[0].body.content).exportedMediaSourceDataList.mediaSources[2].arguments.name, 'A')
  assert.equal(fixture([], 0, f.storage).sub.activeSubscriptionSourceIndex(), 2)
})

test('JSON API 来源可选、可聚合，并以搜索与详情站点身份承受重排', async () => {
  const f = fixture([apiSource('API A'), apiSource('API B')])
  const rawApi = JSON.parse(f.sub.subscriptionState.value.items[0].content).exportedMediaSourceDataList.mediaSources[0]
  assert.equal(rawApi.arguments.apiConfig.searchUrl, 'https://api-a.example.org/search?wd={keyword}')
  const beforeIdentities = f.sub.sourceIdentities(f.sub.subscriptionState.value.items[0])
  assert.deepEqual(Array.from(f.sub.subscriptionChoices(), item => item.name), ['API A', 'API B'])
  assert.deepEqual(Array.from(f.sub.savedSubscriptionContexts(), item => item.sourceIndex), [0, 1])
  await f.sub.searchSubscription('作品')
  assert.equal(f.calls[0].body.sourceIndex, 0)
  f.sub.mergeSubscriptionBackup([{
    url, name: 'API 备份', content: content([apiSource('API B'), apiSource('API A')]), updatedAt: 20,
  }])
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 1)
  f.respond(content([{ factoryId: 'unsupported', version: 1, arguments: { name: '不可用' } }, apiSource('API B'), apiSource('API A')]))
  await f.sub.refreshSubscription(url)
  const afterIdentities = f.sub.sourceIdentities(f.sub.subscriptionState.value.items[0])
  assert.ok(beforeIdentities[0], `JSON API 来源身份缺失：${JSON.stringify(beforeIdentities)}`)
  assert.equal(afterIdentities[2], beforeIdentities[0])
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 2)
  await f.sub.previewSubscription('https://api-a-detail.example.org/work/1', 2)
  await f.sub.resolveSubscription('https://api-a-detail.example.org/work/1', 2)
  assert.deepEqual(f.calls.map(call => call.body.sourceIndex), [0, 2, 2])

  f.respond(content([apiSource('API A', 'api-a', 'other-detail')]))
  await f.sub.refreshSubscription(url)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
  assert.equal(f.sub.subscriptionState.value.sourceSelectionRequired, true)
})

test('更新解析器和搜索路径时保留同站点来源，同名不同站点重排不误认', async () => {
  const f = fixture([source('同名', 'a'), source('同名', 'b')])
  const updated = source('同名', 'a', { searchConfig: { searchUrl: 'https://a.example.org/new-search?q={keyword}', selectorSubjectFormatA: { selectLists: '.new-card' } } })
  f.respond(content([source('同名', 'b'), updated]))
  await f.sub.refreshSubscription(url)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 1)
  assert.match(f.sub.activeSubscriptionContent(), /new-card/)
})

test('本地规则编辑校验字段、预览来源，并在身份变化时要求重新选择', () => {
  const f = fixture([source('A'), source('B')])
  const preview = f.sub.validateSubscriptionContent(content([source('A'), source('B'), source('C')]))
  assert.deepEqual(Array.from(preview, item => item.name), ['A', 'B', 'C'])
  assert.match(f.sub.exportSubscriptionContent(url), /"mediaSources"/)

  f.sub.updateSubscriptionContent(url, content([source('A'), source('B')]))
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 0)
  assert.equal(f.sub.subscriptionState.value.sourceSelectionRequired, false)

  f.sub.updateSubscriptionContent(url, content([source('B')]))
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
  assert.equal(f.sub.subscriptionState.value.sourceSelectionRequired, true)
  assert.equal(f.sub.exportSubscriptionContent(url), content([source('B')]))
  assert.throws(() => f.sub.updateSubscriptionContent(url, '{}'), /订阅需包含/)
  assert.match(f.sub.activeSubscriptionContent(), /"name":"B"/)
})

test('本机规则在刷新及重载后保留，确认恢复时按身份重新匹配来源', async () => {
  for (const preset of ['https://apps.fengctv.com.cn/', 'https://v.dm-ghg.cn/', 'kazumi']) {
    const f = fixture([source('A')])
    const presetUrl = preset === 'kazumi' ? f.sub.kazumiPresetUrl : preset
    f.sub.addSitePreset(presetUrl, '本机订阅名称')
    const original = f.sub.exportSubscriptionContent(presetUrl)
    const rules = JSON.parse(original).exportedMediaSourceDataList.mediaSources
    f.sub.selectSubscription(presetUrl, 0)
    const edited = content([{ ...rules[0], arguments: { ...rules[0].arguments, note: '本机设置' } }, ...rules.slice(1)].reverse())
    f.sub.updateSubscriptionContent(presetUrl, edited)
    assert.equal(f.sub.activeSubscriptionSourceIndex(), rules.length - 1)
    const saved = JSON.parse(f.storage.get('sanye:subscriptions:v1'))
    delete saved.items.find(item => item.url === presetUrl).localEdited
    f.storage.set('sanye:subscriptions:v1', JSON.stringify(saved))

    const sub = fixture([], 0, f.storage).sub
    assert.equal(sub.activeSubscriptionSourceIndex(), rules.length - 1)
    assert.equal(sub.subscriptionNeedsRefresh(sub.activeSubscription()), false, '旧版本保存的预设编辑不会被自动刷新覆盖')
    await sub.refreshSubscription(presetUrl)
    sub.addSitePreset(presetUrl)
    assert.equal(sub.exportSubscriptionContent(presetUrl), edited)
    assert.equal(sub.activeSubscriptionSourceIndex(), rules.length - 1)
    await sub.restoreSubscriptionRules(presetUrl)
    assert.equal(sub.exportSubscriptionContent(presetUrl), original)
    assert.equal(sub.activeSubscription().name, '本机订阅名称')
    assert.equal(sub.activeSubscription().localEdited, false)
    assert.equal(sub.activeSubscriptionSourceIndex(), 0)
  }
})

test('待返回的普通刷新不会覆盖本机编辑或恢复已删除订阅，远端恢复失败保留编辑', async () => {
  const f = fixture([source('A'), source('B')])
  let complete
  f.respond(new Promise(resolve => { complete = resolve }))
  const pending = f.sub.refreshSubscription(url)
  const edited = content([source('B'), source('A')])
  f.sub.updateSubscriptionContent(url, edited)
  complete(content([source('C')]))
  await pending
  const reloaded = fixture([], 0, f.storage)
  assert.equal(reloaded.sub.exportSubscriptionContent(url), edited)
  assert.equal(reloaded.sub.activeSubscriptionSourceIndex(), 1)
  await reloaded.sub.refreshSubscription(url)
  assert.equal(reloaded.sub.exportSubscriptionContent(url), edited)
  reloaded.respond(new Error('离线'))
  await assert.rejects(reloaded.sub.restoreSubscriptionRules(url), /离线/)
  assert.equal(reloaded.sub.exportSubscriptionContent(url), edited)
  assert.equal(reloaded.sub.activeSubscriptionSourceIndex(), 1)
  reloaded.respond(content([source('B')]))
  await reloaded.sub.restoreSubscriptionRules(url)
  assert.equal(reloaded.sub.subscriptionState.value.sourceSelectionRequired, true)
  assert.equal(reloaded.sub.activeSubscriptionSourceIndex(), -1)

  reloaded.respond(new Promise(resolve => { complete = resolve }))
  const deleting = reloaded.sub.refreshSubscription(url)
  reloaded.sub.removeSubscription(url)
  complete(edited)
  await deleting
  assert.equal(reloaded.sub.subscriptionState.value.items.some(item => item.url === url), false)
  assert.equal(reloaded.sub.subscriptionState.value.active, '')
})

test('删除已选来源后持久化待选择，后续刷新与重启均不自动选另一来源', async () => {
  const f = fixture([source('A'), source('B')])
  f.respond(content([source('B')]))
  await f.sub.refreshSubscription(url)
  assert.equal(f.sub.subscriptionState.value.active, url)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
  assert.equal(f.sub.subscriptionState.value.sourceSelectionRequired, true)
  await assert.rejects(f.sub.searchSubscription('作品'), /重新选择/)
  await assert.rejects(f.sub.previewSubscription('https://a.example.org/work', 0), /重新选择/)
  await assert.rejects(f.sub.resolveSubscription('https://a.example.org/work', 0), /重新选择/)
  assert.equal(f.calls.length, 0)
  f.respond(content([source('A'), source('B')]))
  await f.sub.refreshSubscription(url)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
  const reloaded = fixture([], 0, f.storage).sub
  assert.equal(reloaded.activeSubscriptionSourceIndex(), -1)
  assert.equal(reloaded.subscriptionState.value.sourceSelectionRequired, true)
  const beforeSelection = JSON.stringify(reloaded.subscriptionState.value)
  assert.throws(() => reloaded.selectSubscription(url), /重新选择/)
  assert.equal(JSON.stringify(reloaded.subscriptionState.value), beforeSelection)
  reloaded.selectSubscription(url, 1)
  assert.equal(reloaded.activeSubscriptionSourceIndex(), 1)
  assert.equal(reloaded.subscriptionState.value.sourceSelectionRequired, false)
})

test('旧身份或新身份重复、缺少可靠站点、站点替换、名称替换均明确失效', async () => {
  const cases = [
    [[source('A'), source('A')], [source('A')]],
    [[source('A')], [source('A'), source('A')]],
    [[{ factoryId: 'web-selector', version: 2, arguments: { name: 'A' } }], [source('A')]],
    [[source('A', 'a')], [source('A', 'b')]],
    [[source('A', 'a')], [source('B', 'a')]],
    [[source('A')], [{ ...source('A'), version: 3 }]],
  ]
  for (const [before, after] of cases) {
    const f = fixture(before)
    f.respond(content(after))
    await f.sub.refreshSubscription(url)
    assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
    assert.equal(f.sub.subscriptionState.value.sourceSelectionRequired, true)
  }
})

test('网络失败、无效正文与存储失败保留原选择和正文', async () => {
  for (const failure of [new Error('离线'), '{invalid']) {
    const f = fixture([source('A'), source('B')], 1)
    const previous = JSON.stringify(f.sub.subscriptionState.value)
    f.respond(failure)
    await assert.rejects(f.sub.refreshSubscription(url))
    assert.equal(JSON.stringify(f.sub.subscriptionState.value), previous)
    assert.equal(f.sub.subscriptionRequests.value[url].loading, false)
  }
  const f = fixture([source('A'), source('B')], 1)
  const previous = JSON.stringify(f.sub.subscriptionState.value)
  f.respond(content([source('B'), source('A')]))
  f.storage.set = () => { throw new Error('存储已满') }
  await assert.rejects(f.sub.refreshSubscription(url), /存储已满/)
  assert.equal(JSON.stringify(f.sub.subscriptionState.value), previous)
})

test('备份合并按稳定身份重定位，旧备份保持选择，来源删除及歧义失效', () => {
  const f = fixture([source('A'), source('B')])
  const merge = (sources, updatedAt) => f.sub.mergeSubscriptionBackup([{ url, name: '备份', content: content(sources), updatedAt }])
  merge([source('B'), source('A')], 20)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 1)
  merge([source('A')], 15)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 1)
  merge([source('B')], 30)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
  assert.equal(fixture([], 0, f.storage).sub.subscriptionState.value.sourceSelectionRequired, true)
  f.sub.selectSubscription(url, 0)
  merge([source('B'), source('B')], 40)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
})

test('更新非当前订阅不触碰当前选择，失败备份合并不写入部分结果', async () => {
  const f = fixture([source('A'), source('B')], 1)
  f.respond(content([source('C')]))
  await f.sub.refreshSubscription('https://other.example.org/sub.json')
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 1)
  const previous = JSON.stringify(f.sub.subscriptionState.value)
  assert.throws(() => f.sub.mergeSubscriptionBackup([
    { url, name: '备份', content: content([source('B'), source('A')]), updatedAt: 20 },
    { url: 'https://broken.example.org/sub.json', name: '无效', content: '{invalid', updatedAt: 20 },
  ]))
  assert.equal(JSON.stringify(f.sub.subscriptionState.value), previous)
})

test('首次加载仍可选择第一条可用规则，失效后导入空正文仍阻止回退搜索', async () => {
  const initial = fixture([source('A')]).sub
  initial.selectSubscription('')
  initial.selectSubscription(url)
  assert.equal(initial.activeSubscriptionSourceIndex(), 0)
  const rss = fixture([{ factoryId: 'rss', version: 1, arguments: { name: '资源' } }], -1).sub
  rss.selectSubscription(url)
  assert.equal(rss.activeSubscriptionSourceIndex(), -1)
  assert.equal(rss.subscriptionState.value.sourceSelectionRequired, false)
  const f = fixture([], -1)
  f.respond(content([source('A'), source('B')]))
  await f.sub.refreshSubscription(url)
  assert.equal(f.sub.activeSubscriptionSourceIndex(), 0)
  f.sub.mergeSubscriptionBackup([{ url, name: '无缓存备份', updatedAt: Date.now() + 1000 }])
  assert.equal(f.sub.activeSubscriptionSourceIndex(), -1)
  assert.equal(f.sub.activeSubscription().url, url)
  await assert.rejects(f.sub.searchSubscription('作品'), /重新选择/)
  assert.equal(f.calls.length, 0)
  const reloaded = fixture([], 0, f.storage).sub
  assert.equal(reloaded.activeSubscription().url, url)
  assert.equal(reloaded.subscriptionState.value.sourceSelectionRequired, true)
  reloaded.removeSubscription(url)
  assert.equal(reloaded.subscriptionState.value.sourceSelectionRequired, false)
})
