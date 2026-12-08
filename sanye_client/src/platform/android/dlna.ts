import { Capacitor, registerPlugin } from '@capacitor/core'

export interface DlnaDevice {
  id: string
  name: string
  model: string
}

interface DlnaBridge {
  discover(): Promise<{ devices: DlnaDevice[] }>
  cast(options: { id: string; url: string; mimeType: string; title: string }): Promise<{ accepted: boolean; device: string }>
  stop(options: { id: string }): Promise<void>
}

const bridge = registerPlugin<DlnaBridge>('SanyeDlna')
const timeout = <T>(operation: Promise<T>, milliseconds: number) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('局域网操作超时，请重试')), milliseconds)
  operation.then(resolve, reject).finally(() => clearTimeout(timer))
})

export function dlnaAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SanyeDlna')
}

export const androidDlna = {
  async discover() {
    if (!dlnaAvailable()) throw new Error('投屏仅在已安装的安卓应用中可用')
    return (await timeout(bridge.discover(), 8_000)).devices
  },
  async cast(device: DlnaDevice, url: string, mimeType: string, title: string) {
    if (!dlnaAvailable()) throw new Error('投屏仅在已安装的安卓应用中可用')
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) throw new Error('仅支持投送公开 HTTPS 媒体地址')
    return timeout(bridge.cast({ id: device.id, url, mimeType, title }), 12_000)
  },
  async stop(device: DlnaDevice) {
    if (!dlnaAvailable()) return
    await timeout(bridge.stop({ id: device.id }), 8_000)
  },
}
