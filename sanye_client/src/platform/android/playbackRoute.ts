import type { MediaType } from './mediaSource'

export type AndroidPlaybackEngine = 'web' | 'media3' | 'blocked'
export type AndroidPlaybackRouteCode =
  | 'web-hls'
  | 'web-progressive'
  | 'native-downloaded'
  | 'native-background'
  | 'native-request-headers'
  | 'native-dash'
  | 'native-webm'
  | 'native-mkv'
  | 'blocked-native-unavailable'
  | 'blocked-headers-unavailable'

export interface AndroidPlaybackRouteInput {
  mediaType: MediaType
  nativeAvailable: boolean
  downloaded: boolean
  backgroundPlayback: boolean
  requestHeaders: boolean
  inlineHlsHeaders?: boolean
  forceNative?: boolean
}

export interface AndroidPlaybackRoute {
  engine: AndroidPlaybackEngine
  code: AndroidPlaybackRouteCode
  reason: string
}

/**
 * HLS 可通过原生分片桥携带请求头，并留在 WebView 内嵌播放器。
 * 下载、后台播放、原生格式和内嵌层无法处理的请求头使用 Media3。
 * 返回 blocked 时由页面显示明确原因，不能静默假定 WebView 能携带原生请求头或 DASH。
 */
export function androidPlaybackRoute(input: AndroidPlaybackRouteInput): AndroidPlaybackRoute {
  const requiresNativeHeaders = input.requestHeaders && !(input.mediaType === 'hls' && input.inlineHlsHeaders)
  if (input.downloaded && !input.nativeAvailable && input.mediaType === 'mp4' && !input.requestHeaders) {
    return {
      engine: 'web',
      code: 'web-progressive',
      reason: '本地 MP4 在无 Media3 桥接时回退 WebView 文件地址',
    }
  }
  const nativeReason: AndroidPlaybackRoute | null = input.forceNative
    ? { engine: 'media3', code: 'native-background', reason: '用户要求使用原生播放器重试' }
    : input.downloaded
      ? { engine: 'media3', code: 'native-downloaded', reason: '离线下载由 Media3 播放' }
      : input.backgroundPlayback
        ? { engine: 'media3', code: 'native-background', reason: '设置要求后台播放' }
        : requiresNativeHeaders
          ? { engine: 'media3', code: 'native-request-headers', reason: '线路需要站内请求头' }
          : input.mediaType === 'dash'
            ? { engine: 'media3', code: 'native-dash', reason: 'DASH 仅由 Media3 播放' }
            : input.mediaType === 'webm'
              ? { engine: 'media3', code: 'native-webm', reason: 'WebM 使用原生解码' }
              : input.mediaType === 'mkv'
                ? { engine: 'media3', code: 'native-mkv', reason: 'MKV 使用原生解码' }
                : null
  if (nativeReason) {
    if (input.nativeAvailable) return nativeReason
    return {
      engine: 'blocked',
      code: requiresNativeHeaders ? 'blocked-headers-unavailable' : 'blocked-native-unavailable',
      reason: requiresNativeHeaders ? '当前安装包无法携带这条线路的请求头' : '当前安装包没有可用的原生播放器',
    }
  }
  return input.mediaType === 'hls'
    ? { engine: 'web', code: 'web-hls', reason: '普通 HLS 使用 WebView 与清晰度/弹幕能力' }
    : { engine: 'web', code: 'web-progressive', reason: '普通 MP4 使用 WebView 播放' }
}
