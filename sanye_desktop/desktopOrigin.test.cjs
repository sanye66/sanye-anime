const { test } = require('node:test')
const assert = require('node:assert/strict')
const { isDesktopUrl, registerDesktopProtocol, mergeLegacyStorage } = require('./desktopOrigin.cjs')

test('transport uses the active loopback destination and authenticates upstream without carrying renderer cookies', async () => {
  const calls = []
  let handle
  let runtime = { origin: 'http://127.0.0.1:28710', ready: true, cookie: 'session' }
  registerDesktopProtocol({ handle(_scheme, handler) { handle = handler } }, async (url, options) => {
    calls.push({ url, options })
    return new Response(await new Response(options.body).text(), { headers: { 'Content-Type': 'application/json' } })
  }, () => runtime)
  const trustedRequest = new Request('sanye://app/api/v1/anime?limit=1', {
    method: 'POST', body: '{"id":1}', headers: { Origin: 'sanye://app', Cookie: 'other=value' },
  })
  assert.equal(await (await handle(trustedRequest)).text(), '{"id":1}')
  assert.equal(calls[0].url.href, 'http://127.0.0.1:28710/api/v1/anime?limit=1')
  assert.equal(calls[0].options.headers.get('origin'), runtime.origin)
  assert.equal(calls[0].options.headers.get('cookie'), 'sanyeDesktop=session')
  runtime = { ...runtime, origin: 'http://127.0.0.1:28712' }
  await handle(new Request('sanye://app//foreign.example/a'))
  assert.equal(calls[1].url.host, '127.0.0.1:28712')
  assert.equal((await handle(new Request('sanye://app/api/v1/anime', { headers: { Origin: 'https://foreign.example' } }))).status, 403)
  assert.equal((await handle(new Request('sanye://foreign.example/api/v1/anime'))).status, 403)
  assert.equal(calls.length, 2)
  assert.equal(isDesktopUrl('sanye://app:28710'), false)
})

test('migration selects valid user data from ordered legacy origins and keeps history and its deletions together', () => {
  const history = 'sanye:external-watch-history:v1'
  const deleted = 'sanye:external-watch-deletions:v1'
  const subscriptions = 'sanye:subscriptions:v1'
  const preset = 'sanye:subscriptions:site-presets:v1'
  const selected = 'sanye:player:selected:127'
  const first = [[deleted, '{"show":12}'], [subscriptions, '{"items":3}'], ['sanye_access_token', 'secret'],
    ['sanyeThemeModeV2', 'dark'], [selected, '1']]
  const second = [[history, '[{"key":"show"}]'], [subscriptions, '{"items":[]}'], [preset, '1'], ['sanyeThemeModeV2', 'light']]
  assert.deepEqual(Object.fromEntries(mergeLegacyStorage([first, second])), {
    [deleted]: '{"show":12}', [subscriptions]: '{"items":[]}', [preset]: '1', 'sanyeThemeModeV2': 'dark', [selected]: '1',
  })
})
