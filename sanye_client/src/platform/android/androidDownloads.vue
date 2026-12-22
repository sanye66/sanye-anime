<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { androidDownloads, downloadMimeTypeForUrl, downloadSize, downloadsAvailable, type DownloadSnapshot, type DownloadState, type OfflinePlaybackItem } from './downloads'

const emit = defineEmits<{ play: [item: OfflinePlaybackItem] }>()
const available = downloadsAvailable()
const snapshot = ref<DownloadSnapshot>({ items: [], usedBytes: 0, maxStorageBytes: 2 * 1024 ** 3, maxFileBytes: 512 * 1024 ** 2 })
const title = ref('')
const url = ref('')
const error = ref('')
const busy = ref(false)
const changingDownload = ref('')
const openingDownload = ref('')
const deletingDownload = ref('')
const confirming = ref('')
const opened = ref(false)
const root = ref<HTMLElement | null>(null)
const refreshButton = ref<HTMLButtonElement | null>(null)
const states: Record<DownloadState, string> = { queued: '排队中', downloading: '下载中', completed: '已下载', failed: '下载失败', cancelled: '已取消' }
const pending = computed(() => snapshot.value.items.some(item => item.state === 'queued' || item.state === 'downloading'))
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false
let revision = 0
function message(failure: unknown) { return failure instanceof Error ? failure.message : '下载操作失败，请重试' }
async function refresh(resume = false) {
  if (!available || disposed || busy.value) return
  const request = ++revision
  try {
    const result = await (resume ? androidDownloads.resume() : androidDownloads.list())
    if (!disposed && request === revision) snapshot.value = result
  } catch (failure) { if (!disposed && request === revision) error.value = message(failure) }
}
function schedule() {
  clearTimeout(timer)
  if (disposed || !available || !opened.value) return
  timer = setTimeout(async () => { await refresh(); schedule() }, pending.value ? 1000 : 5000)
}
async function action(operation: () => Promise<DownloadSnapshot>, success?: () => void) {
  if (busy.value || disposed) return
  busy.value = true
  const request = ++revision
  error.value = ''
  try {
    const result = await operation()
    if (!disposed && request === revision) { snapshot.value = result; success?.() }
  } catch (failure) { if (!disposed && request === revision) error.value = message(failure) }
  finally { if (!disposed && request === revision) { busy.value = false; schedule() } }
}
async function add() {
  const address = url.value.trim()
  await action(() => androidDownloads.enqueue(address, title.value, downloadMimeTypeForUrl(address)), () => { title.value = ''; url.value = '' })
}
async function play(id: string) {
  if (busy.value || disposed) return
  const request = ++revision
  openingDownload.value = id
  busy.value = true; error.value = ''
  try {
    const item = await androidDownloads.play(id)
    if (!disposed && request === revision) emit('play', item)
  } catch (failure) { if (!disposed && request === revision) error.value = message(failure) }
  finally {
    if (!disposed && request === revision) {
      openingDownload.value = ''
      busy.value = false
    }
  }
}
async function changeDownload(id: string, state: DownloadState) {
  if (busy.value || disposed || state === 'completed') return
  changingDownload.value = id
  try {
    await action(() => state === 'queued' || state === 'downloading'
      ? androidDownloads.cancel(id)
      : androidDownloads.retry(id))
  } finally {
    changingDownload.value = ''
  }
}

function downloadActionLabel(id: string, state: DownloadState) {
  const cancellable = state === 'queued' || state === 'downloading'
  if (changingDownload.value === id) return cancellable ? '正在取消…' : '正在重试…'
  return cancellable ? '取消下载' : '重新下载'
}
async function remove(id: string, event: MouseEvent) {
  if (busy.value || disposed || confirming.value !== id) return
  const restoreFocus = event.currentTarget === document.activeElement
  const index = snapshot.value.items.findIndex(item => item.id === id)
  deletingDownload.value = id
  try {
    await action(() => androidDownloads.remove(id, true), () => { confirming.value = '' })
  } finally { deletingDownload.value = '' }
  await nextTick()
  if (!restoreFocus || !opened.value || confirming.value === id || document.activeElement !== document.body) return
  const rows = root.value?.querySelectorAll<HTMLElement>('.android-download-item')
  const adjacent = rows?.[Math.min(index, rows.length - 1)]
  const target = adjacent?.querySelector<HTMLButtonElement>('[data-delete-download]')
    ?? adjacent?.querySelector<HTMLButtonElement>('.android-utility-actions button')
    ?? refreshButton.value
  target?.focus()
}
function askRemove(id: string) {
  if (busy.value) return
  confirming.value = id
  void nextTick(() => {
    const target = [...root.value?.querySelectorAll<HTMLElement>('button') || []]
      .find(button => button.dataset.confirmDownload === id)
    target?.focus()
  })
}
function keepDownload() {
  if (busy.value) return
  const id = confirming.value
  confirming.value = ''
  void nextTick(() => {
    const target = [...root.value?.querySelectorAll<HTMLElement>('button') || []]
      .find(button => button.dataset.deleteDownload === id)
    target?.focus()
  })
}
function toggle(event: Event) {
  opened.value = (event.target as HTMLDetailsElement).open
  if (opened.value) void refresh().then(schedule)
  else clearTimeout(timer)
}
onMounted(() => { void refresh(true) })
onUnmounted(() => { disposed = true; ++revision; clearTimeout(timer) })
</script>

