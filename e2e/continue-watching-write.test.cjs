const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('../sanye_client/node_modules/typescript')

function fixture(read = async () => null) {
  let token = 'account-a'
  const calls = []
  const compiled = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../sanye_client/src/api/favorite.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText
  const scope = { exports: {}, DOMException, require(name) {
    if (name === '@/auth/session') return { getAccessToken: () => token, getDeviceId: () => 'device' }
    if (name === './http') return { http: { get: read, put: (url, item) => new Promise((resolve, reject) => { calls.push({ item, resolve, reject }) }) } }
    throw Error(`未知依赖 ${name}`)
  } }
  vm.runInNewContext(compiled, scope)
  return { api: scope.exports.favoriteApi, calls, changeAccount: value => { token = value } }
}
const item = positionSeconds => ({ animeId: 133, episodeId: 101, positionSeconds, durationSeconds: 1200, completed: false })
const tick = () => new Promise(resolve => setImmediate(resolve))

test('继续观看列表兼容空响应和 items 包装', async () => {
  const empty = fixture(async () => null)
  assert.equal((await empty.api.continueWatching()).length, 0)

  const wrapped = fixture(async () => ({ items: [{ ...item(90), revision: 3 }] }))
  const items = await wrapped.api.continueWatching()
  assert.equal(items.length, 1)
  assert.equal(items[0].revision, 3)
})

test('同集旧写入完成后才发送归零，前次失败不阻塞后续更新', async () => {
  const { api, calls } = fixture()
  const first = api.saveContinueWatching(item(180)).catch(() => {})
  const zero = api.saveContinueWatching(item(0))
  await tick()
  assert.equal(calls.length, 1)
  calls[0].reject(Error('临时网络失败'))
  await first
  await tick()
  assert.equal(calls.length, 2)
  assert.equal(calls[1].item.positionSeconds, 0)
  calls[1].resolve(item(0))
  await zero
})

test('切换账号后排队旧进度被取消，不写入新账号', async () => {
  const { api, calls, changeAccount } = fixture()
  const first = api.saveContinueWatching(item(180))
  const queued = api.saveContinueWatching(item(0))
  const cancelled = assert.rejects(queued, error => error.name === 'AbortError')
  await tick()
  changeAccount('account-b')
  calls[0].resolve(item(180))
  await first
  await cancelled
  assert.equal(calls.length, 1)
  const current = api.saveContinueWatching(item(5))
  await tick()
  assert.equal(calls.length, 2)
  calls[1].resolve(item(5))
  await current
})

test('首读已有版本，成功回包版本用于下一次前进、回退和归零', async () => {
  const reads = []
  const { api, calls } = fixture(async url => { reads.push(url); return { ...item(300), revision: 8 } })
  const first = api.saveContinueWatching(item(180))
  const zero = api.saveContinueWatching(item(0))
  await tick()
  assert.deepEqual(reads, ['/users/me/continue-watching/133/101'])
  assert.equal(calls[0].item.revision, 8)
  calls[0].resolve({ ...item(180), revision: 9 })
  await first
  await tick()
  assert.equal(calls[1].item.revision, 9)
  assert.equal(calls[1].item.positionSeconds, 0)
  calls[1].resolve({ ...item(0), revision: 10 })
  await zero
})

test('不存在的单集以版本零创建，列表读到的版本直接作为基线', async () => {
  const { api, calls } = fixture(async url => url.includes('?') ? [{ ...item(300), revision: 4 }] : null)
  await api.continueWatching()
  const existing = api.saveContinueWatching(item(10))
  await tick()
  assert.equal(calls[0].item.revision, 4)
  calls[0].resolve({ ...item(10), revision: 5 })
  await existing
  const created = api.saveContinueWatching({ ...item(0), episodeId: 102 })
  await tick()
  assert.equal(calls[1].item.revision, 0)
  calls[1].resolve({ ...item(0), episodeId: 102, revision: 1 })
  await created
})

test('冲突后排队和后续旧页面写入均被阻止，不自动读取新版本覆盖', async () => {
  let reads = 0
  const { api, calls } = fixture(async () => { reads++; return { ...item(10), revision: 1 } })
  const first = api.saveContinueWatching(item(180))
  const rejectedFirst = assert.rejects(first, error => error.code === 409)
  const queued = api.saveContinueWatching(item(0))
  const rejectedQueued = assert.rejects(queued, error => error.code === 409)
  await tick()
  calls[0].reject(Object.assign(Error('版本冲突'), { code: 409 }))
  await Promise.all([rejectedFirst, rejectedQueued])
  await assert.rejects(api.saveContinueWatching(item(30)), error => error.code === 409)
  assert.equal(calls.length, 1)
  assert.equal(reads, 1)
})

test('首读未完成时切换账号，旧位置不会使用新账号发出', async () => {
  let completeRead
  const { api, calls, changeAccount } = fixture(() => new Promise(resolve => { completeRead = resolve }))
  const pending = api.saveContinueWatching(item(180))
  const rejected = assert.rejects(pending, error => error.name === 'AbortError')
  await tick()
  changeAccount('account-b')
  completeRead({ ...item(50), revision: 7 })
  await rejected
  assert.equal(calls.length, 0)
})

test('显式重新读取后解除冲突，并以返回的新基线恢复写入', async () => {
  let reads = 0
  const { api, calls } = fixture(async () => ({ ...item(50), revision: ++reads }))
  const first = api.saveContinueWatching(item(180))
  const rejected = assert.rejects(first, error => error.code === 409)
  await tick()
  calls[0].reject(Object.assign(Error('版本冲突'), { code: 409 }))
  await rejected
  const current = await api.reloadContinueWatching(133, 101)
  assert.equal(current.revision, 2)
  const recovered = api.saveContinueWatching(item(0))
  await tick()
  assert.equal(calls[1].item.revision, 2)
  calls[1].resolve({ ...item(0), revision: 3 })
  await recovered
})
