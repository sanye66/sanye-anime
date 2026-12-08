import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoutePrefetchController } from '../sanye_client/src/router/routePrefetch.ts'

const flush = () => new Promise(resolve => setImmediate(resolve))

test('路由预取在途时去重，成功后继续复用', async () => {
  let resolveLoad
  let calls = 0
  const controller = createRoutePrefetchController({
    repository: () => {
      calls++
      return new Promise(resolve => { resolveLoad = resolve })
    },
  }, to => to === '/anime-repository' ? 'repository' : '')

  controller.prefetch('/anime-repository')
  controller.prefetch('/anime-repository')
  await flush()
  assert.equal(calls, 1)
  assert.equal(controller.isPending('repository'), true)

  resolveLoad()
  await flush()
  controller.prefetch('/anime-repository')
  assert.equal(calls, 1)
})

test('路由预取失败后被清除并可重试', async () => {
  let attempts = 0
  const controller = createRoutePrefetchController({
    repository: async () => {
      attempts++
      if (attempts === 1) throw new Error('chunk unavailable')
      return 'loaded'
    },
  }, () => 'repository')

  controller.prefetch('/anime-repository')
  await flush()
  assert.equal(attempts, 1)
  assert.equal(controller.isPending('repository'), false)

  controller.prefetch('/anime-repository')
  await flush()
  assert.equal(attempts, 2)
  assert.equal(controller.isPending('repository'), true)
})
