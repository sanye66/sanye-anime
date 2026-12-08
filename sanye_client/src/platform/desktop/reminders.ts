interface ReminderItem {
  id: string
  title: string
  body: string
  triggerAt: number
}

function bridge() { return window.sanyeDesktop?.reminders }

export function desktopRemindersAvailable() { return Boolean(bridge()) }

export const desktopReminders = {
  async capabilities() {
    const value = bridge()
    if (!value) return { supported: false }
    return value.capabilities()
  },
  async schedule(item: ReminderItem) {
    const value = bridge()
    if (!value) return false
    return (await value.schedule(item)).accepted
  },
  async cancel(id: string) {
    await bridge()?.cancel(id)
  },
}
