import { computed, nextTick, ref, type Ref } from 'vue'

export type PlayerChromeMenu = 'quality' | 'fps' | 'episodes' | 'volume' | 'tracks'

interface PlayerChromeOptions {
  stageFullscreen: Readonly<Ref<boolean>>
  playing: Readonly<Ref<boolean>>
  playerError: Readonly<Ref<string>>
  onQualityMenuOpen?: () => void
}

const focusableSelector = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function visibleFocusables(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>(focusableSelector)]
    .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
}

export function usePlayerChrome(options: PlayerChromeOptions) {
  const chromeMenu = ref<PlayerChromeMenu | null>(null)
  const chromeVisible = ref(true)
  const controlsBar = ref<HTMLDivElement | null>(null)
  const playerMenu = ref<HTMLElement | null>(null)
  const menuAnchorRight = ref<number | null>(null)
  const menuAnchorStyle = computed(() => (menuAnchorRight.value === null
    ? undefined
    : { marginRight: `${menuAnchorRight.value}px` }))
  let chromeTimer: number | undefined
  let menuTrigger: HTMLElement | null = null

  function clearChromeTimer() {
    if (chromeTimer !== undefined) window.clearTimeout(chromeTimer)
    chromeTimer = undefined
  }

  function scheduleChromeHide() {
    clearChromeTimer()
    if (!options.stageFullscreen.value || !options.playing.value || options.playerError.value || chromeMenu.value) return
    chromeTimer = window.setTimeout(() => {
      chromeTimer = undefined
      // 键盘焦点离开控件后，由 focusout 重新安排自动隐藏。
      if (!controlsBar.value?.querySelector(':focus-visible')) chromeVisible.value = false
    }, 3200)
  }

  function showChrome() {
    chromeVisible.value = true
    scheduleChromeHide()
  }

  function focusPlayerMenu() {
    const menu = playerMenu.value
    if (!menu) return
    if (menu instanceof HTMLDialogElement && !menu.open) menu.showModal()
    ;(visibleFocusables(menu)[0] ?? menu).focus()
  }

  function closeChromeMenu(restoreFocus = false) {
    const menu = chromeMenu.value
    const trigger = menuTrigger
    chromeMenu.value = null
    menuTrigger = null
    if (playerMenu.value instanceof HTMLDialogElement) playerMenu.value.close()
    showChrome()
    if (restoreFocus) void nextTick(() => {
      window.setTimeout(() => {
        const currentTrigger = menu
          ? document.querySelector<HTMLElement>(`.android-player-controls [data-chrome-menu="${menu}"]`)
          : trigger
        if (currentTrigger?.isConnected) currentTrigger.focus()
      }, 0)
    })
  }

  function onPlayerMenuKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeChromeMenu(true)
      return
    }
    if (event.key !== 'Tab' || !playerMenu.value) return
    const focusable = visibleFocusables(playerMenu.value)
    if (!focusable.length) {
      event.preventDefault()
      playerMenu.value.focus()
      return
    }
    const first = focusable[0]!
    const last = focusable.at(-1)!
    if (event.shiftKey && (document.activeElement === first || document.activeElement === playerMenu.value)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === playerMenu.value)) {
      event.preventDefault()
      first.focus()
    }
  }

  function togglePlayerChrome() {
    if (chromeVisible.value) {
      clearChromeTimer()
      chromeVisible.value = false
    } else {
      showChrome()
    }
  }

  function toggleChromeMenu(menu: PlayerChromeMenu, event?: MouseEvent) {
    const next = chromeMenu.value === menu ? null : menu
    if (!next) {
      closeChromeMenu(true)
      return
    }
    const button = (event?.currentTarget as HTMLElement | null) ?? null
    menuTrigger = button
    chromeMenu.value = next
    if (next === 'quality') options.onQualityMenuOpen?.()
    chromeVisible.value = true
    clearChromeTimer()
    const bar = controlsBar.value
    if (next === 'episodes' || !button || !bar) menuAnchorRight.value = null
    else {
      const barBox = bar.getBoundingClientRect()
      const paddingRight = Number.parseFloat(window.getComputedStyle(bar).paddingRight) || 0
      menuAnchorRight.value = Math.max(0, Math.round(barBox.right - paddingRight - button.getBoundingClientRect().right))
    }
    void nextTick(focusPlayerMenu)
  }

  return {
    chromeMenu,
    chromeVisible,
    controlsBar,
    playerMenu,
    menuAnchorStyle,
    clearChromeTimer,
    scheduleChromeHide,
    showChrome,
    closeChromeMenu,
    onPlayerMenuKeydown,
    togglePlayerChrome,
    toggleChromeMenu,
  }
}
