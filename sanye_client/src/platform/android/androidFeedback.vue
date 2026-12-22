<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Capacitor, registerPlugin } from '@capacitor/core'

const shareBridge = registerPlugin<{ share(options: { text: string }): Promise<void> }>('SanyeFeedback')
const nativeShare = Capacitor.isPluginAvailable('SanyeFeedback')
const canShare = nativeShare || typeof navigator.share === 'function'
const category = ref('问题反馈')
const description = ref('')
const busy = ref(false)
const message = ref('')
const manualCopy = ref(false)
const preview = ref<HTMLTextAreaElement | null>(null)
const text = computed(() => description.value.trim() ? `三叶动漫 · ${category.value}\n\n${description.value.trim()}` : '')

function resetResult() {
  message.value = ''
  manualCopy.value = false
}

async function share() {
  if (!canShare || !text.value || busy.value) return
  resetResult()
  busy.value = true
  try {
    if (nativeShare) await shareBridge.share({ text: text.value })
    else await navigator.share({ title: '三叶动漫反馈', text: text.value })
  } catch (failure) {
    if (!(failure instanceof DOMException && failure.name === 'AbortError')) {
      message.value = '无法打开分享，请复制反馈后通过其他应用发送。'
    }
  } finally {
    busy.value = false
  }
}

async function copy() {
  if (!text.value || busy.value) return
  resetResult()
  busy.value = true
  try {
    await navigator.clipboard.writeText(text.value)
    message.value = '反馈已复制。'
  } catch {
    manualCopy.value = true
    message.value = '请选中下方反馈文本并复制。'
    await nextTick()
    preview.value?.focus()
    preview.value?.select()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="android-setting-group android-feedback" @submit.prevent="share">
    <p class="android-repository-note">反馈由你选择接收方。应用不会自动上传，也不会附加观看记录或诊断。</p>
    <label for="android-feedback-type">反馈类型</label>
    <select id="android-feedback-type" v-model="category" @change="resetResult">
      <option>问题反馈</option>
      <option>功能建议</option>
    </select>
    <label for="android-feedback-description">问题或建议</label>
    <textarea id="android-feedback-description" v-model="description" rows="5" maxlength="2000" @input="resetResult"></textarea>
    <div class="android-utility-actions">
      <button v-if="canShare" type="submit" :disabled="!text || busy">分享反馈</button>
      <button type="button" class="android-secondary-button" :disabled="!text || busy" @click="copy">复制反馈</button>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
    <textarea v-if="manualCopy" ref="preview" aria-label="反馈文本" rows="4" :value="text" readonly></textarea>
  </form>
</template>

<style scoped>
.android-feedback { display: grid; gap: 8px; }
.android-feedback textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--app-border);
  border-radius: 10px;
  background: var(--app-input);
  color: var(--app-text);
  font: inherit;
  resize: vertical;
}
.android-feedback textarea:focus-visible { outline: 2px solid var(--page-accent); outline-offset: 2px; }
.android-feedback .android-utility-actions { margin-block: 4px; }
.android-feedback .android-utility-actions button { min-height: 44px; }
</style>
