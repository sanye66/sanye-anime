const { test } = require('node:test')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const path = require('node:path')

test('clearing the fragment cache does not retain a request still in flight', async () => {
  const { createFragmentCache, DEFAULT_FRAGMENT_CACHE_BYTES } = await import(pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/hlsFragmentCache.ts')))
  assert.equal(DEFAULT_FRAGMENT_CACHE_BYTES, 64 * 1024 * 1024)
  const pending = []
  class NetworkLoader {
    constructor() { this.stats = { aborted: false, loading: { start: 1, first: 1, end: 2 } } }
    load(context, _config, callbacks) { this.context = context; pending.push(() => callbacks.onSuccess({ url: context.url, data: new Uint8Array([7]).buffer, code: 200 }, this.stats, context, null)) }
    abort() { this.stats.aborted = true }
    destroy() {}
  }
  const { Loader, clear } = createFragmentCache({ DefaultConfig: { loader: NetworkLoader } }, () => true)
  const load = () => new Promise(resolve => new Loader().load({ url: 'https://example.com/part.ts', responseType: 'arraybuffer' }, {}, { onSuccess: resolve }))
  const first = load()
  assert.equal(pending.length, 1)
  clear()
  pending.shift()()
  await first
  const second = load()
  assert.equal(pending.length, 1, 'the next load must request the network after clear')
  pending.shift()()
  await second
  const third = load()
  assert.equal(pending.length, 0, 'a request started after clear can populate the cache')
  await third
})

test('expired fragments that are not requested again are swept without evicting hot entries', async () => {
  const { createFragmentCache, FRAGMENT_CACHE_SWEEP_INTERVAL_MS } = await import(
    pathToFileURL(path.resolve(__dirname, '../sanye_client/src/video/hlsFragmentCache.ts'))
  )
  let networkRequests = 0
  class NetworkLoader {
    constructor() { this.stats = { aborted: false, loading: { start: 1, first: 1, end: 2 } } }
    load(context, _config, callbacks) {
      networkRequests++
      this.context = context
      const warm = context.url.includes('hot')
      callbacks.onSuccess(
        { url: context.url, data: new Uint8Array(warm ? 24 : 16).buffer, code: 200 },
        this.stats,
        context,
        { getResponseHeader: name => name === 'Cache-Control' ? `max-age=${warm ? 600 : 0}` : null },
      )
    }
    abort() {}
    destroy() {}
  }

  let now = 1_000
  const originalNow = Date.now
  Date.now = () => now
  try {
    const { Loader } = createFragmentCache({ DefaultConfig: { loader: NetworkLoader } }, () => true, 64)
    const load = name => new Promise((resolve, reject) => {
      new Loader().load({ url: `https://example.com/${name}.ts`, responseType: 'arraybuffer' }, {}, {
        onSuccess: resolve,
        onError: reject,
        onTimeout: reject,
      })
    })

    await load('stale')
    assert.deepEqual(Loader.cacheStats(), { entries: 1, bytes: 16, maxBytes: 64 })

    now += FRAGMENT_CACHE_SWEEP_INTERVAL_MS
    await load('hot')
    assert.deepEqual(Loader.cacheStats(), { entries: 1, bytes: 24, maxBytes: 64 }, '未再次访问的过期分片应在低频清扫时释放')

    const requestsBeforeHotRead = networkRequests
    now += FRAGMENT_CACHE_SWEEP_INTERVAL_MS
    await load('hot')
    assert.equal(networkRequests, requestsBeforeHotRead, '清扫不得误删仍有效的热条目')
    assert.deepEqual(Loader.cacheStats(), { entries: 1, bytes: 24, maxBytes: 64 })
  } finally {
    Date.now = originalNow
  }
})
