<script lang="ts">
const actionsBySession = new WeakMap<object, {
  revision: number
  activeId: Ref<string | null>
  pendingClosure: Map<string, string>
}>()
</script>

<script setup lang="ts">
import { computed, reactive, ref, watch, type Ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download } from '@element-plus/icons-vue'
import { adminApi, type AdminFeedback, type FeedbackStatus } from '@/api/admin'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const loading = ref(false)
const listFailed = ref(false)
const rows = ref<AdminFeedback[]>([])
const tab = ref<'全部' | FeedbackStatus>('全部')
const revision = auth.sessionRevision
const savedActions = actionsBySession.get(auth)
const actions = savedActions?.revision === revision
  ? savedActions
  : { revision, activeId: ref<string | null>(null), pendingClosure: reactive(new Map<string, string>()) }
actionsBySession.set(auth, actions)
const { activeId, pendingClosure } = actions
const listReady = computed(() => !loading.value && !listFailed.value && auth.hasPerm('feedback:list'))
const canUpdateStatus = computed(() => listReady.value && auth.hasPerm('feedback:status'))
const canImport = computed(() => canUpdateStatus.value && auth.hasPerm('anime:content:edit'))

/** 加载反馈列表。 */
async function load() {
  if (loading.value || activeId.value !== null) return
  loading.value = true
  listFailed.value = false
  rows.value = []
  try {
    const result = await adminApi.feedback()
    if (!Array.isArray(result)) throw new Error('反馈列表响应异常')
    rows.value = result
    for (const row of result) {
      if (row.status === '已关闭') pendingClosure.delete(row.id)
    }
  } catch {
    listFailed.value = true
  } finally {
    loading.value = false
  }
}
if (activeId.value === null) {
  void load()
} else {
  loading.value = true
  watch(activeId, () => {
    loading.value = false
    void load()
  }, { once: true })
}

const filtered = computed(() => (tab.value === '全部' ? rows.value : rows.value.filter((row) => row.status === tab.value)))

/** 按待处理→处理中→已关闭→待处理循环推进反馈状态。 */
async function advance(row: AdminFeedback) {
  if (!canUpdateStatus.value || activeId.value !== null || pendingClosure.has(row.id)) return
  const next: FeedbackStatus = row.status === '待处理' ? '处理中' : row.status === '处理中' ? '已关闭' : '待处理'
  activeId.value = row.id
  try {
    const updated = await adminApi.feedbackStatus(row.id, next)
    if (updated?.status !== next) throw new Error('反馈状态响应异常')
    row.status = updated.status
    ElMessage.success(`反馈 #${row.id} 状态已更新为「${next}」`)
  } catch {
    ElMessage.error(`反馈 #${row.id} 状态更新失败`)
  } finally {
    activeId.value = null
  }
}

function requestUrl(row: AdminFeedback) {
  return (row.content || row.title).match(/https:\/\/[^\s，。；;,]+/i)?.[0] || ''
}

/** 审核客户端提交的作品 URL，确认后由管理端执行真实导入。 */
async function importRequest(row: AdminFeedback) {
  if (!canImport.value || activeId.value !== null || row.type !== '作品导入申请' || row.status === '已关闭') return
  const sourceUrl = requestUrl(row)
  activeId.value = row.id
  try {
    if (!pendingClosure.has(row.id)) {
      if (!sourceUrl) {
        ElMessage.warning('这条申请中没有可用的 HTTPS 地址')
        return
      }
      try {
        const result = await adminApi.animeImportUrl(sourceUrl, false)
        pendingClosure.set(row.id, `已导入《${result.anime.title}》，作品状态为「${result.anime.status}」，视频资源 ${result.episodesImported} 条`)
      } catch {
        ElMessage.error('作品导入失败，请检查来源白名单和页面格式')
        return
      }
    }
    if (auth.sessionRevision !== revision) return
    try {
      const updated = await adminApi.feedbackStatus(row.id, '已关闭')
      if (updated?.status !== '已关闭') throw new Error('反馈关闭响应异常')
      row.status = updated.status
      ElMessage.success(`${pendingClosure.get(row.id)}，申请已关闭`)
      pendingClosure.delete(row.id)
    } catch {
      ElMessage.warning('作品已导入，关闭申请失败。请重试关闭。')
    }
  } finally {
    activeId.value = null
  }
}

