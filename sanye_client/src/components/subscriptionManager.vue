<script setup lang="ts">
import { nextTick, ref, watch, onMounted } from 'vue'
import { subscriptionState, subscriptionRequests, subscriptionNeedsRefresh, subscriptionChoices, refreshSubscription, restoreSubscriptionRules, selectSubscription, removeSubscription, addSitePreset, kazumiPresetUrl, validateSubscriptionContent, updateSubscriptionContent, exportSubscriptionContent } from '../subscriptions'
const props = defineProps<{ android?: boolean }>()
function sourceReady(source: { factoryId: string; version: number }) {
  return source.factoryId === 'web-selector' && source.version === 2
    || source.factoryId === 'web-json-api' && source.version === 1
}
function sourceCapability(source: { factoryId: string; version: number }) {
  if (!sourceReady(source)) return '只读或暂不支持'
  return source.factoryId === 'web-json-api' ? 'JSON API 搜索与直链' : '网页播放来源'
}
function sourceSummary(item: { sources: { factoryId: string; version: number; retired?: boolean; provisional?: boolean }[] }) {
  const sources = item.sources.filter(source => !source.retired)
  if (sources.some(source => source.factoryId === 'sanye-pending')) return '网页已导入 · 规则待识别'
  if (sources.some(source => source.provisional)) return '通用网页规则 · 待验证'
  const ready = sources.filter(sourceReady).length
  return `${sources.length} 个来源 · ${ready ? `${ready} 个可用于搜索` : '规则暂不支持'}`
}
const address = ref('')
const name = ref('')
const busy = ref(false)
const error = ref('')
const opened = ref(false)
const adding = ref(false)
const pendingAction = ref<{ url: string; kind: 'delete' | 'restore' }>()
const retainedRulesUrl = ref('')
const editingUrl = ref('')
const ruleContent = ref('')
const ruleStatus = ref('')
const ruleSources = ref<Array<{ name: string; factoryId: string; version: number; retired?: boolean; provisional?: boolean }>>([])
const ruleFile = ref<HTMLInputElement | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
let selectionIntent = 0
const selecting = ref('')
function autoRefresh() {
  if (!props.android) return
  for (const item of subscriptionState.value.items) {
    if (subscriptionNeedsRefresh(item)) void refreshSubscription(item.url).catch(() => {})
  }
}
onMounted(autoRefresh)
watch(opened, value => {
  if (value) autoRefresh()
})
function domain(url: string) { try { return new URL(url).hostname } catch { return url } }
async function refresh(url: string, label?: string, add = false) {
  if (!add) {
    retainedRulesUrl.value = ''
    try {
      await refreshSubscription(url)
      if (subscriptionState.value.items.some(item => item.url === url && item.localEdited)) retainedRulesUrl.value = url
    } catch {}
    return
  }
  if (busy.value) return
  busy.value = true; error.value = ''
  try { if (!addSitePreset(url, label)) await refreshSubscription(url, label); address.value = ''; name.value = ''; adding.value = false }
  catch (cause) { error.value = subscriptionRequests.value[url]?.error
    || (cause instanceof Error && /^(订阅地址不正确|请填写以 https:\/\/)/.test(cause.message) ? cause.message : '订阅加载失败，请重试。原订阅未改变。') }
  finally { busy.value = false }
}
async function select(url: string, sourceIndex?: number) {
  const intent = ++selectionIntent
  selecting.value = url
  try {
    selectSubscription(url, sourceIndex)
    error.value = ''
    // 选择立即生效；网络刷新放到后台，不阻塞下一次点击。
    const item = subscriptionState.value.items.find(entry => entry.url === url)
    if (item && subscriptionNeedsRefresh(item)) void refreshSubscription(url).catch(() => {})
  } catch { if (intent === selectionIntent) error.value = '订阅不可用。' }
  finally { if (intent === selectionIntent) selecting.value = '' }
}
function confirming(url: string, kind: 'delete' | 'restore') {
  return pendingAction.value?.url === url && pendingAction.value.kind === kind
}
async function confirmAction(url: string, kind: 'delete' | 'restore') {
  if (!confirming(url, kind)) { pendingAction.value = { url, kind }; return }
  pendingAction.value = undefined
  retainedRulesUrl.value = ''
  error.value = ''
  try {
    if (kind === 'restore') await restoreSubscriptionRules(url)
    else removeSubscription(url)
    if (editingUrl.value === url) closeRules()
  } catch {
    error.value = kind === 'restore' ? '恢复规则失败，仍使用当前规则。' : '删除失败，请重试。订阅未删除。'
  }
}
function toggleAdding() {
  adding.value = !adding.value
  if (adding.value) void nextTick(() => nameInput.value?.focus())
}
function editRules(item: { url: string; content?: string }) {
  if (!item.content) { error.value = '这个订阅还没有可编辑的规则，请先刷新。'; return }
  editingUrl.value = item.url
  ruleContent.value = item.content
  ruleStatus.value = ''
  ruleSources.value = []
  error.value = ''
  const itemIndex = subscriptionState.value.items.findIndex(entry => entry.url === item.url)
  void nextTick(() => document.querySelector<HTMLTextAreaElement>(`#subscription-rule-${itemIndex} textarea`)?.focus())
}
function closeRules() {
  editingUrl.value = ''
  ruleContent.value = ''
  ruleStatus.value = ''
  ruleSources.value = []
  if (ruleFile.value) ruleFile.value.value = ''
}
function validateRules() {
  try {
    ruleSources.value = validateSubscriptionContent(ruleContent.value)
    ruleStatus.value = `校验通过：${ruleSources.value.length} 个来源。`
    error.value = ''
    return true
  } catch (cause) {
    ruleSources.value = []
    ruleStatus.value = ''
    error.value = cause instanceof Error ? cause.message : '规则格式不正确，请检查。'
    return false
  }
}
function saveRules(url: string) {
  if (!validateRules()) return
  try {
    updateSubscriptionContent(url, ruleContent.value)
    ruleStatus.value = '规则已保存到本机，刷新将保留这些修改。'
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '规则保存失败，原规则未改变。'
  }
}
async function importRules(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 2 * 1024 * 1024) {
    error.value = '规则文件太大，不能超过 2MB。'
    return
  }
  try {
    ruleContent.value = await file.text()
    validateRules()
  } catch {
    error.value = '无法读取规则文件，请检查文件后重试。'
  } finally {
    if (ruleFile.value) ruleFile.value.value = ''
  }
}
function exportRules(item: { url: string; name: string }) {
  try {
    const content = exportSubscriptionContent(item.url)
    const link = document.createElement('a')
    const safeName = item.name.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) || 'subscription'
    const href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    link.href = href
    link.download = `${safeName}.json`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(href), 0)
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '规则导出失败，请先刷新订阅。'
  }
}
</script>
<template>
  <section class="subscription-manager" :class="{ 'subscription-manager--android': android }" aria-label="来源订阅">
    <button v-if="!android" class="subscription-entry" type="button" aria-controls="subscription-content" :aria-expanded="opened" @click="opened = !opened">
      <span><strong>来源订阅</strong><small>{{ subscriptionState.items.find(item => item.url === subscriptionState.active)?.name || '已有来源' }} · 管理订阅</small></span>
      <span aria-hidden="true">{{ opened ? '−' : '›' }}</span>
    </button>
    <div v-if="opened || android" id="subscription-content" class="subscription-content">
    <header class="subscription-heading"><component :is="android ? 'h2' : 'h3'">我的订阅</component><button type="button" aria-controls="subscription-add-form" :aria-expanded="adding" @click="toggleAdding">{{ adding ? '取消' : '添加订阅' }}</button></header>
    <p v-if="!android" class="subscription-note">选择后立即用于搜索和播放。</p>
    <form v-if="adding" id="subscription-add-form" @submit.prevent="refresh(address, name, true)">
      <label>订阅名称<input ref="nameInput" v-model="name" maxlength="80" placeholder="选填" :disabled="busy" /></label>
      <label>订阅地址<input v-model="address" type="url" required placeholder="https://…/subscription.json" :disabled="busy" /></label>
      <button type="submit" :disabled="busy">{{ busy ? '正在添加…' : '保存订阅' }}</button>
      <button v-if="!subscriptionState.items.some(item => item.url === kazumiPresetUrl)" type="button" :disabled="busy" @click="refresh(kazumiPresetUrl, 'Kazumi 优选线路', true)">添加 Kazumi 优选线路</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="subscriptionState.sourceSelectionRequired" role="alert">原来源已删除或身份发生变化，请在下面重新选择具体来源。</p>
    <button type="button" :disabled="busy" :aria-pressed="!subscriptionState.active" @click="select('')">{{ android ? '樱花动漫' : '使用已有来源' }}</button>
    <ul>
      <li v-for="(item, itemIndex) in subscriptionState.items" :key="item.url" :aria-busy="subscriptionRequests[item.url]?.loading || false">
        <div class="subscription-item-heading"><strong>{{ item.name }}</strong><small v-if="!android && subscriptionState.active === item.url" class="subscription-badge">已选订阅</small></div>
        <span v-if="!android" class="subscription-domain">{{ domain(item.url) }}</span>
        <small>{{ item.updatedAt ? sourceSummary(item) : '待读取' }}{{ item.localEdited ? ' · 本机规则' : '' }}</small>
        <button v-if="!android && !(subscriptionState.sourceSelectionRequired && subscriptionState.active === item.url)" class="subscription-select" type="button" :disabled="busy" :aria-pressed="subscriptionState.active === item.url" @click="select(item.url)">{{ subscriptionState.active === item.url ? '已选择' : '选择订阅' }}</button>
        <div class="subscription-source-list">
          <button v-for="source in subscriptionChoices().filter(source => source.url === item.url)" :key="source.sourceIndex" type="button" :disabled="busy" :aria-pressed="subscriptionState.active === source.url && subscriptionState.activeSourceIndex === source.sourceIndex" @click="select(source.url, source.sourceIndex)">{{ source.name }} <small v-if="source.recommended" class="subscription-recommended">推荐</small>{{ subscriptionState.active === source.url && subscriptionState.activeSourceIndex === source.sourceIndex ? ' · 已选择' : '' }}</button>
        </div>
        <div class="subscription-rule-actions">
          <button type="button" :aria-controls="`subscription-rule-${itemIndex}`" :aria-expanded="editingUrl === item.url" :aria-label="`${editingUrl === item.url ? '收起' : '编辑'} ${item.name} 的规则`" @click="editingUrl === item.url ? closeRules() : editRules(item)">{{ editingUrl === item.url ? '收起规则' : '编辑规则' }}</button>
          <button type="button" :aria-label="`导出 ${item.name} 的规则`" @click="exportRules(item)">导出 JSON</button>
        </div>
        <form v-if="editingUrl === item.url" :id="`subscription-rule-${itemIndex}`" class="subscription-rule-editor" @submit.prevent="saveRules(item.url)">
          <label>规则 JSON<textarea v-model="ruleContent" rows="10" spellcheck="false" aria-describedby="subscription-rule-help"></textarea></label>
          <p id="subscription-rule-help" class="subscription-note">只保存在本机。保存前会校验来源数量、工厂、版本和名称；来源身份变化时需要重新选择。</p>
          <div class="subscription-actions">
            <button type="button" @click="validateRules">校验并预览</button>
            <label class="subscription-file">导入文件<input ref="ruleFile" type="file" accept=".json,.txt,application/json,text/plain" @change="importRules" /></label>
            <button type="submit">保存规则</button>
            <button type="button" @click="closeRules">取消</button>
          </div>
          <p v-if="ruleStatus" role="status">{{ ruleStatus }}</p>
          <ul v-if="ruleSources.length" class="subscription-rule-preview" aria-label="规则校验预览">
            <li v-for="(source, index) in ruleSources" :key="`${source.factoryId}-${index}`">
              <strong>{{ source.name }}</strong>
              <small>{{ source.factoryId }} v{{ source.version }} · {{ source.retired ? '已停用' : sourceCapability(source) }}</small>
            </li>
          </ul>
        </form>
        <small v-if="subscriptionRequests[item.url]?.loading" role="status">更新中</small>
        <p v-if="subscriptionRequests[item.url]?.error" role="alert">{{ item.content ? '读取失败，仍使用当前缓存' : subscriptionRequests[item.url]?.error }}</p>
        <component :is="android ? 'div' : 'details'" class="subscription-item-actions">
          <summary v-if="!android">更多</summary>
          <template v-if="!android">
            <p class="subscription-url">{{ item.url }}</p>
            <ul v-if="item.sources.some(source => !source.retired)"><li v-for="(source, index) in item.sources.filter(source => !source.retired)" :key="index">{{ source.name }}<small>{{ sourceReady(source) ? sourceCapability(source) : '不可用' }}</small></li></ul>
          </template>
          <div class="subscription-actions">
            <button type="button" :disabled="busy || subscriptionRequests[item.url]?.loading" @click="refresh(item.url)">刷新</button>
            <button v-if="item.localEdited" type="button" :disabled="busy || subscriptionRequests[item.url]?.loading" @click="confirmAction(item.url, 'restore')">{{ confirming(item.url, 'restore') ? '确认恢复' : '恢复原始规则' }}</button>
            <button type="button" :disabled="busy || subscriptionRequests[item.url]?.loading" @click="confirmAction(item.url, 'delete')">{{ confirming(item.url, 'delete') ? '确认删除' : '删除' }}</button>
            <button v-if="pendingAction?.url === item.url" type="button" @click="pendingAction = undefined">取消</button>
          </div>
          <small v-if="retainedRulesUrl === item.url && item.localEdited" role="status">已保留本机修改。</small>
          <p v-if="confirming(item.url, 'restore')" class="subscription-note">恢复会覆盖本机修改。来源身份改变时需要重新选择。</p>
          <p v-if="confirming(item.url, 'delete')" class="subscription-note">删除后需重新添加。删除已选订阅会恢复已有来源。</p>
        </component>
      </li>
    </ul>
    </div>
  </section>
