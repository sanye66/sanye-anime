/**
 * 性能采样统计工具。独立为纯函数，便于在不启动外部服务时验证分位数和基线判定。
 */

export function quantile(values, percentile) {
  if (!(percentile > 0 && percentile <= 1)) throw new Error('分位值必须大于 0 且不超过 1')
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  return sorted.length ? sorted[Math.ceil(sorted.length * percentile) - 1] : null
}

export function summarizeSamples(samples, accept, duration) {
  const good = samples.filter(accept)
  const latency = good.map(sample => sample.ms)
  return {
    requests: samples.length,
    errors: samples.length - good.length,
    errorRate: samples.length ? (samples.length - good.length) / samples.length : 0,
    qps: duration > 0 ? samples.length / duration * 1000 : 0,
    goodput: duration > 0 ? good.length / duration * 1000 : 0,
    p50: quantile(latency, 0.5),
    p95: quantile(latency, 0.95),
    p99: quantile(latency, 0.99),
    max: latency.length ? Math.max(...latency) : null,
    duration,
  }
}

function representativeP95(result) {
  const roundP95 = (result?.roundSummaries ?? []).map(summary => summary.p95).filter(Number.isFinite)
  return roundP95.length ? quantile(roundP95, 0.5) : Number.isFinite(result?.p95) ? result.p95 : null
}

export function compareBaselineP95(currentResults, baseline, threshold = 0.1, minimumDeltaMs = 0) {
  if (!(threshold >= 0 && threshold <= 1)) throw new Error('基线阈值必须在 0 到 1 之间')
  if (!(minimumDeltaMs >= 0)) throw new Error('最小回退增量必须为非负数')
  const baselineByEndpoint = new Map(
    (baseline?.results ?? []).map(result => [`${result.method ?? 'GET'} ${result.url}`, result]),
  )
  return currentResults.flatMap(current => {
    const previous = baselineByEndpoint.get(`${current.method ?? 'GET'} ${current.url}`)
    const previousP95 = representativeP95(previous)
    const currentP95 = representativeP95(current)
    if (!Number.isFinite(previousP95) || !Number.isFinite(currentP95) || previousP95 <= 0) return []
    const deltaMs = currentP95 - previousP95
    const change = deltaMs / previousP95
    if (change <= threshold || deltaMs < minimumDeltaMs) return []
    return [{
      method: current.method ?? 'GET',
      url: current.url,
      baselineP95: previousP95,
      currentP95,
      deltaMs,
      changePct: change * 100,
      thresholdPct: threshold * 100,
      minimumDeltaMs,
    }]
  })
}

export function extractRequestId(headers, body) {
  return headers.get('x-request-id')
    ?? body?.requestId
    ?? body?.traceId
    ?? body?.data?.requestId
    ?? null
}

export function matchesPerformanceFilter(url, rawFilter) {
  const patterns = String(rawFilter ?? '').split(',').map(pattern => pattern.trim()).filter(Boolean)
  return patterns.length === 0 || patterns.some(pattern => url.includes(pattern))
}

export function matchesPerformanceSelection(url, rawInclude, rawExclude) {
  if (!matchesPerformanceFilter(url, rawInclude)) return false
  const excluded = String(rawExclude ?? '').split(',').map(pattern => pattern.trim()).filter(Boolean)
  return !excluded.some(pattern => url.includes(pattern))
}
