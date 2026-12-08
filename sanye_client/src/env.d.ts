/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_GATEWAY_URL?: string
  readonly VITE_CAS_LOGIN_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

interface Window {
  sanyeDesktop?: {
    dlna: {
      discover(): Promise<Array<{ id: string; name: string; model: string }>>
      cast(options: { id: string; url: string; mimeType: string; title: string }): Promise<string>
      stop(id: string): Promise<void>
    }
    openExternal(url: string): Promise<{ status: 'handed-off'; message: string }>
    reminders: {
      capabilities(): Promise<{ supported: boolean }>
      schedule(item: { id: string; title: string; body: string; triggerAt: number }): Promise<{ accepted: boolean }>
      cancel(id: string): Promise<void>
    }
    mediaHeaders: {
      set(url: string, headers: Record<string, string>): Promise<{ origin: string; headers: Record<string, string> }>
      clear(origin: string): Promise<void>
    }
  }
}
