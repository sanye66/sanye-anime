const startedAt = typeof performance === 'undefined' ? Date.now() : performance.now()
const marks = new Map<string, number>()

/** 只记录应用入口内的分段耗时；首帧真实媒体时间仍以 experience 事件为准。 */
export const androidStartupMetrics = {
  mark(name: string) {
    if (!marks.has(name)) marks.set(name, (typeof performance === 'undefined' ? Date.now() : performance.now()) - startedAt)
    try { performance.mark(`sanye-android-${name}`) } catch { /* 不支持 Performance API 时保留内部记录。 */ }
  },
  snapshot() {
    const now = typeof performance === 'undefined' ? Date.now() : performance.now()
    return {
      elapsedMs: Math.max(0, now - startedAt),
      marks: Object.fromEntries([...marks.entries()].map(([name, value]) => [name, Math.max(0, value)])),
    }
  },
}