<template>
  <details ref="root" class="android-setting-group android-downloads" @toggle="toggle">
    <summary>离线下载<span v-if="snapshot.items.length"> · {{ snapshot.items.length }}</span></summary>
    <p class="android-repository-note">支持公网 HTTPS MP4、HLS 与 DASH；HLS/DASH 使用 Media3 缓存清单、分片、轨道和密钥。仍需登录、Cookie 或专用请求头的来源不能离线，总容量不超过 2 GiB。</p>
    <p v-if="!available" class="android-empty">离线下载仅在已安装的安卓应用中可用，浏览器预览不会下载视频。</p>
    <template v-else>
      <form class="android-download-form" @submit.prevent="add">
        <label>下载名称<input v-model="title" maxlength="200" autocomplete="off" placeholder="作品与集数" :disabled="busy" /></label>
        <label>媒体地址<input v-model="url" type="url" maxlength="4096" autocomplete="off" placeholder="https://…/video.mp4、.m3u8 或 .mpd" :disabled="busy" /></label>
        <button type="submit" class="android-primary-button" :disabled="busy || !title.trim() || !url.trim()">{{ busy ? '处理中…' : '加入下载队列' }}</button>
      </form>
      <p class="android-repository-note">已用 {{ downloadSize(snapshot.usedBytes) }} / {{ downloadSize(snapshot.maxStorageBytes) }}</p>
      <p v-if="!snapshot.items.length" class="android-empty">暂无下载任务</p>
      <ul v-else class="android-download-list">
        <li v-for="item in snapshot.items" :key="item.id" class="android-download-item">
          <strong>{{ item.title }}</strong>
          <span role="status">{{ states[item.state] }} · {{ downloadSize(item.bytes) }}<template v-if="item.total"> / {{ downloadSize(item.total) }}</template></span>
          <progress v-if="item.state === 'downloading'" :value="item.total ? item.bytes : undefined" :max="item.total || 1" :aria-label="`${item.title} 下载进度`"></progress>
          <p v-if="item.error" class="android-error">{{ item.error }}</p>
          <div class="android-utility-actions">
            <button v-if="item.state === 'completed'" type="button" class="android-secondary-button" :aria-disabled="busy || undefined" @click="play(item.id)">{{ openingDownload === item.id ? '正在打开…' : item.position > 0 && item.position < item.duration - 5 ? '继续观看' : '离线播放' }}</button>
            <button v-else type="button" class="android-secondary-button" :aria-disabled="busy || undefined"
              @click="changeDownload(item.id, item.state)">{{ downloadActionLabel(item.id, item.state) }}</button>
            <button v-if="item.state !== 'downloading'" type="button" class="android-secondary-button" :data-delete-download="item.id" :aria-disabled="busy || undefined" @click="askRemove(item.id)">删除下载</button>
          </div>
          <div v-if="confirming === item.id" class="android-download-confirm" role="group" aria-label="确认删除下载">
            <p>删除“{{ item.title }}”的下载文件和任务？此操作不会删除收藏或观看历史。</p>
            <button type="button" class="android-secondary-button" :data-confirm-download="item.id" :aria-disabled="busy || undefined" @click="remove(item.id, $event)">{{ deletingDownload === item.id ? '正在删除…' : '确认删除' }}</button>
            <button type="button" class="android-secondary-button" :aria-disabled="busy || undefined" @click="keepDownload">保留</button>
          </div>
        </li>
      </ul>
      <button ref="refreshButton" type="button" class="android-secondary-button" :disabled="busy" @click="refresh()">刷新下载状态</button>
    </template>
    <p v-if="error" role="alert" class="android-error">{{ error }}</p>
  </details>
</template>
