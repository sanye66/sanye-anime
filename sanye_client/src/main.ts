import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import './styles.css'

const app = createApp(App)
type FrontendError = { type: string; message: string; stack?: string; url?: string; detail?: string }
function reportError(payload: FrontendError): void {
  void import('./api/system').then(({ reportFrontendError }) => reportFrontendError(payload)).catch(() => {})
}

app.config.errorHandler = (err, _instance, info) => {
  console.error('[sanye] vue error:', err)
  reportError({ type: 'vue-error', message: String(err), detail: info })
}

window.addEventListener('unhandledrejection', (event) => {
  reportError({ type: 'unhandledrejection', message: String(event.reason) })
})

app.use(createPinia()).use(router)
// 首次导航完成后再挂载，避免标题、导航高亮和页面内容短暂指向不同路由。
void router.isReady().then(() => app.mount('#app'))

const monitor = () => void import('./monitor/webVitals').then(({ initWebVitals }) => initWebVitals()).catch(() => {})
const requestIdle = window.requestIdleCallback
if (typeof requestIdle === 'function') requestIdle.call(window, monitor, { timeout: 2_000 })
else setTimeout(monitor, 300)
