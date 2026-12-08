/** PC 播放器为帧队列与纹理池共享的保守预算，避免 4K 源沿用 1080p 的历史帧数量。 */
export const RENDER_TEXTURE_BUDGET_BYTES = 256 * 1024 * 1024
export const MAX_QUEUED_FRAMES = 24
export const MAX_POOLED_FRAMES = 24

export interface RenderResourceLimits {
  budgetBytes: number
  estimatedFrameBytes: number
  queueFrames: number
  poolFrames: number
}

function positiveInteger(value: number) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/**
 * 单帧预算只按主 RGBA 纹理估算，运动场纹理尺寸明显更小。一个槽位预留给常驻源纹理，
 * 一个槽位预留给 pending；分辨率未知时沿用既有上限，避免初始化阶段无故缩小队列。
 */
export function renderResourceLimits(width: number, height: number): RenderResourceLimits {
  const pixels = positiveInteger(width) * positiveInteger(height)
  if (!pixels) return {
    budgetBytes: RENDER_TEXTURE_BUDGET_BYTES, estimatedFrameBytes: 0,
    queueFrames: MAX_QUEUED_FRAMES, poolFrames: MAX_POOLED_FRAMES,
  }
  const estimatedFrameBytes = pixels * 4
  // 常驻源纹理与 pending 各预留一个槽位，剩余槽位按队列 65%、纹理池 35% 分配。
  const slots = Math.max(3, Math.floor(RENDER_TEXTURE_BUDGET_BYTES / estimatedFrameBytes) - 2)
  const queueFrames = Math.max(2, Math.min(MAX_QUEUED_FRAMES, Math.ceil(slots * 0.65)))
  const poolFrames = Math.max(1, Math.min(MAX_POOLED_FRAMES, slots - queueFrames))
  return { budgetBytes: RENDER_TEXTURE_BUDGET_BYTES, estimatedFrameBytes, queueFrames, poolFrames }
}
