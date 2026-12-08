const { test } = require('node:test')
const assert = require('node:assert/strict')

test('手机缓冲占用更低，升清晰度保留带宽余量，加载重试有上限', async () => {
  const { hlsPlaybackConfig, playbackMemoryProfile } = await import('../sanye_client/src/video/hlsPlaybackPolicy.ts')
  const mobile = hlsPlaybackConfig(true)
  const desktop = hlsPlaybackConfig(false)
  assert.ok(mobile.maxBufferSize < desktop.maxBufferSize)
  assert.ok(mobile.backBufferLength < desktop.backBufferLength)
  assert.ok(mobile.maxMaxBufferLength >= mobile.maxBufferLength)
  assert.ok(mobile.abrBandWidthUpFactor < mobile.abrBandWidthFactor)
  assert.equal(mobile.capLevelToPlayerSize, false, '安卓小窗不应限制自动档可选的清晰度')
  assert.equal(mobile.capLevelOnFPSDrop, true, '高档位造成持续掉帧时允许回退')
  assert.equal(desktop.capLevelToPlayerSize, true, '桌面端保持原有尺寸策略')
  assert.equal(mobile.lowLatencyMode, false)
  assert.equal(mobile.startLevel, 0, 'PC 与安卓都应先以最低档出首帧')
  assert.equal(desktop.startLevel, 0)
  const constrained = playbackMemoryProfile(false, 2)
  const low = playbackMemoryProfile(false, 4)
  const standard = playbackMemoryProfile(false, 8)
  assert.ok(constrained.fragmentCacheBytes < low.fragmentCacheBytes)
  assert.ok(low.fragmentCacheBytes < standard.fragmentCacheBytes)
  assert.ok(constrained.maxBufferSize < low.maxBufferSize)
  assert.ok(low.maxBufferSize < standard.maxBufferSize)
  assert.equal(constrained.tier, 'constrained')
  assert.equal(low.tier, 'low')
  assert.equal(standard.tier, 'standard')
  assert.equal(hlsPlaybackConfig(false, 2).capLevelOnFPSDrop, true)
  assert.equal(hlsPlaybackConfig(false, 8).capLevelOnFPSDrop, false)
  for (const key of ['manifestLoadPolicy', 'playlistLoadPolicy', 'fragLoadPolicy']) {
    assert.ok(mobile[key].default.timeoutRetry.maxNumRetry <= 1)
    assert.ok(mobile[key].default.errorRetry.maxNumRetry <= 3)
  }
  mobile.fragLoadPolicy.default.errorRetry.maxNumRetry = 100
  assert.equal(hlsPlaybackConfig(true).fragLoadPolicy.default.errorRetry.maxNumRetry, 3)
})

test('解码故障只恢复一次，新播放会话拥有独立额度', async () => {
  const { HlsMediaRecovery } = await import('../sanye_client/src/video/hlsPlaybackPolicy.ts')
  const recovery = new HlsMediaRecovery()
  assert.equal(recovery.attempt(), true)
  assert.equal(recovery.attempt(), false)
  assert.equal(new HlsMediaRecovery().attempt(), true)
})

test('HLS 恢复额度只在连续稳定播放后补充，跳播和长停顿不重置', async () => {
  const { HlsRecoveryBudget, HLS_RECOVERY_STABLE_MS } = await import('../sanye_client/src/video/hlsPlaybackPolicy.ts')
  const budget = new HlsRecoveryBudget()
  assert.equal(budget.attempt('network'), true)
  assert.equal(budget.attempt('network'), false)
  assert.equal(budget.attempt('media'), true)
  assert.equal(budget.attempt('media'), false)

  let mediaTime = 10
  let now = 1_000
  budget.noteProgress(mediaTime, now)
  for (let elapsed = 250; elapsed < HLS_RECOVERY_STABLE_MS; elapsed += 250) {
    mediaTime += 0.25
    now += 250
    budget.noteProgress(mediaTime, now)
  }
  assert.equal(budget.attempt('network'), false, '稳定播放不足 30 秒前不能补充额度')

  mediaTime += 10
  now += 250
  budget.noteProgress(mediaTime, now)
  mediaTime += 0.25
  now += 250
  budget.noteProgress(mediaTime, now)
  for (let elapsed = 0; elapsed < HLS_RECOVERY_STABLE_MS; elapsed += 250) {
    mediaTime += 0.25
    now += 250
    budget.noteProgress(mediaTime, now)
  }
  assert.equal(budget.attempt('network'), true, '跳播后必须重新积累稳定窗口')
  assert.equal(budget.attempt('media'), true, '同一稳定窗口同时补充网络与解码额度')

  budget.noteProgress(100, now)
  now += 2_000
  budget.noteProgress(100.25, now)
  mediaTime = 100.25
  for (let elapsed = 0; elapsed < HLS_RECOVERY_STABLE_MS; elapsed += 250) {
    mediaTime += 0.25
    now += 250
    budget.noteProgress(mediaTime, now)
  }
  assert.equal(budget.attempt('network'), true, '长停顿后重新积累稳定窗口仍可补充额度')
})
