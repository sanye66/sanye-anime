export interface DesktopDlnaDevice {
  id: string
  name: string
  model: string
}

interface DesktopBridge {
  dlna: {
    discover(): Promise<DesktopDlnaDevice[]>
    cast(options: { id: string; url: string; mimeType: string; title: string }): Promise<string>
    stop(id: string): Promise<void>
  }
  openExternal(url: string): Promise<{ status: 'handed-off'; message: string }>
}

function bridge(): DesktopBridge | undefined {
  return window.sanyeDesktop
}

export function desktopDlnaAvailable() {
  return Boolean(bridge()?.dlna)
}

export async function discoverDesktopDlna() {
  const value = bridge()
  if (!value?.dlna) throw new Error('当前运行环境不支持局域网投屏')
  return value.dlna.discover()
}

export async function castDesktopDlna(device: DesktopDlnaDevice, url: string, mimeType: string, title: string) {
  const value = bridge()
  if (!value?.dlna) throw new Error('当前运行环境不支持局域网投屏')
  return value.dlna.cast({ id: device.id, url, mimeType, title })
}

export async function stopDesktopDlna(id: string) {
  const value = bridge()
  if (!value?.dlna) return
  await value.dlna.stop(id)
}

export async function openWithSystem(url: string) {
  const value = bridge()
  if (!value?.openExternal) throw new Error('请在桌面应用中使用系统外部打开')
  return value.openExternal(url)
}
