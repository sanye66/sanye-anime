import { notifyStorageChange, safeStorageSnapshot } from '../../video/localCachePolicy.ts'

export const ANDROID_SCHEDULE_MARKERS_KEY = 'sanye:android-schedule-watch-marks:v1'
export const MAX_ANDROID_SCHEDULE_MARKERS = 120

const ANDROID_STORAGE_PREFIXES = [
  'sanye:player:',
  'sanye:danmaku:',
  'sanye:android-recent-search:',
  'sanye:android-schedule-watch-marks:',
  'sanye:android-source-health:',
  'sanye:subscription',
  'sanye:playback',
  'sanye:external:',
] as const

export function parseScheduleMarkers(raw: string | null) {
  try {
    const parsed: unknown = JSON.parse(raw || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 240)
      .slice(-MAX_ANDROID_SCHEDULE_MARKERS)
  } catch {
    return []
  }
}

export function readScheduleMarkers() {
  try {
    return new Set(parseScheduleMarkers(localStorage.getItem(ANDROID_SCHEDULE_MARKERS_KEY)))
  } catch {
    return new Set<string>()
  }
}

export function writeScheduleMarkers(markers: Iterable<string>) {
  const bounded = [...new Set([...markers].filter(item => typeof item === 'string' && item.length > 0 && item.length <= 240))]
    .slice(-MAX_ANDROID_SCHEDULE_MARKERS)
  try {
    localStorage.setItem(ANDROID_SCHEDULE_MARKERS_KEY, JSON.stringify(bounded))
    notifyStorageChange('android-schedule-markers')
  } catch {
    return false
  }
  return true
}

export function androidStorageSnapshot() {
  return safeStorageSnapshot(ANDROID_STORAGE_PREFIXES)
}