/** 将当前反馈列表导出为带 BOM 的 CSV，兼容中文表格软件。 */
function exportRows() {
  if (!listReady.value || activeId.value !== null || !rows.value.length) return
  const headers = ['反馈', '用户', '类型', '优先级', '时间', '状态']
  const values = rows.value.map((row) => [row.title, row.user, row.type, row.priority, row.time, row.status])
  const escapeCell = (value: string) => `"${value.replace(/"/g, '""')}"`
  const csv = [headers, ...values].map((line) => line.map(escapeCell).join(',')).join('\r\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `sanye-feedback-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.append(link)
  link.click()
  window.setTimeout(() => {
    link.remove()
    URL.revokeObjectURL(url)
  }, 1000)
  ElMessage.success(`已导出 ${rows.value.length} 条反馈记录`)
}
</script>

<template>
  <div class="admin-page">
    <div class="admin-welcome">
      <div>
        <span class="admin-kicker">反馈与质量</span>
        <h2>用户反馈</h2>
        <p>处理用户问题，记录 AI 质量和内容修正结果。</p>
      </div>
      <el-button :disabled="!listReady || activeId !== null || !rows.length" :icon="Download" @click="exportRows">导出记录</el-button>
    </div>
    <el-radio-group v-model="tab" class="admin-toolbar">
      <el-radio-button value="全部">全部</el-radio-button>
      <el-radio-button value="待处理">待处理</el-radio-button>
      <el-radio-button value="处理中">处理中</el-radio-button>
      <el-radio-button value="已关闭">已关闭</el-radio-button>
    </el-radio-group>
    <el-alert v-if="listFailed" title="反馈列表加载失败" type="error" :closable="false" show-icon>
      <el-button link type="danger" @click="load">重试加载</el-button>
    </el-alert>
    <el-table v-else v-loading="loading" :data="filtered" class="admin-table" :empty-text="loading ? '正在加载反馈' : '这个状态下没有反馈'">
      <el-table-column label="反馈">
        <template #default="{ row }">
          <strong>{{ row.title }}</strong>
          <small class="admin-sub">{{ row.user }} · {{ row.type }} · {{ row.time }}</small>
          <small v-if="row.content && row.content !== row.title" class="admin-sub feedback-content">{{ row.content }}</small>
          <small v-if="row.status !== '已关闭' && pendingClosure.has(row.id)" class="admin-sub">{{ pendingClosure.get(row.id) }}。申请尚未关闭。</small>
        </template>
      </el-table-column>
      <el-table-column label="优先级" width="110">
        <template #default="{ row }">
          <el-tag :type="row.priority === '高' ? 'danger' : row.priority === '中' ? 'warning' : 'info'">
            {{ row.priority }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="120">
        <template #default="{ row }">
          <el-tag :type="row.status === '已关闭' ? 'info' : row.status === '处理中' ? 'primary' : 'warning'">
            {{ row.status }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="240">
        <template #default="{ row }">
          <el-button v-if="row.type === '作品导入申请' && row.status !== '已关闭' && canImport" size="small" type="success" plain :disabled="activeId !== null" :loading="activeId === row.id" @click="importRequest(row)">
            {{ pendingClosure.has(row.id) ? '重试关闭' : '审核导入' }}
          </el-button>
          <el-button v-if="canUpdateStatus && (row.status === '已关闭' || !pendingClosure.has(row.id))" size="small" type="primary" plain :disabled="activeId !== null" @click="advance(row)">
            {{ row.status === '待处理' ? '开始处理' : row.status === '处理中' ? '关闭' : '重新打开' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>
