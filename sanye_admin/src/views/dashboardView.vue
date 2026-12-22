<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { adminDashboardApi, type AdminDashboardStats } from '@/api/admin'
import { canAccessRoute } from '@/router'
import { useAuthStore } from '@/stores/auth'

const stats = ref<AdminDashboardStats | null>(null)
const failed = ref(false)
const loading = ref(false)
const auth = useAuthStore()

const metrics = computed(() => {
  const data = stats.value
  if (!data) return []
  return [
    { label: '已发布作品', value: data.animePublished.toLocaleString(), trend: `共 ${data.animeTotal} 部收录` },
    { label: '待处理反馈', value: String(data.feedbackPending), trend: `${data.feedbackProcessing} 条处理中`, warning: data.feedbackPending > 0 },
    { label: 'AI 对话次数', value: data.aiTotalConversations.toLocaleString(), trend: `今日 ${data.aiTodayMessages} 条消息` },
    { label: '定时任务', value: String(data.jobs), trend: 'Quartz 定时任务' },
    { label: 'AI 累计成本', value: formatCents(data.aiTotalCostCents), trend: `今日 ${formatCents(data.aiTodayCostCents)}` },
  ]
})

const todos = computed(() => {
  const data = stats.value
  if (!data) return []
  return [
    { label: '内容审核', count: data.animeReview, detail: `${data.animeReview} 部作品等待审核`, path: '/content' },
    { label: '用户反馈', count: data.feedbackPending, detail: `${data.feedbackPending} 条反馈待处理`, path: '/feedback' },
    { label: '任务失败', count: data.failedJobs, detail: `${data.failedJobs} 条失败执行记录`, path: '/jobs/logs' },
  ].filter((todo) => todo.count > 0 && canAccessRoute(todo.path))
})

const usageTrend = computed(() => stats.value?.aiUsageTrend ?? [])
const maxTrendCost = computed(() => Math.max(1, ...usageTrend.value.map((item) => item.costCents)))

/** 将后端以分为单位的成本格式化为人民币展示值。 */
function formatCents(value: number) {
  return `￥${(value / 100).toFixed(2)}`
}

async function load() {
  if (loading.value) return
  loading.value = true
  failed.value = false
  try {
    const result = await adminDashboardApi.stats()
    const data = result.data
    if (!data || !Array.isArray(data.aiUsageTrend) ||
      data.aiUsageTrend.some((item) => !item || typeof item.day !== 'string' || !Number.isFinite(item.costCents)) || [
      data.animePublished, data.animeTotal, data.animeReview, data.feedbackPending, data.feedbackProcessing,
      data.aiTotalConversations, data.aiTodayMessages, data.jobs, data.failedJobs, data.aiTotalCostCents,
      data.aiTodayCostCents, data.aiTotalPromptTokens, data.aiTotalCompletionTokens,
    ].some((value) => !Number.isFinite(value))) throw new Error('统计响应异常')
    stats.value = data
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(() => void load())
</script>

<template>
  <div class="admin-page">
    <div class="admin-welcome">
      <div>
        <span class="admin-kicker">运营概览</span>
        <h2>{{ auth.user?.nickname ? `你好，${auth.user.nickname}` : '仪表盘' }}</h2>
      </div>
      <el-button v-if="stats && stats.animeReview > 0 && canAccessRoute('/content')" type="primary" @click="$router.push('/content')">处理待审核内容</el-button>
    </div>
    <el-alert v-if="failed" title="仪表盘统计加载失败" type="error" :closable="false" show-icon>
      <el-button link type="danger" @click="load">重试加载</el-button>
    </el-alert>
    <p v-else-if="loading" role="status">正在加载仪表盘统计。</p>
    <template v-else-if="stats">
      <div class="admin-metric-grid">
        <article v-for="item in metrics" :key="item.label" class="admin-metric">
          <span class="admin-metric-label">{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
          <small :class="{ warning: item.warning }">{{ item.trend }}</small>
        </article>
      </div>
      <el-card shadow="never" class="admin-card">
        <template #header><span>需要关注</span></template>
        <div class="admin-todo-list">
          <RouterLink v-for="todo in todos" :key="todo.label" :to="todo.path" class="admin-todo">
            <span class="admin-todo-dot high"></span>
            <span><strong>{{ todo.label }}</strong><small>{{ todo.detail }}</small></span>
          </RouterLink>
          <el-empty v-if="!todos.length" description="暂无需要关注的事项" :image-size="70" />
        </div>
      </el-card>
      <el-card shadow="never" class="admin-card usage-card">
        <template #header><div class="usage-heading"><span>AI 用量趋势</span><small>近 7 天 · 成本按分记录</small></div></template>
        <div class="usage-summary"><span>输入 token <strong>{{ stats.aiTotalPromptTokens.toLocaleString() }}</strong></span><span>输出 token <strong>{{ stats.aiTotalCompletionTokens.toLocaleString() }}</strong></span><span>累计成本 <strong>{{ formatCents(stats.aiTotalCostCents) }}</strong></span></div>
        <div v-if="usageTrend.length" class="usage-chart" aria-label="AI 成本趋势图">
          <div v-for="item in usageTrend" :key="item.day" class="usage-column"><span class="usage-value">{{ formatCents(item.costCents) }}</span><div class="usage-track"><i :style="{ height: `${Math.max(4, (item.costCents / maxTrendCost) * 100)}%` }"></i></div><small>{{ item.day.slice(5) }}</small></div>
        </div>
        <el-empty v-else description="暂无 AI 用量记录" :image-size="70" />
      </el-card>
    </template>
  </div>
</template>

<style scoped>
.usage-card { min-height: 250px; }
.usage-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.usage-heading small, .usage-summary { color: #87919d; font-size: 11px; }
.usage-summary { display: flex; gap: 28px; flex-wrap: wrap; }
.usage-summary strong { margin-left: 6px; color: #d19b66; font-size: 18px; }
.usage-chart { display: flex; align-items: flex-end; gap: 16px; height: 150px; margin-top: 24px; padding: 0 10px; border-bottom: 1px solid rgba(156, 201, 216, .18); }
.usage-column { display: grid; flex: 1; grid-template-rows: 18px 1fr 18px; gap: 6px; min-width: 42px; height: 100%; text-align: center; }
.usage-value, .usage-column small { color: #98a9b6; font-size: 10px; }
.usage-track { position: relative; align-self: end; height: 100%; border-radius: 4px 4px 0 0; background: rgba(156, 201, 216, .08); }
.usage-track i { position: absolute; right: 20%; bottom: 0; left: 20%; display: block; border-radius: 4px 4px 0 0; background: linear-gradient(180deg, #f2c66e, #b96e64); }
@media (max-width: 700px) { .usage-summary { gap: 12px; }.usage-chart { gap: 6px; padding: 0; }.usage-value { overflow: hidden; font-size: 9px; text-overflow: ellipsis; } }
</style>
