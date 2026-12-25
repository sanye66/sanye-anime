<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue'
import { cacheableCoverUrl, displayableCoverUrl, getCoverSource, peekCoverSource, startCoverCache, usesNativeCoverFetch, type CoverSource } from './coverCache'
import placeholderCover from './assets/anime-placeholder.svg'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ src?: string }>()
const emit = defineEmits<{ error: [event: Event]; load: [event: Event] }>()
const attrs = useAttrs()
const element = ref<HTMLImageElement>()
const source = ref<string>()
const loaded = ref(false)
let visible = false
let request = 0
let handle: CoverSource | undefined
let observer: IntersectionObserver | undefined
let recovering = false
let recovered = false
let retryWhenVisible = false
let fallbackTimer: ReturnType<typeof setTimeout> | undefined

async function update() {
  const current = ++request
  clearTimeout(fallbackTimer)
  handle?.release()
  handle = undefined
  source.value = visible ? placeholderCover : undefined
  loaded.value = false
  recovering = false
  recovered = false
  retryWhenVisible = false
  if (!visible || !props.src) return
  const native = usesNativeCoverFetch()
  const direct = displayableCoverUrl(props.src)
  if (direct && !cacheableCoverUrl(props.src)) {
    source.value = direct
    recovered = true
    return
  }
  const result = await (native ? getCoverSource(props.src, attrs.fetchpriority === 'high') : peekCoverSource(props.src))
  if (current !== request) { result.release(); return }
  handle = result
  source.value = result.src || placeholderCover
  if (native && !result.cached) recovered = true
  if (result.deferred) {
    retryWhenVisible = true
    loaded.value = true
    return
  }
  if (!result.src) {
    recovered = true
    const event = new Event('error')
    if (element.value) element.value.dispatchEvent(event)
    else { loaded.value = true; emit('error', event) }
    return
  }
  if (native && !result.cached) {
    fallbackTimer = setTimeout(() => {
      // 图片站未完成备用加载时，恢复占位图并结束本次请求。
      element.value?.dispatchEvent(new Event('error'))
    }, 2_000)
  }
  if (!result.cached && !native) startCoverCache(props.src)
}

async function failed(event: Event) {
  clearTimeout(fallbackTimer)
  if (recovering) return
  if (handle?.cached) {
    handle.release()
    handle = undefined
    if (usesNativeCoverFetch()) {
      source.value = placeholderCover
      loaded.value = true
      emit('error', event)
      return
    }
    source.value = displayableCoverUrl(props.src ?? '') || undefined
    return
  }
  if (!recovered && props.src) {
    recovering = true
    recovered = true
    const current = request
    const result = await getCoverSource(props.src)
    if (current !== request) { result.release(); return }
    recovering = false
    if (result.cached) {
      handle?.release()
      handle = result
      source.value = result.src
      return
    }
    result.release()
  }
  if (usesNativeCoverFetch()) source.value = placeholderCover
  loaded.value = true
  emit('error', event)
}

function imageLoaded(event: Event) {
  if (element.value?.getAttribute('src') === source.value) clearTimeout(fallbackTimer)
  loaded.value = true
  emit('load', event)
}

onMounted(() => {
  if (attrs.loading === 'eager' || typeof IntersectionObserver === 'undefined') {
    visible = true
    void update()
    return
  }
  const native = usesNativeCoverFetch()
  observer = new IntersectionObserver(entries => {
    const entry = entries.at(-1)
    if (entry?.isIntersecting !== true) {
      visible = false
      return
    }
    const needsUpdate = request === 0 || !source.value || retryWhenVisible
    visible = true
    if (!native) observer?.disconnect()
    if (needsUpdate) void update()
  }, { rootMargin: native ? '0px' : '600px' })
  if (element.value) observer.observe(element.value)
})
watch(() => props.src, () => { void update() })
onBeforeUnmount(() => { request++; clearTimeout(fallbackTimer); observer?.disconnect(); handle?.release() })
</script>

<template>
  <img ref="element" v-bind="attrs" :class="{ 'android-cover-loading': !loaded, 'android-cover-ready': loaded }" :src="source" :loading="(attrs.loading as 'lazy' | 'eager' | undefined) ?? 'lazy'" @error="failed" @load="imageLoaded" />
</template>
