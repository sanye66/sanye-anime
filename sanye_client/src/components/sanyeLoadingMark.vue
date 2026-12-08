<script setup lang="ts">
import brandIcon from '@/assets/sanye-brand.png'

withDefaults(defineProps<{
  size?: number
  compact?: boolean
}>(), {
  size: 64,
  compact: false,
})
</script>

<template>
  <span
    class="sanye-loading-mark"
    :class="{ 'is-compact': compact }"
    :style="{ '--sanye-loading-size': `${size}px` }"
    aria-hidden="true"
  >
    <span class="sanye-loading-orbit"></span>
    <span class="sanye-loading-halo"></span>
    <span class="sanye-loading-portrait">
      <img :src="brandIcon" alt="" width="512" height="512" decoding="async" />
    </span>
    <i class="sanye-loading-leaf"></i>
  </span>
</template>

<style scoped>
.sanye-loading-mark {
  --sanye-loading-size: 64px;
  position: relative;
  display: grid;
  flex: 0 0 auto;
  width: var(--sanye-loading-size);
  height: var(--sanye-loading-size);
  place-items: center;
  isolation: isolate;
}

.sanye-loading-portrait {
  position: relative;
  z-index: 2;
  display: block;
  overflow: hidden;
  width: calc(var(--sanye-loading-size) * .76);
  height: calc(var(--sanye-loading-size) * .76);
  border: 1px solid rgba(246, 241, 232, .68);
  border-radius: 50%;
  background: #f6f1e8;
  box-shadow: 0 8px 24px rgba(3, 9, 18, .38), inset 0 0 0 3px rgba(168, 84, 99, .12);
}

.sanye-loading-portrait img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 38%;
  transform: scale(1.22);
}

.sanye-loading-orbit {
  position: absolute;
  z-index: 1;
  inset: 0;
  border: 1px solid rgba(143, 165, 181, .42);
  border-top-color: rgba(234, 242, 196, .92);
  border-right-color: transparent;
  border-radius: 50%;
  animation: sanye-loading-spin 2.8s linear infinite;
}

.sanye-loading-orbit::after {
  position: absolute;
  top: 5%;
  right: 13%;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--brand-lime, #eaf2c4);
  box-shadow: 0 0 0 4px rgba(234, 242, 196, .1);
  content: '';
}

.sanye-loading-halo {
  position: absolute;
  z-index: 0;
  inset: 9%;
  border: 1px solid rgba(168, 84, 99, .28);
  border-radius: 50%;
  animation: sanye-loading-breathe 2.8s ease-in-out infinite;
}

.sanye-loading-leaf {
  position: absolute;
  z-index: 3;
  right: 7%;
  bottom: 8%;
  width: 11%;
  height: 7%;
  border-radius: 100% 0 100% 0;
  background: #a85463;
  transform: rotate(-22deg);
}

.sanye-loading-mark.is-compact .sanye-loading-portrait {
  width: calc(var(--sanye-loading-size) * .72);
  height: calc(var(--sanye-loading-size) * .72);
}

@keyframes sanye-loading-spin {
  to { transform: rotate(360deg); }
}

@keyframes sanye-loading-breathe {
  0%, 100% { opacity: .34; transform: scale(.9); }
  50% { opacity: .92; transform: scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .sanye-loading-orbit,
  .sanye-loading-halo {
    animation: none;
  }
}
</style>
