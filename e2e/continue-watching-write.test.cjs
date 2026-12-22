const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('../sanye_client/node_modules/typescript')

const progressPath = '/users/me/continue-watching/133/101'
const item = positionSeconds => ({ animeId: 133, episodeId: 101, positionSeconds, durationSeconds: 1200, completed: false })
const tick = () => new Promise(resolve => setImmediate(resolve))
class ApiError extends Error {
  constructor(code) {
    super(String(code))
    this.code = code
  }
}
const fixture = (read = async () => null) => {
  let token = 'account-a'
  const calls = []
  const compiled = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/api/favorite.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const scope = { exports: {}, DOMException, require(name) {
    if (name === '@/auth/session') return { getAccessToken: () => token, getDeviceId: () => 'device' }
    if (name === './http') return { ApiError, http: {
      get: read,
      put: (url, item) => new Promise((resolve, reject) => { calls.push({ url, item, resolve, reject }) }),
    } }
    throw Error('未知依赖 ' + name)
  } }
  vm.runInNewContext(compiled, scope)
  return {
    api: scope.exports.favoriteApi,
    ProgressSyncUnavailable: scope.exports.ProgressSyncUnavailable,
    calls,
    changeAccount: value => { token = value },
  }
}

test('继续观看列表兼容空响应和 items 包装', async () => {
  assert.equal((await fixture().api.continueWatching()).length, 0)
  const wrapped = fixture(async () => ({ items: [{ ...item(90), revision: 3 }] }))
  const items = await wrapped.api.continueWatching()
  assert.equal(items.length, 1)
  assert.equal(items[0].revision, 3)
})

test('回拖归零在同集请求队列中使用上一份成功回包的版本', async () => {
  const { api, calls } = fixture(async () => ({ ...item(300), revision: 8 }))
  const session = api.openContinueWatching(133, 101)
  assert.equal((await session.read()).positionSeconds, 300)
  const first = session.save(item(180))
  const zero = session.save(item(0))
  await tick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, progressPath)
  assert.equal(calls[0].item.revision, 8)
  calls[0].resolve({ ...item(180), revision: 9 })
  await first
  await tick()
  assert.equal(calls[1].item.revision, 9)
  assert.equal(calls[1].item.positionSeconds, 0)
  calls[1].resolve({ ...item(0), revision: 10 })
  await zero
})

test('切换账号后排队旧进度被取消，不写入新账号', async () => {
  const { api, calls, changeAccount } = fixture()
  const session = api.openContinueWatching(133, 101)
  await session.read()
  const first = session.save(item(180))
  const queued = session.save(item(0))
  const cancelled = [first, queued].map(request => assert.rejects(request, error => error.name === 'AbortError'))
  await tick()
  changeAccount('account-b')
  calls[0].resolve({ ...item(180), revision: 1 })
  await Promise.all(cancelled)
  assert.equal(calls.length, 1)
  const current = api.openContinueWatching(133, 101)
  await current.read()
  const saved = current.save(item(5))
  await tick()
  assert.equal(calls[1].item.revision, 0)
  calls[1].resolve({ ...item(5), revision: 1 })
  await saved
})

test('不同播放会话各自保留已读基线，冲突后队列必须等显式重新读取', async () => {
  let revision = 4
  let reads = 0
  const { api, calls } = fixture(async url => {
    assert.equal(url, progressPath)
    reads++
    return { ...item(10), revision }
  })
  const stale = api.openContinueWatching(133, 101)
  assert.equal((await stale.read()).revision, 4)
  revision = 5
  const newer = api.openContinueWatching(133, 101)
  assert.equal((await newer.read()).revision, 5)
  const first = stale.save(item(180))
  const queued = stale.save(item(0))
  const blocked = [first, queued].map(request => assert.rejects(request, error => error.code === 409))
  await tick()
  assert.equal(calls[0].item.revision, 4)
  calls[0].reject(new ApiError(409))
  await Promise.all(blocked)
  await assert.rejects(stale.save(item(30)), error => error.code === 409)
  assert.equal(calls.length, 1)
  assert.equal(reads, 2)
  const current = await stale.read()
  assert.equal(current.revision, 5)
  const recovered = stale.save(item(0))
  await tick()
  assert.equal(calls[1].item.revision, 5)
  calls[1].resolve({ ...item(0), revision: 6 })
  await recovered
})

test('首读未完成时切换账号，取消旧归属的读取和写入', async () => {
  let completeRead
  const { api, calls, changeAccount } = fixture(() => new Promise(resolve => { completeRead = resolve }))
  const session = api.openContinueWatching(133, 101)
  const rejected = assert.rejects(session.read(), error => error.name === 'AbortError')
  await tick()
  changeAccount('account-b')
  completeRead({ ...item(50), revision: 7 })
  await rejected
  await assert.rejects(session.save(item(180)), error => error.name === 'AbortError')
  assert.equal(calls.length, 0)
})

test('旧服务缺少单集接口或版本字段时禁止写入，不调用旧的集合写入', async () => {
  for (const read of [async () => { throw new ApiError(404) }, async () => item(300)]) {
    const { api, calls, ProgressSyncUnavailable } = fixture(read)
    const session = api.openContinueWatching(133, 101)
    await assert.rejects(session.read(), ProgressSyncUnavailable)
    await assert.rejects(session.save(item(10)), ProgressSyncUnavailable)
    assert.equal(calls.length, 0)
  }
})

test('从新版节点完成读取后遇到旧节点，单集写入失败后仍禁止降级覆盖', async () => {
  const { api, calls, ProgressSyncUnavailable } = fixture()
  const session = api.openContinueWatching(133, 101)
  await session.read()
  const pending = session.save(item(10))
  const rejected = assert.rejects(pending, ProgressSyncUnavailable)
  await tick()
  assert.equal(calls[0].url, progressPath)
  calls[0].reject(new ApiError(404))
  await rejected
  await assert.rejects(session.save(item(20)), ProgressSyncUnavailable)
  assert.equal(calls.length, 1)
})
