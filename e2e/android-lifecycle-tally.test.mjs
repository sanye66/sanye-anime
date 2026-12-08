import assert from 'node:assert/strict'
import test from 'node:test'
import { AndroidLifecycleTally } from '../sanye_client/src/platform/android/lifecycleTally.ts'

test('播放器所有权幂等释放并记录峰值', () => {
  const tally = new AndroidLifecycleTally()
  const first = tally.open('webHls')
  const second = tally.open('webHls')
  first(); first()
  assert.deepEqual(tally.snapshot().webHls, { opened: 2, closed: 1, active: 1, maxActive: 2 })
  second()
  assert.equal(tally.snapshot().webHls.active, 0)
})

test('不同播放器所有权独立计数并可重置', () => {
  const tally = new AndroidLifecycleTally()
  const closeHls = tally.open('webHls')
  const closeNative = tally.open('media3')
  closeHls()
  assert.equal(tally.snapshot().media3.active, 1)
  closeNative()
  tally.reset()
  assert.deepEqual(tally.snapshot(), {})
})