</template>
<style scoped>
.subscription-manager { margin-block: 16px; color: inherit; --subscription-line: var(--app-border, var(--sanye-line)); --subscription-muted: var(--app-muted, var(--sanye-muted)); }
button, input, textarea { font: inherit; box-sizing: border-box; }
button { min-height: 44px; padding: 8px 12px; border: 1px solid var(--subscription-line); border-radius: 8px; background: transparent; color: inherit; box-shadow: none; cursor: pointer; }
.subscription-entry { display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; padding: 16px 0; border: 0; border-block: 1px solid var(--subscription-line); border-radius: 0; text-align: left; }
.subscription-entry > span:first-child { display: grid; gap: 4px; min-width: 0; }
.subscription-entry strong { font-size: 15px; font-weight: 600; }
.subscription-entry > span:last-child { font-size: 22px; }
.subscription-content { padding-block: 20px 4px; }
.subscription-heading, .subscription-item-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
h2, h3 { margin: 0; font-size: 18px; } p, small { font-size: 13px; line-height: 1.65; } small, .subscription-note, .subscription-domain { color: var(--subscription-muted); }
.subscription-note { max-width: 60ch; margin-block: 12px 16px; }
form, label { display: grid; gap: 8px; } form { gap: 12px; margin-block: 16px 24px; max-width: 560px; }
input { width: 100%; min-width: 0; min-height: 44px; padding: 10px 12px; border: 1px solid var(--subscription-line); border-radius: 8px; background: transparent; color: inherit; }
ul { list-style: none; margin: 16px 0 0; padding: 0; } li { display: grid; gap: 6px; padding: 18px 0; border-top: 1px solid var(--subscription-line); }
.subscription-domain, .subscription-url { overflow-wrap: anywhere; font-size: 12px; }
.subscription-badge { padding: 2px 7px; border: 1px solid var(--subscription-line); border-radius: 4px; }
.subscription-select { justify-self: start; margin-top: 4px; }
button[type=submit], button[aria-pressed=true] { background: var(--brand-lime, var(--client-accent)); color: var(--brand-ink, var(--client-accent-ink)); }
button:disabled { opacity: .55; cursor: default; }
:is(button, input, textarea, summary, .subscription-file):focus-within { outline: 2px solid currentColor; outline-offset: 3px; }
summary { padding-block: 10px; min-height: 44px; box-sizing: border-box; cursor: pointer; font-size: 13px; }
.subscription-actions, .subscription-rule-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; } details ul { margin: 8px 0; }
.subscription-rule-actions { grid-column: 1 / -1; margin-top: 4px; }
.subscription-rule-editor { grid-column: 1 / -1; margin-top: 8px; padding: 14px; border: 1px solid var(--subscription-line); border-radius: 12px; }
textarea { width: 100%; min-width: 0; padding: 10px 12px; border: 1px solid var(--subscription-line); border-radius: 8px; background: transparent; color: inherit; font: 12px/1.55 ui-monospace, SFMono-Regular, Consolas, monospace; resize: vertical; }
.subscription-file { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 8px 12px; border: 1px solid var(--subscription-line); border-radius: 8px; cursor: pointer; }
.subscription-file input { position: absolute; inline-size: 1px; block-size: 1px; opacity: 0; pointer-events: none; }
.subscription-rule-preview { margin-top: 8px; }
.subscription-rule-preview li { padding-block: 8px; }
.subscription-manager--android .subscription-entry { padding-block: 10px; }
.subscription-manager--android .subscription-content { padding-top: 12px; }
.subscription-manager--android > .subscription-content > ul > li { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding-block: 12px; }
.subscription-manager--android .subscription-item-heading { grid-column: 1; }
.subscription-manager--android .subscription-select { grid-column: 2; grid-row: 1 / 4; align-self: center; margin: 0; min-width: 76px; }
.subscription-manager--android .subscription-item-actions, .subscription-manager--android li > p, .subscription-manager--android li > small[role=status] { grid-column: 1 / -1; }
.subscription-manager--android .subscription-domain { font-size: 11px; }
.subscription-source-list { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
.subscription-source-list button { text-align: left; }
.subscription-recommended { display: inline-block; margin-inline: 4px; padding: 1px 6px; border: 1px solid currentColor; border-radius: 999px; color: var(--page-accent, var(--brand-lime)); font-size: 11px; line-height: 1.5; }
button[aria-pressed=true] .subscription-recommended { color: inherit; }
</style>
