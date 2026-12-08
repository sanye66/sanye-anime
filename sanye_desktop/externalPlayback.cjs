const EXTERNAL_HANDOFF_MESSAGE = '已提交给 Windows 处理程序；这不代表视频已开始播放，播放位置、站点请求头和本地字幕不会传递。'

function normalizeExternalMediaUrl(value) {
  let url
  try {
    url = new URL(String(value ?? '').trim())
  } catch {
    throw new Error('外部媒体地址无效')
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('外部媒体地址无效')
  }
  if (url.hash) throw new Error('外部播放不能传递片段中的播放位置，请从片头开始')
  return url.toString()
}

function externalOpenError(error) {
  const detail = error instanceof Error ? error.message : String(error ?? '')
  if (/no application is associated|no association|failed to open|找不到.*关联|没有.*关联应用/i.test(detail)) {
    return new Error('Windows 没有可打开该视频的关联应用，请安装播放器或设置默认应用')
  }
  if (/cancel(?:led|ed)|用户取消|操作已取消/i.test(detail)) {
    return new Error('系统已取消外部打开')
  }
  return new Error(`无法启动系统外部应用${detail ? `：${detail}` : ''}`)
}

async function openExternalMedia(value, shellApi) {
  const url = normalizeExternalMediaUrl(value)
  if (!shellApi || typeof shellApi.openExternal !== 'function') throw new Error('当前桌面环境不支持外部打开')
  try {
    await shellApi.openExternal(url)
  } catch (error) {
    throw externalOpenError(error)
  }
  return { status: 'handed-off', message: EXTERNAL_HANDOFF_MESSAGE }
}

module.exports = {
  EXTERNAL_HANDOFF_MESSAGE,
  normalizeExternalMediaUrl,
  externalOpenError,
  openExternalMedia,
}
