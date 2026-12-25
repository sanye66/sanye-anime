import assert from 'node:assert/strict'
import test from 'node:test'
import {
  HLS_RECOVERY_STABLE_MS,
  HlsRecoveryBudget,
} from '../sanye_client/src/video/hlsPlaybackPolicy.ts'
import { androidPlaybackRoute } from '../sanye_client/src/platform/android/playbackRoute.ts'

test('网络、解码与组合故障只消耗一次额度', () => {
  const budget = new HlsRecoveryBudget()
  assert.equal(budget.attempt('network'), true)
  assert.equal(budget.attempt('network'), false)
  assert.equal(budget.attempt('media'), true)
  assert.equal(budget.attempt('media'), false)
})

test('只有连续稳定前进才补充网络与解码额度', () => {
  const budget = new HlsRecoveryBudget()
  assert.equal(budget.attempt('network'), true)
  assert.equal(budget.attempt('media'), true)
  assert.equal(budget.noteProgress(10, 1_000), false)
  let replenished = false
  for (let second = 1; second <= 31; second += 1) {
    // 30 秒稳定样本后同时补充两类额度。
    replenished ||= budget.noteProgress(10 + second, 1_000 + second * 1_000)
  }
  assert.equal(replenished, true)
  assert.ok(HLS_RECOVERY_STABLE_MS <= 30_000)
  assert.equal(budget.attempt('network'), true)
  assert.equal(budget.attempt('media'), true)
})

test('跳播、倒退和长采样间隔中断稳定计数', () => {
  const budget = new HlsRecoveryBudget()
  assert.equal(budget.attempt('network'), true)
  budget.noteProgress(20, 1_000)
  budget.noteProgress(45, 2_000)
  budget.noteProgress(46, 3_000)
  budget.noteProgress(47, 5_000)
  assert.equal(budget.attempt('network'), false)
})

test('WebView 持续失败时可提供一次原生回退且保留原因', () => {
  assert.equal(androidPlaybackRoute({
    mediaType: 'hls',
    nativeAvailable: true,
    downloaded: false,
    backgroundPlayback: false,
    requestHeaders: false,
  }).code, 'web-hls')
  assert.equal(androidPlaybackRoute({
    mediaType: 'hls',
    nativeAvailable: true,
    downloaded: false,
    backgroundPlayback: false,
    requestHeaders: false,
    forceNative: true,
  }).engine, 'media3')
})

test('能用原生分片桥携带请求头的 HLS 优先在详情内嵌播放', () => {
  const input = { mediaType: 'hls', nativeAvailable: true, downloaded: false, backgroundPlayback: false, requestHeaders: true }
  assert.equal(androidPlaybackRoute({ ...input, inlineHlsHeaders: true }).code, 'web-hls')
  assert.equal(androidPlaybackRoute(input).code, 'native-request-headers')
  assert.equal(androidPlaybackRoute({ ...input, mediaType: 'mp4', inlineHlsHeaders: true }).code, 'native-request-headers')
  assert.equal(androidPlaybackRoute({ ...input, inlineHlsHeaders: true, forceNative: true }).engine, 'media3')
})
