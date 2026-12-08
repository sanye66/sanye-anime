const test = require('node:test')
const assert = require('node:assert/strict')
const {
  EXTERNAL_HANDOFF_MESSAGE,
  normalizeExternalMediaUrl,
  openExternalMedia,
} = require('./externalPlayback.cjs')

test('外部播放只接受无凭据的 HTTP(S) 地址并保留查询参数', () => {
  assert.equal(
    normalizeExternalMediaUrl('https://media.example/video.mp4?token=short-lived'),
    'https://media.example/video.mp4?token=short-lived',
  )
  assert.equal(normalizeExternalMediaUrl('http://127.0.0.1/video.webm'), 'http://127.0.0.1/video.webm')
  for (const value of [
    'javascript:alert(1)',
    'file:///C:/video.mp4',
    'https://user:secret@media.example/video.mp4',
    'https://media.example/video.mp4#t=30',
    '',
  ]) {
    assert.throws(() => normalizeExternalMediaUrl(value), /无效|不能传递片段/)
  }
})

test('外部打开成功只说明 Windows 已接收请求，并明确交接边界', async () => {
  const opened = []
  const result = await openExternalMedia('https://media.example/video.mp4', {
    async openExternal(url) { opened.push(url) },
  })
  assert.deepEqual(opened, ['https://media.example/video.mp4'])
  assert.equal(result.status, 'handed-off')
  assert.equal(result.message, EXTERNAL_HANDOFF_MESSAGE)
  assert.match(result.message, /播放位置、站点请求头和本地字幕不会传递/)
})

test('区分取消、无关联应用和未知启动失败', async () => {
  await assert.rejects(
    openExternalMedia('https://media.example/video.mp4', {
      async openExternal() { throw new Error('No application is associated with the specified file') },
    }),
    /没有可打开该视频的关联应用/,
  )
  await assert.rejects(
    openExternalMedia('https://media.example/video.mp4', {
      async openExternal() { throw new Error('The operation was cancelled by the user') },
    }),
    /系统已取消外部打开/,
  )
  await assert.rejects(
    openExternalMedia('https://media.example/video.mp4', {
      async openExternal() { throw new Error('synthetic shell failure') },
    }),
    /无法启动系统外部应用：synthetic shell failure/,
  )
})
