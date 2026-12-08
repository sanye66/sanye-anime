import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeTimedCacheValue,
  encodeTimedCacheValue,
  positiveInteger,
  storageDomainUsage,
  timedCacheKeysToPrune,
} from '../sanye_client/src/video/localCachePolicy.ts'
import { manifestPrefixState } from '../sanye_client/src/video/manifestContent.ts'
import { planMediaRequestHeaders } from '../sanye_client/src/video/mediaRequestHeaders.ts'
import { abrUpFactorExperiment } from '../sanye_client/src/video/playbackExperimentPolicy.ts'
import { PlayerDiagnostics, sanitizeDiagnosticValue } from '../sanye_client/src/video/playbackDiagnostics.ts'
import { probeMediaCapabilities } from '../sanye_client/src/video/mediaCapabilityPolicy.ts'

function memoryStorage(seed = {}) {
  const values = new Map(Object.entries(seed))
  return {
    get length() { return values.size },
    key(index) { return [...values.keys()][index] ?? null },
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, String(value)) },
    removeItem(key) { values.delete(key) },
  }
}

test('选集记忆兼容旧数字并迁移为带时间结构', () => {
  const now = 2_000_000_000_000
  assert.deepEqual(decodeTimedCacheValue('17', positiveInteger, 1_000, now), { value: 17, updatedAt: now })
  const encoded = encodeTimedCacheValue(23, now)
  assert.deepEqual(decodeTimedCacheValue(encoded, positiveInteger, 1_000, now + 10), { value: 23, updatedAt: now })
  assert.equal(decodeTimedCacheValue(encoded, positiveInteger, 1_000, now + 1_001), null)
  assert.equal(decodeTimedCacheValue('bad', positiveInteger, 1_000, now), null)
})

test('缓存清理保留当前键且只删除最旧超额项', () => {
  assert.deepEqual(timedCacheKeysToPrune([
    { key: 'a', updatedAt: 1 },
    { key: 'b', updatedAt: 2 },
    { key: 'keep', updatedAt: 3 },
  ], 1, 'keep'), ['a', 'b'])
})

test('存储诊断按域分别统计键和值字节', () => {
  const storage = memoryStorage({
    'sanye:player:selected:1': '12',
    'sanye:player:progress:1:2': '34',
    'sanye:other': 'untouched',
  })
  assert.deepEqual(storageDomainUsage(storage, ['sanye:player:', 'sanye:danmaku:']), [
    { prefix: 'sanye:player:', entries: 2, bytes: 52 },
    { prefix: 'sanye:danmaku:', entries: 0, bytes: 0 },
  ])
})

test('清单预取只接受带 BOM/空白的 HLS 前缀并提前拒绝 HTML', () => {
  const bytes = value => new TextEncoder().encode(value)
  assert.equal(manifestPrefixState(bytes('')), 'pending')
  assert.equal(manifestPrefixState(bytes('#EXT')), 'pending')
  assert.equal(manifestPrefixState(bytes('\uFEFF\n #EXTM3U\n#EXT-X-ENDLIST')), 'valid')
  assert.equal(manifestPrefixState(bytes('<html>错误</html>')), 'invalid')
  assert.equal(manifestPrefixState(bytes('{"error":true}')), 'invalid')
})

test('PC 请求头在浏览器明确拒绝，在受控桌面桥只接受白名单', () => {
  assert.deepEqual(planMediaRequestHeaders({
    referer: 'https://example.org/watch',
    'User-Agent': 'sanye/1.0',
  }, false), {
    allowed: false,
    headers: {},
    reason: '标准浏览器禁止为 HLS/DASH 设置 Referer 或 User-Agent，请使用桌面应用重试',
  })
  assert.deepEqual(planMediaRequestHeaders({
    referer: 'https://example.org/watch',
    'User-Agent': 'sanye/1.0',
  }, true), {
    allowed: true,
    headers: { Referer: 'https://example.org/watch', 'User-Agent': 'sanye/1.0' },
    reason: '',
  })
  assert.equal(planMediaRequestHeaders({ Authorization: 'Bearer secret' }, true).allowed, false)
  assert.equal(planMediaRequestHeaders({ 'User-Agent': 'line\nbreak' }, true).allowed, false)
})

test('ABR 实验参数只允许三个固定档且默认不漂移', () => {
  assert.equal(abrUpFactorExperiment(''), 0.7)
  assert.equal(abrUpFactorExperiment('?sanyeAbrUpFactor=0.75'), 0.75)
  assert.equal(abrUpFactorExperiment('?sanyeAbrUpFactor=0.8'), 0.8)
  assert.equal(abrUpFactorExperiment('?sanyeAbrUpFactor=9'), 0.7)
})

test('诊断快照脱敏 URL、凭证字段并限制错误数量', () => {
  const diagnostics = new PlayerDiagnostics()
  for (let index = 0; index < 45; index += 1) diagnostics.recordError('test', `失败 ${index}`)
  const snapshot = diagnostics.snapshot({
    platform: 'pc',
    route: 'hls',
    network: { url: 'https://cdn.example.org/a.m3u8?token=secret', authorization: 'Bearer abc' },
  })
  assert.equal(snapshot.errors.length, 40)
  assert.deepEqual(sanitizeDiagnosticValue({ token: 'abc', nested: ['https://x.test/a?q=1'] }), {
    token: '[redacted]',
    nested: ['https://x.test/a?[redacted]'],
  })
  assert.match(JSON.stringify(snapshot), /\[redacted]/)
  assert.doesNotMatch(JSON.stringify(snapshot), /token=secret|Bearer abc/)
})

test('媒体能力探测区分明确支持、明确不支持与未知', async () => {
  const video = { canPlayType: () => 'maybe' }
  const results = await probeMediaCapabilities(video, [
    { mimeType: 'video/mp4', codecs: 'avc1.640028', width: 1920, height: 1080, frameRate: 60, bitrate: 8_000_000 },
    { mimeType: 'video/mp4', codecs: 'hvc1.1.6.L120.90', width: 3840, height: 2160, frameRate: 60, bitrate: 35_000_000 },
  ], {
    decodingInfo: async configuration => ({ supported: configuration.video.height === 1080 }),
  })
  assert.equal(results[0].state, 'supported')
  assert.equal(results[1].state, 'unsupported')
  const fallback = await probeMediaCapabilities(video, [{ mimeType: 'video/mp4' }])
  assert.equal(fallback[0].state, 'unknown')
})
