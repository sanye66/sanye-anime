import assert from 'node:assert/strict'
import test from 'node:test'
import { androidPlaybackRoute } from '../sanye_client/src/platform/android/playbackRoute.ts'

const base = { mediaType: 'hls', nativeAvailable: true, downloaded: false, backgroundPlayback: false, requestHeaders: false }

test('普通 HLS 保持 WebView，原生必要条件优先且原因可解释', () => {
  assert.deepEqual(androidPlaybackRoute(base), {
    engine: 'web', code: 'web-hls', reason: '普通 HLS 使用 WebView 与清晰度/弹幕能力',
  })
  assert.equal(androidPlaybackRoute({ ...base, backgroundPlayback: true }).code, 'native-background')
  assert.equal(androidPlaybackRoute({ ...base, requestHeaders: true }).code, 'native-request-headers')
  assert.equal(androidPlaybackRoute({ ...base, mediaType: 'dash' }).code, 'native-dash')
  assert.equal(androidPlaybackRoute({ ...base, mediaType: 'webm' }).code, 'native-webm')
  assert.equal(androidPlaybackRoute({ ...base, mediaType: 'mkv' }).code, 'native-mkv')
  assert.equal(androidPlaybackRoute({ ...base, downloaded: true }).code, 'native-downloaded')
})

test('原生不可用时给出明确阻断原因，不误走 WebView', () => {
  assert.deepEqual(androidPlaybackRoute({ ...base, nativeAvailable: false, mediaType: 'dash' }), {
    engine: 'blocked', code: 'blocked-native-unavailable', reason: '当前安装包没有可用的原生播放器',
  })
  assert.equal(androidPlaybackRoute({ ...base, nativeAvailable: false, requestHeaders: true }).code,
    'blocked-headers-unavailable')
  assert.equal(androidPlaybackRoute({ ...base, nativeAvailable: false, downloaded: true, mediaType: 'mp4' }).engine, 'web')
})

test('用户可显式要求 Media3 单次重试', () => {
  assert.equal(androidPlaybackRoute({ ...base, forceNative: true }).engine, 'media3')
})
