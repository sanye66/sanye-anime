import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_ANDROID_SCHEDULE_MARKERS, parseScheduleMarkers } from '../sanye_client/src/platform/android/localDataPolicy.ts'

test('安卓排期标记兼容损坏数据并保留最近上限', () => {
  assert.deepEqual(parseScheduleMarkers(null), [])
  assert.deepEqual(parseScheduleMarkers('{bad json'), [])
  assert.deepEqual(parseScheduleMarkers(JSON.stringify(['ok', 1, '', 'x'.repeat(241), 'last'])), ['ok', 'last'])
  const values = Array.from({ length: MAX_ANDROID_SCHEDULE_MARKERS + 20 }, (_, index) => `item-${index}`)
  const parsed = parseScheduleMarkers(JSON.stringify(values))
  assert.equal(parsed.length, MAX_ANDROID_SCHEDULE_MARKERS)
  assert.equal(parsed[0], 'item-20')
  assert.equal(parsed.at(-1), `item-${MAX_ANDROID_SCHEDULE_MARKERS + 19}`)
})
