const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createMediaHeaderStore, injectHeaders } = require('./mediaHeaders.cjs')

test('仅按精确 HTTPS 源保存 Referer/User-Agent 并在过期后失效', () => {
  let now = 1000
  const store = createMediaHeaderStore(() => now)
  const result = store.set('https://media.example.org/a.m3u8?token=hidden', {
    referer: 'https://source.example.org/watch',
    'User-Agent': 'sanye/1.0',
  })
  assert.equal(result.origin, 'https://media.example.org')
  assert.deepEqual(store.forUrl('https://media.example.org/segment.ts'), {
    Referer: 'https://source.example.org/watch',
    'User-Agent': 'sanye/1.0',
  })
  assert.equal(store.forUrl('https://other.example.org/segment.ts'), null)
  now += 31 * 60 * 1000
  assert.equal(store.forUrl('https://media.example.org/segment.ts', now), null)
})

test('拒绝凭据头、私网和控制字符，并只合并到请求副本', () => {
  const store = createMediaHeaderStore()
  assert.throws(() => store.set('https://media.example.org/a', { Authorization: 'Bearer secret' }), /不支持/)
  assert.throws(() => store.set('https://127.0.0.1/a', { Referer: 'https://source.example.org/' }), /私网/)
  assert.throws(() => store.set('https://media.example.org/a', { Referer: 'https://source.example.org/\nInjected' }), /无效/)
  const original = { Accept: '*/*' }
  assert.deepEqual(injectHeaders(original, { Referer: 'https://source.example.org/' }), {
    Accept: '*/*', Referer: 'https://source.example.org/',
  })
  assert.deepEqual(original, { Accept: '*/*' })
})

test('明确源可单独清理', () => {
  const store = createMediaHeaderStore()
  const first = store.set('https://a.example.org/video', { Referer: 'https://source.example.org/' })
  store.set('https://b.example.org/video', { 'User-Agent': 'sanye/1.0' })
  store.clear(first.origin)
  assert.equal(store.forUrl('https://a.example.org/segment'), null)
  assert.equal(store.forUrl('https://b.example.org/segment')['User-Agent'], 'sanye/1.0')
})
