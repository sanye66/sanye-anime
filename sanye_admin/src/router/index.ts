import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

type RouteLoader = () => Promise<unknown>

const routeLoaders: Record<string, RouteLoader> = {
  login: () => import('@/views/loginView.vue'),
  dashboard: () => import('@/views/dashboardView.vue'),
  content: () => import('@/views/contentView.vue'),
  officialContent: () => import('@/views/officialContentView.vue'),
  feedback: () => import('@/views/feedbackView.vue'),
  jobs: () => import('@/views/jobsView.vue'),
  jobLogs: () => import('@/views/jobLogsView.vue'),
  users: () => import('@/views/userManagementView.vue'),
  audit: () => import('@/views/auditView.vue'),
  roles: () => import('@/views/roleView.vue'),
  menus: () => import('@/views/menuView.vue'),
}
const prefetchedRoutes = new Set<string>()

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/login', name: 'login', meta: { title: '登录', public: true }, component: routeLoaders.login },
    { path: '/dashboard', name: 'dashboard', meta: { title: '仪表盘', auth: true }, component: routeLoaders.dashboard },
    { path: '/content', name: 'content', meta: { title: '内容管理', auth: true, permission: 'anime:content:list' }, component: routeLoaders.content },
    { path: '/official-content', name: 'officialContent', meta: { title: '官网正文', auth: true, permission: 'legal:content:list' }, component: routeLoaders.officialContent },
    { path: '/feedback', name: 'feedback', meta: { title: '用户反馈', auth: true, permission: 'feedback:list' }, component: routeLoaders.feedback },
    { path: '/jobs', name: 'jobs', meta: { title: '任务管理', auth: true, permission: 'monitor:job:list' }, component: routeLoaders.jobs },
    { path: '/jobs/logs', name: 'jobLogs', meta: { title: '任务日志', auth: true, permission: 'monitor:job:list' }, component: routeLoaders.jobLogs },
    { path: '/users', name: 'users', meta: { title: '用户管理', auth: true, permission: 'system:user:list' }, component: routeLoaders.users },
    { path: '/audit', name: 'audit', meta: { title: '权限与审计', auth: true, permission: 'monitor:operlog:list' }, component: routeLoaders.audit },
    { path: '/roles', name: 'roles', meta: { title: '角色管理', auth: true, permission: 'system:role:list' }, component: routeLoaders.roles },
    { path: '/menus', name: 'menus', meta: { title: '菜单管理', auth: true, permission: 'system:menu:list' }, component: routeLoaders.menus },
  ],
})

/** 按目标路由的权限要求同时控制菜单可见性与页面访问。 */
export function canAccessRoute(to: string): boolean {
  const permission = router.resolve(to).meta.permission
  return typeof permission !== 'string' || useAuthStore().hasPerm(permission)
}

/** 在用户表达导航意图时预取目标页面代码。 */
export function prefetchRoute(to: string): void {
  const resolved = router.resolve(to)
  const name = typeof resolved.name === 'string' ? resolved.name : ''
  const loader = routeLoaders[name]
  if (loader && !prefetchedRoutes.has(name)) {
    prefetchedRoutes.add(name)
    void loader()
  }
}

// 路由守卫先恢复管理员信息，再按页面权限拦截未授权访问。
router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (auth.loggedIn && auth.permissions.length === 0) {
    await auth.loadUser()
  }
  if (to.meta.auth === true && !auth.loggedIn) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
  if (!canAccessRoute(to.path)) {
    return { path: '/dashboard' }
  }
  if (to.path === '/login' && auth.loggedIn) {
    return { path: '/dashboard' }
  }
  document.title = to.meta.title ? `${to.meta.title} · sanye_anime 管理平台` : 'sanye_anime 管理平台'
  return true
})

export default router
