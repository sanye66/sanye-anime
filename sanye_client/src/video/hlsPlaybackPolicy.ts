import type { HlsConfig } from 'hls.js'
import { DEFAULT_ABR_UP_FACTOR, type AbrUpFactor } from './playbackExperimentPolicy.ts'

export type PlaybackMemoryTier = 'mobile' | 'constrained' | 'low' | 'standard'
export type HlsRecoveryKind = 'network' | 'media'

export interface PlaybackMemoryProfile {
  tier: PlaybackMemoryTier
  deviceMemoryGb: number
  fragmentCacheBytes: number
  maxBufferSize: number
  maxBufferLength: number
  maxMaxBufferLength: number
  backBufferLength: number
}

export interface HlsPlaybackOptions {
  abrUpFactor?: AbrUpFactor
}

const MIB = 1024 * 1024

/**
 * 根据平台与浏览器报告的粗略设备内存选择媒体缓冲预算。
 * `deviceMemory` 未知或大于 4 GiB 时保持现行桌面策略；低内存设备优先减少常驻媒体数据。
 */
export function playbackMemoryProfile(mobile: boolean, deviceMemoryGb = 0): PlaybackMemoryProfile {
  if (mobile) return {
    tier: 'mobile', deviceMemoryGb: 0, fragmentCacheBytes: 64 * MIB,
    maxBufferSize: 32 * MIB, maxBufferLength: 45, maxMaxBufferLength: 90, backBufferLength: 30,
  }
  const memory = Number.isFinite(deviceMemoryGb) && deviceMemoryGb > 0 ? deviceMemoryGb : 0
  if (memory > 0 && memory <= 2) return {
    tier: 'constrained', deviceMemoryGb: memory, fragmentCacheBytes: 32 * MIB,
    maxBufferSize: 32 * MIB, maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 20,
  }
  if (memory > 2 && memory <= 4) return {
    tier: 'low', deviceMemoryGb: memory, fragmentCacheBytes: 48 * MIB,
    maxBufferSize: 40 * MIB, maxBufferLength: 45, maxMaxBufferLength: 90, backBufferLength: 30,
  }
  return {
    tier: 'standard', deviceMemoryGb: memory, fragmentCacheBytes: 64 * MIB,
    maxBufferSize: 60 * MIB, maxBufferLength: 60, maxMaxBufferLength: 120, backBufferLength: 60,
  }
}

/** hls.js 的自适应带宽策略；手机控制内存，升清晰度时保留带宽余量。 */
export function hlsPlaybackConfig(
  mobile: boolean,
  deviceMemoryGb = 0,
  options: HlsPlaybackOptions = {},
): Partial<HlsConfig> {
  const memory = playbackMemoryProfile(mobile, deviceMemoryGb)
  return {
    enableWorker: true,
    lowLatencyMode: false,
    // 先用最低视频档出首帧，再由 ABR 按带宽升档；-1 的自动起播在多码率清单上
    // 可能先挑重档，反而把首帧拖到超时。
    startLevel: 0,
    // 安卓竖屏播放器较小，但用户常会放大到横屏；自动档优先依据带宽选择片源画质。
    capLevelToPlayerSize: !mobile,
    // 高码率档让设备持续掉帧时再收紧上限，避免只追求分辨率而损失流畅度。
    capLevelOnFPSDrop: mobile || memory.tier !== 'standard',
    maxBufferLength: memory.maxBufferLength,
    maxMaxBufferLength: memory.maxMaxBufferLength,
    backBufferLength: memory.backBufferLength,
    maxBufferSize: memory.maxBufferSize,
    abrBandWidthFactor: 0.9,
    abrBandWidthUpFactor: options.abrUpFactor ?? DEFAULT_ABR_UP_FACTOR,
    abrEwmaFastVoD: 3,
    abrEwmaSlowVoD: 15,
    abrEwmaFastLive: 3,
    abrEwmaSlowLive: 9,
    maxStarvationDelay: 4,
    maxLoadingDelay: 4,
    manifestLoadPolicy: { default: {
      maxTimeToFirstByteMs: 8_000, maxLoadTimeMs: 12_000,
      timeoutRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
      errorRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
    } },
    playlistLoadPolicy: { default: {
      maxTimeToFirstByteMs: 8_000, maxLoadTimeMs: 12_000,
      timeoutRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
      errorRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
    } },
    fragLoadPolicy: { default: {
      maxTimeToFirstByteMs: 10_000, maxLoadTimeMs: 20_000,
      timeoutRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 2_000 },
      errorRetry: { maxNumRetry: 3, retryDelayMs: 500, maxRetryDelayMs: 4_000 },
    } },
    startFragPrefetch: true,
  }
}

/** 每段播放只有一次解码恢复；持续错误交给既有换线流程。 */
export class HlsMediaRecovery {
  private attempted = false
  attempt(): boolean {
    if (this.attempted) return false
    this.attempted = true
    return true
  }
}

/** 连续稳定播放达到该时长后，重新获得一次网络与解码恢复额度。 */
export const HLS_RECOVERY_STABLE_MS = 30_000
const MAX_STABLE_SAMPLE_GAP_MS = 1_500
const MAX_MEDIA_PROGRESS_JUMP_SECONDS = 2

/**
 * 每次故障恢复只消耗一次额度；长期稳定播放后恢复额度，避免一次早期瞬断让后续独立故障直接换线。
 * 跳播、倒退、暂停或后台节流形成的长间隔只重建基线，不计作稳定播放。
 */
export class HlsRecoveryBudget {
  private networkAttempted = false
  private mediaAttempted = false
  private stableMs = 0
  private lastProgress: { mediaTime: number; atMs: number } | null = null

  attempt(kind: HlsRecoveryKind) {
    if (kind === 'network') {
      if (this.networkAttempted) return false
      this.networkAttempted = true
    } else {
      if (this.mediaAttempted) return false
      this.mediaAttempted = true
    }
    this.stableMs = 0
    this.lastProgress = null
    return true
  }

  noteProgress(mediaTime: number, nowMs: number) {
    if (!Number.isFinite(mediaTime) || !Number.isFinite(nowMs)) return false
    const previous = this.lastProgress
    this.lastProgress = { mediaTime, atMs: nowMs }
    if (!previous) return false
    const mediaDelta = mediaTime - previous.mediaTime
    const wallDelta = nowMs - previous.atMs
    if (mediaDelta <= 0 || mediaDelta > MAX_MEDIA_PROGRESS_JUMP_SECONDS
      || wallDelta <= 0 || wallDelta > MAX_STABLE_SAMPLE_GAP_MS) {
      this.stableMs = 0
      return false
    }
    this.stableMs += wallDelta
    if (this.stableMs < HLS_RECOVERY_STABLE_MS) return false
    const replenished = this.networkAttempted || this.mediaAttempted
    this.networkAttempted = false
    this.mediaAttempted = false
    this.stableMs = 0
    return replenished
  }
}
