import test from 'node:test'
import assert from 'node:assert/strict'
import { downloadMimeTypeForUrl, validateDownloadUrl } from '../sanye_client/src/platform/android/downloads.ts'

test('classifies MP4 HLS and DASH offline downloads', () => {
  assert.equal(downloadMimeTypeForUrl('https://cdn.example/video.mp4'), 'video/mp4')
  assert.equal(downloadMimeTypeForUrl('https://cdn.example/master.m3u8?token=public'), 'application/x-mpegURL')
  assert.equal(downloadMimeTypeForUrl('https://cdn.example/manifest.mpd'), 'application/dash+xml')
  assert.equal(validateDownloadUrl('https://cdn.example/master', 'application/x-mpegURL'), 'https://cdn.example/master')
  assert.equal(validateDownloadUrl('https://cdn.example/manifest', 'application/dash+xml'), 'https://cdn.example/manifest')
})

test('rejects non-public or unsupported offline download locations', () => {
  assert.throws(() => validateDownloadUrl('http://cdn.example/master.m3u8', 'application/x-mpegURL'), /公网 HTTPS/)
  assert.throws(() => validateDownloadUrl('https://user:pass@cdn.example/master.m3u8', 'application/x-mpegURL'), /公网 HTTPS/)
  assert.throws(() => validateDownloadUrl('https://cdn.example/video.webm', 'video/webm'), /MP4、HLS 和 DASH/)
  assert.throws(() => validateDownloadUrl('https://cdn.example/video', 'video/mp4'), /\.mp4/)
})
