const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const ts = createRequire(path.resolve(__dirname, '../sanye_client/package.json'))('typescript')
const scope = { exports: {}, setTimeout, clearTimeout, Error }
const source = fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/aggregateSearch.ts'), 'utf8')
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, scope)
const { searchAggregate } = scope.exports
const sources = Array.from({ length: 5 }, (_, index) => ({ key: String(index), name: `来源${index}`, context: { content: `规则${index}`, sourceIndex: index } }))
const hit = { title: '作品 第二季', sourceUrl: 'https://same.example/work', coverUrl: '', summary: '' }
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }

test('冻结详情只接受自身来源选集，普通详情与播放器仍拒绝跨规则污染', () => {
  const app = fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/platform/android/androidApp.vue'), 'utf8')
  const body = app.slice(app.indexOf('function belongsToActiveSubscription('), app.indexOf('function episodeNumberKey('))
  const active = { content: '当前规则', sourceIndex: 0 }, frozen = { content: '作品原规则', sourceIndex: 1 }
  const preview = { sourceUrl: hit.sourceUrl, sourceContext: frozen, episodes: [
    { id: 'ep1', sourceContext: frozen }, { id: 'ep2', sourceContext: frozen }, { id: 'foreign', sourceContext: active },
  ] }
  const context = { usingSubscription: { value: true }, activeSubscriptionContent: () => active.content, activeSubscriptionSourceIndex: () => active.sourceIndex,
    frozenPreviewContext: { value: null }, bundledPreviewAdopted: { value: false }, bundledWork: { value: null },
    sourcePreview: { value: preview }, selected: { value: { url: preview.sourceUrl, sourceContext: frozen } },
    sameHistorySource: (left, right) => left?.content === right?.content && left?.sourceIndex === right?.sourceIndex,
    computed: getter => ({ get value() { return getter() } }), Set,
  }
  vm.createContext(context)
  vm.runInContext(ts.transpileModule(body + '\nthis.readEpisodes = () => currentPreviewEpisodes.value; this.readPlayer = () => playerEpisodes.value', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context)
  assert.equal(context.readEpisodes().length, 0)
  context.frozenPreviewContext.value = frozen
  assert.deepEqual(Array.from(context.readEpisodes(), episode => episode.id), ['ep1', 'ep2'])
  assert.equal(context.readPlayer().length, 2)
  context.selected.value.sourceContext = active
  assert.equal(context.readPlayer().length, 0)
  context.frozenPreviewContext.value = active
  assert.equal(context.readEpisodes().length, 0)
})

test('并发至多三个，快源渐进显示，完整规则及原索引隔离同一地址', async () => {
  const gates = sources.map(deferred)
  let active = 0, maximum = 0
  const updates = []
  const pending = searchAggregate({ sources, keyword: '作品', signal: new AbortController().signal, progress: value => updates.push(value), search: async source => {
    active++; maximum = Math.max(maximum, active)
    await gates[Number(source.key)].promise
    active--
    return { hits: [hit] }
  } })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(active, 3)
  gates[1].resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates.at(-1).hits.length, 1)
  assert.equal(updates.at(-1).hits[0].sourceContext.content, '规则1')
  assert.equal(updates.at(-1).hits[0].sourceContext.sourceIndex, 1)
  for (const gate of gates) gate.resolve()
  const result = await pending
  assert.equal(maximum, 3)
  assert.equal(result.hits.length, 5)
  assert.equal(result.completed, 5)
  assert.equal(result.warnings.length, 0)
})

test('单源失败、超时及部分失败保留其他来源且不可标为完整成功', async () => {
  const cancelled = []
  const result = await searchAggregate({ sources: sources.slice(0, 4), keyword: '作品', signal: new AbortController().signal, timeoutMs: 30,
    cancel: source => cancelled.push(source.key), search: async source => {
      if (source.key === '0') return { hits: [hit] }
      if (source.key === '1') throw new Error('失败')
      if (source.key === '2') return new Promise(() => {})
      return { hits: [hit], warnings: ['部分失败'] }
    } })
  assert.equal(result.hits.length, 2)
  assert.deepEqual(Array.from(result.sources, source => source.status), ['success', 'failed', 'timeout', 'partial'])
  assert.equal(result.warnings.length, 3)
  assert.deepEqual(cancelled, ['2'])
})

test('空结果、网络失败和契约不兼容使用独立来源状态', async () => {
  const result = await searchAggregate({ sources: sources.slice(0, 4), keyword: '作品', signal: new AbortController().signal,
    search: async source => {
      if (source.key === '0') return { hits: [] }
      if (source.key === '1') throw new Error('JSONPath 格式无效')
      if (source.key === '2') throw new Error('网络不可用')
      return { hits: [hit] }
    } })
  assert.deepEqual(Array.from(result.sources, source => source.status), ['empty', 'invalid', 'failed', 'success'])
  assert.deepEqual(Array.from(result.warnings), ['来源1: invalid', '来源2: failed'])
})

test('取消立即结束并停止待执行来源，迟到响应不再发布', async () => {
  const controller = new AbortController(), gate = deferred(), updates = [], requests = []
  const pending = searchAggregate({ sources, keyword: '旧词', signal: controller.signal, progress: value => updates.push(value), search: async source => { requests.push(source.key); await gate.promise; return { hits: [hit] } } })
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  const result = await pending
  assert.equal(requests.length, 3)
  assert.ok(result.sources.every(source => source.status === 'cancelled'))
  assert.equal(result.hits.length, 0)
  const count = updates.length
  gate.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates.length, count)
})

test('已取消请求不启动来源，响应索引错配不污染结果', async () => {
  const controller = new AbortController()
  controller.abort()
  let calls = 0
  const cancelled = await searchAggregate({ sources, keyword: '作品', signal: controller.signal, search: async () => { calls++; return { hits: [] } } })
  assert.equal(calls, 0)
  assert.ok(cancelled.sources.every(source => source.status === 'cancelled'))
  const mismatch = await searchAggregate({ sources: sources.slice(0, 1), keyword: '作品', signal: new AbortController().signal, search: async () => ({ hits: [{ ...hit, sourceIndex: 2 }] }) })
  assert.equal(mismatch.hits.length, 0)
  assert.equal(mismatch.sources[0].status, 'invalid')
})
