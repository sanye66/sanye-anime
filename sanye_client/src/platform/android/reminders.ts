import { Capacitor, registerPlugin } from '@capacitor/core'

interface ReminderBridge {
  capabilities(): Promise<{ supported: boolean; permission: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'limited' }>
  requestPermission(): Promise<{ granted: boolean }>
  schedule(options: { id: string; title: string; body: string; triggerAt: number }): Promise<{ accepted: boolean }>
  cancel(options: { id: string }): Promise<void>
}

const bridge = registerPlugin<ReminderBridge>('SanyeReminder')
export function remindersAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SanyeReminder')
}

export const androidReminders = {
  async requestPermission() {
    if (!remindersAvailable()) return false
    const capability = await bridge.capabilities()
    if (!capability.supported) return false
    if (capability.permission === 'granted') return true
    return (await bridge.requestPermission()).granted
  },
  async schedule(id: string, title: string, body: string, triggerAt: number) {
    if (!remindersAvailable()) return false
    return (await bridge.schedule({ id, title, body, triggerAt })).accepted
  },
  async cancel(id: string) {
    if (remindersAvailable()) await bridge.cancel({ id })
  },
}
