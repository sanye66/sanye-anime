const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const ts = require('../sanye_client/node_modules/typescript')

function loadApi(storage) {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').resolve(__dirname, '../sanye_client/src/video/externalWatchHistory.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, URL, TextEncoder, localStorage: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key),
  } })
  return exports
}
function fixture(storage = new Map()) {
  return { api: loadApi(storage), storage, reload: () => loadApi(storage) }
}
const entry = (id, positionSeconds = 18, updatedAt = Date.now() - 1000) => ({
  key: JSON.stringify([`https://example.org/show/${id}`, '', '']), sourceUrl: `https://example.org/show/${id}`,
  title: `记录${id}`, episodeId: id, episodeTitle: '第1集', positionSeconds, durationSeconds: 1200,
  completed: false, updatedAt,
})

test('观看记录导出只保留明确字段，导入合并保留较新位置，重复导入幂等', async () => {
  const { api } = fixture()
  await api.saveExternalWatchHistory({ ...entry(1), credential: 'must-not-export' })
  const backup = api.exportExternalWatchHistory()
  assert.equal(backup.includes('must-not-export'), false)
  assert.equal(backup.includes('credential'), false)
  await api.saveExternalWatchHistory(entry(1, 0, Date.now()))
  assert.equal(await api.importExternalWatchHistory(backup), 0)
  assert.equal(api.readExternalWatchHistory()[0].positionSeconds, 0)
  await api.removeExternalWatchHistory()
  assert.equal(await api.importExternalWatchHistory(backup), 1)
  assert.equal(await api.importExternalWatchHistory(backup), 0)
})

test('损坏或超大备份不会清空本机记录，不接受凭证地址或未知格式', async () => {
  const { api } = fixture()
  await api.saveExternalWatchHistory(entry(1))
  for (const text of ['{', JSON.stringify({ entries: [] }), JSON.stringify({ format: 'sanye_external_history', version: 1,
    entries: [entry(2), { ...entry(3), sourceUrl: 'https://user:secret@example.org/show' }] }), 'x'.repeat(512 * 1024 + 1)]) {
    await assert.rejects(api.importExternalWatchHistory(text))
    assert.equal(api.readExternalWatchHistory().length, 1)
    assert.equal(api.readExternalWatchHistory()[0].episodeId, 1)
  }
})

test('删除和清空阻止旧播放会话复活历史，新的观看会话可正常记录', async () => {
  const { api, reload } = fixture()
  const value = entry(1)
  const oldSession = Date.now() - 1000
  await api.saveExternalWatchHistory(value, oldSession)
  assert.equal(await api.removeExternalWatchHistory(value.key), true)
  await api.saveExternalWatchHistory({ ...value, positionSeconds: 30 }, oldSession)
  assert.equal(api.readExternalWatchHistory().length, 0)
  await api.saveExternalWatchHistory(value, Date.now() + 1)
  assert.equal(api.readExternalWatchHistory().length, 1)
  await api.removeExternalWatchHistory()
  await api.saveExternalWatchHistory(value, oldSession)
  assert.equal(api.readExternalWatchHistory().length, 0)
  const restarted = reload()
  await restarted.saveExternalWatchHistory({ ...value, positionSeconds: 45 }, oldSession)
  assert.equal(restarted.readExternalWatchHistory().length, 0)
  await restarted.saveExternalWatchHistory({ ...value, positionSeconds: 46 }, Date.now() + 1)
  assert.equal(restarted.readExternalWatchHistory()[0].positionSeconds, 46)
})

test('版本不兼容会明确拒绝且不覆盖现有历史', async () => {
  const { api } = fixture()
  await api.saveExternalWatchHistory(entry(1))
  await assert.rejects(api.importExternalWatchHistory(JSON.stringify({
    format: 'sanye_external_history',
    version: 2,
    entries: [],
  })), /请选择 sanye_anime 导出的观看记录备份/)
  assert.equal(api.readExternalWatchHistory()[0].episodeId, 1)
})

test('恢复备份后旧播放器不能覆盖恢复的新记录，聚合来源身份保留', async () => {
  const { api } = fixture()
  const current = entry(1)
  const oldSession = Date.now() - 1000
  await api.saveExternalWatchHistory(current, oldSession)
  const imported = { ...current, positionSeconds: 99, updatedAt: Date.now(), aggregate: true,
    generation: '1:test', subscriptionUrl: 'https://example.org/sub.json', sourceIndex: 2 }
  await api.importExternalWatchHistory(JSON.stringify({ format: 'sanye_external_history', version: 1, entries: [imported] }))
  const restored = api.readExternalWatchHistory().find(item => item.aggregate)
  assert.equal(restored.positionSeconds, 99)
  assert.equal(api.externalWatchLocation(restored).query.aggregate, 'saved')
  assert.equal(JSON.parse(api.exportExternalWatchHistory()).entries.find(item => item.aggregate).generation, '1:test')
  await api.saveExternalWatchHistory({ ...restored, positionSeconds: 1 }, oldSession)
  assert.equal(api.readExternalWatchHistory().find(item => item.aggregate).positionSeconds, 99)
})

test('备份拒绝来源地址中的敏感查询参数及片段', async () => {
  const { api } = fixture()
  for (const sourceUrl of ['https://example.org/show?token=private-token', 'https://example.org/show#credential']) {
    await api.saveExternalWatchHistory({ ...entry(1), sourceUrl }, Date.now() + 1)
    assert.throws(() => api.exportExternalWatchHistory(), /授权参数或片段/)
    await assert.rejects(api.importExternalWatchHistory(JSON.stringify({ format: 'sanye_external_history', version: 1,
      entries: [{ ...entry(1), sourceUrl }] })), /授权参数或片段/)
    await api.removeExternalWatchHistory()
  }
})
