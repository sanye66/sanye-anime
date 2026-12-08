import type { ContinueWatchingItem } from '@/api/favorite'
import { animeCatalogMap } from '@/data/animeCatalog'

/** 继续观看统一使用随包目录标题，未知作品保留可辨识的回退名称。 */
export function continueWatchingTitle(item: ContinueWatchingItem): string {
  return animeCatalogMap[String(item.animeId)]?.title ?? `作品 ${item.animeId}`
}

/** 返回 0 到 100 的稳定进度百分比，旧数据缺少时长时显示为未同步。 */
export function continueWatchingPercent(item: ContinueWatchingItem): number {
  if (item.completed) return 100
  if (!Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0) return 0
  return Math.min(100, Math.max(1, Math.round(item.positionSeconds / item.durationSeconds * 100)))
}

/** 播放进度文案同时说明选集、百分比和剩余时长。 */
export function continueWatchingLabel(item: ContinueWatchingItem): string {
  if (item.completed) return '上次已看完 · 点击可重新观看'
  const episode = item.episodeTitle?.trim() || '上次观看'
  if (!Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0) return `${episode} · 进度待同步`
  return `${episode} · 已观看 ${continueWatchingPercent(item)}%`
}

/** 将剩余秒数压缩为易读时长，避免卡片只展示百分比而无长度概念。 */
export function continueWatchingRemaining(item: ContinueWatchingItem): string {
  if (item.completed) return '已完成'
  if (!Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0) return '时长同步中'
  const remaining = Math.max(0, Math.floor(item.durationSeconds - item.positionSeconds))
  const minutes = Math.ceil(remaining / 60)
  if (minutes < 1) return '剩余不足 1 分钟'
  if (minutes < 60) return `剩余 ${minutes} 分钟`
  return `剩余 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`
}

/** 已看完的条目从头开始，其余条目携带选集、续播标记和秒数。 */
export function continueWatchingPath(item: ContinueWatchingItem): string {
  const seconds = item.completed ? 0 : Math.max(0, Math.floor(item.positionSeconds))
  return `/anime/${item.animeId}?episode=${item.episodeId}&resume=1&t=${seconds}`
}
