export type RouteLoader = () => Promise<unknown>

export interface RoutePrefetchController {
  prefetch(to: string): void
  isPending(name: string): boolean
}

/** 为路由分块建立去重、成功复用和失败可重试的预取状态机。 */
export function createRoutePrefetchController(
  loaders: Record<string, RouteLoader>,
  resolveName: (to: string) => string,
): RoutePrefetchController {
  const requests = new Map<string, Promise<unknown>>()

  return {
    prefetch(to) {
      const name = resolveName(to)
      const loader = loaders[name]
      if (!name || !loader || requests.has(name)) return
      const request = Promise.resolve().then(loader)
      requests.set(name, request)
      void request.catch(() => {
        // 失败不会缓存为成功；下一次悬停或聚焦可重新请求分块。
        if (requests.get(name) === request) requests.delete(name)
      })
    },
    isPending(name) {
      return requests.has(name)
    },
  }
}
