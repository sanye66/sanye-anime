import assert from 'node:assert/strict'
import test from 'node:test'

import {
  compareBaselineP95,
  extractRequestId,
  matchesPerformanceFilter,
  matchesPerformanceSelection,
  quantile,
  summarizeSamples,
} from './performance-stats.mjs'

test('分位数使用与性能报告一致的最近秩并忽略非数值', () => {
  assert.equal(quantile([10, 30, 20, Number.NaN], 0.5), 20)
  assert.equal(quantile([10, 30, 20], 0.95), 30)
  assert.equal(quantile([], 0.95), null)
  assert.throws(() => quantile([1], 0), /分位值/)
})

test('采样汇总把失败请求排除在分位数外但仍计入错误率', () => {
  const samples = [
    { ms: 10, status: 200 },
    { ms: 20, status: 200 },
    { ms: 30, status: 500 },
  ]
  const summary = summarizeSamples(samples, sample => sample.status === 200, 100)

  assert.equal(summary.requests, 3)
  assert.equal(summary.errors, 1)
  assert.equal(summary.errorRate, 1 / 3)
  assert.equal(summary.p95, 20)
  assert.equal(summary.max, 20)
  assert.equal(summary.qps, 30)
})

test('仅当同一接口 P95 回退超过基线阈值时判回归', () => {
  const baseline = {
    results: [{ method: 'GET', url: '/api/v1/home', p95: 100 }],
  }
  const current = [
    { method: 'GET', url: '/api/v1/home', p95: 110 },
    { method: 'GET', url: '/api/v1/anime', p95: 300 },
  ]

  assert.deepEqual(compareBaselineP95(current, baseline), [])
  assert.deepEqual(compareBaselineP95([
    { method: 'GET', url: '/api/v1/home', p95: 111 },
  ], baseline), [{
    method: 'GET',
    url: '/api/v1/home',
    baselineP95: 100,
    currentP95: 111,
    deltaMs: 11,
    changePct: 11,
    thresholdPct: 10,
    minimumDeltaMs: 0,
  }])
  assert.deepEqual(compareBaselineP95(current, baseline, 0.1, 10), [])
})

test('相对基线使用各轮 P95 中位数并忽略单轮尖峰', () => {
  const baseline = {
    results: [{
      method: 'GET',
      url: '/api/v1/home',
      p95: 100,
      roundSummaries: [{ p95: 100 }, { p95: 102 }, { p95: 101 }],
    }],
  }
  const current = [{
    method: 'GET',
    url: '/api/v1/home',
    p95: 400,
    roundSummaries: [{ p95: 400 }, { p95: 102 }, { p95: 103 }],
  }]

  assert.deepEqual(compareBaselineP95(current, baseline), [])
})

test('请求编号优先读取响应头并兼容统一响应体字段', () => {
  assert.equal(extractRequestId(new Headers({ 'X-Request-Id': 'header-id' }), { requestId: 'body-id' }), 'header-id')
  assert.equal(extractRequestId(new Headers(), { requestId: 'body-id' }), 'body-id')
  assert.equal(extractRequestId(new Headers(), { data: { requestId: 'data-id' } }), 'data-id')
  assert.equal(extractRequestId(new Headers(), {}), null)
})

test('性能过滤支持逗号分隔的多个接口片段', () => {
  assert.equal(matchesPerformanceFilter('/api/v1/home', ''), true)
  assert.equal(matchesPerformanceFilter('/api/v1/home', '/api/v1/home,/api/v1/anime'), true)
  assert.equal(matchesPerformanceFilter('/api/v1/search?keyword=a', '/api/v1/home, /api/v1/anime'), false)
})

test('性能排除在包含条件之后生效', () => {
  assert.equal(matchesPerformanceSelection('/api/v1/admin/anime', '/api/v1/admin', '/api/v1/admin/monitor'), true)
  assert.equal(matchesPerformanceSelection('/api/v1/admin/monitor/xxl-job', '/api/v1/admin', '/api/v1/admin/monitor'), false)
})
