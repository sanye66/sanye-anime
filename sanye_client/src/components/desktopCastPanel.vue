<script setup lang="ts">
import { ref } from 'vue'
import {
  castDesktopDlna,
  desktopDlnaAvailable,
  discoverDesktopDlna,
  openWithSystem,
  stopDesktopDlna,
  type DesktopDlnaDevice,
} from '@/platform/desktop/dlna'

const props = defineProps<{
  url: string
  mimeType: string
  title: string
  requestHeaders?: Record<string, string>
}>()

const available = desktopDlnaAvailable()
const devices = ref<DesktopDlnaDevice[]>([])
const status = ref('')
const busy = ref(false)
const casting = ref<DesktopDlnaDevice | null>(null)

function safeMedia() {
  const url = new URL(props.url)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('仅支持下投公开 HTTPS 媒体地址')
  if (Object.values(props.requestHeaders || {}).some(value => value.trim())) throw new Error('需要站点请求头的线路无法投送')
  return url.toString()
}

async function discover() {
  if (busy.value) return
  busy.value = true
  status.value = '正在搜索同一局域网内的接收方…'
  try {
    devices.value = await discoverDesktopDlna()
    status.value = devices.value.length ? `发现 ${devices.value.length} 个接收方` : '没有发现 DLNA 接收方'
  } catch (failure) { status.value = failure instanceof Error ? failure.message : 'DLNA 搜索失败' }
  finally { busy.value = false }
}

async function cast(device: DesktopDlnaDevice) {
  busy.value = true
  try {
    const name = await castDesktopDlna(device, safeMedia(), props.mimeType, props.title)
    casting.value = device
    status.value = `${name} 已接受投送指令，实际播放取决于接收方`
  } catch (failure) { status.value = failure instanceof Error ? failure.message : '投屏失败' }
  finally { busy.value = false }
}

async function stop() {
  if (!casting.value) return
  try {
    await stopDesktopDlna(casting.value.id)
    status.value = '已发送停止投屏指令'
    casting.value = null
  } catch { status.value = '停止投屏失败，可重试' }
}

async function openSystem() {
  try { status.value = (await openWithSystem(safeMedia())).message }
  catch (failure) { status.value = failure instanceof Error ? failure.message : '无法打开外部应用' }
}
</script>

<template>
  <details v-if="available" class="anime-cast-panel">
    <summary>局域网投屏与外部应用</summary>
    <div class="anime-cast-actions">
      <button type="button" :disabled="busy" @click="discover">{{ busy ? '处理中…' : '搜索 DLNA 接收方' }}</button>
      <button type="button" :disabled="busy" @click="openSystem">用系统外部应用打开</button>
    </div>
    <ul v-if="devices.length" aria-label="DLNA 接收方">
      <li v-for="device in devices" :key="device.id">
        <span><strong>{{ device.name }}</strong><small>{{ device.model }}</small></span>
        <button type="button" :disabled="busy" @click="cast(device)">投送</button>
      </li>
    </ul>
    <button v-if="casting" type="button" :disabled="busy" @click="stop">停止投屏</button>
    <p role="status">{{ status || 'DLNA 仅使用当前局域网；站点请求头、播放位置和本地字幕不会传递。外部应用可用性由 Windows 文件关联决定。' }}</p>
  </details>
</template>

<style scoped>
.anime-cast-panel { margin-block: 10px; padding: 10px 12px; border: 1px solid var(--sanye-line); border-radius: 10px; }
.anime-cast-panel summary { cursor: pointer; font-weight: 650; }
.anime-cast-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-block: 10px; }
.anime-cast-panel ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.anime-cast-panel li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid var(--sanye-line); }
.anime-cast-panel li span { display: grid; gap: 2px; }
.anime-cast-panel small, .anime-cast-panel p { color: var(--sanye-muted); }
.anime-cast-panel p { margin: 8px 0 0; font-size: 13px; }
</style>
