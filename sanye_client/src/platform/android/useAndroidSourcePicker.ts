import { computed, nextTick, ref } from 'vue'
import {
  refreshSubscription,
  selectSubscription,
  subscriptionChoices,
  subscriptionNeedsRefresh,
  subscriptionState,
} from '../../subscriptions'

const focusableSelector = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useAndroidSourcePicker() {
  const sourcePicker = ref<HTMLDialogElement>()
  const pickingSource = ref('')
  const pickerError = ref('')
  const availableSourceChoices = computed(subscriptionChoices)
  let pickerIntent = 0
  let opener: HTMLElement | null = null

  function focusFirst() {
    sourcePicker.value?.querySelector<HTMLElement>(focusableSelector)?.focus()
  }

  function trapFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !sourcePicker.value?.open) return
    const focusable = [...sourcePicker.value.querySelectorAll<HTMLElement>(focusableSelector)]
      .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
    if (!focusable.length) {
      event.preventDefault()
      sourcePicker.value.focus()
      return
    }
    const first = focusable[0]!
    const last = focusable.at(-1)!
    if (event.shiftKey && (document.activeElement === first || document.activeElement === sourcePicker.value)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === sourcePicker.value)) {
      event.preventDefault()
      first.focus()
    }
  }

  function dismiss() {
    pickerIntent++
    pickingSource.value = ''
    sourcePicker.value?.close()
    void nextTick(() => {
      if (opener?.isConnected) opener.focus()
      opener = null
    })
  }

  async function choose(url: string, sourceIndex?: number) {
    pickingSource.value = url || 'builtin'
    pickerError.value = ''
    const intent = ++pickerIntent
    try {
      if (intent !== pickerIntent) return
      selectSubscription(url, sourceIndex)
      dismiss()
      const chosen = subscriptionState.value.items.find(item => item.url === url)
      if (chosen && subscriptionNeedsRefresh(chosen)) void refreshSubscription(url).catch(() => {})
    } catch {
      if (intent === pickerIntent) pickerError.value = '读取失败，请重试。当前来源未改变。'
    } finally {
      if (intent === pickerIntent) pickingSource.value = ''
    }
  }

  function show() {
    pickerError.value = ''
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    sourcePicker.value?.showModal()
    void nextTick(focusFirst)
    for (const item of subscriptionState.value.items) {
      if (subscriptionNeedsRefresh(item)) void refreshSubscription(item.url).catch(() => {})
    }
  }

  return {
    sourcePicker,
    pickingSource,
    pickerError,
    availableSourceChoices,
    showSourcePicker: show,
    dismissSourcePicker: dismiss,
    trapSourcePickerFocus: trapFocus,
    chooseSubscription: choose,
  }
}
