import { ApiError, http } from './http'
import type { AnimeCard, PageResult } from './types'
import { getAccessToken, getDeviceId } from '@/auth/session'

export interface FavoriteItem {
  anime: AnimeCard
  createdAt: string
}

export interface HistoryItem {
  anime: AnimeCard
  lastViewAt: string
}

export interface ContinueWatchingItem {
  animeId: number
  episodeId: number
  episodeTitle?: string
  positionSeconds: number
  durationSeconds: number
  completed: boolean
  updatedAt: string
  revision?: number
}

export class ProgressSyncUnavailable extends Error {
  constructor() {
    super('当前服务版本不支持观看进度同步')
  }
}

export function isProgressConflict(error: unknown): boolean {
  return error instanceof ApiError && error.code === 409
}

function checkProgressEndpoint(error: unknown): never {
  if (error instanceof ApiError && (error.code === 404 || error.code === 405)) throw new ProgressSyncUnavailable()
  throw error
}

function requireProgressRevision(item: ContinueWatchingItem | undefined): number {
  if (typeof item?.revision !== 'number' || !Number.isSafeInteger(item.revision) || item.revision <= 0) {
    throw new ProgressSyncUnavailable()
  }
  return item.revision
}

/** 每个播放会话单独持有已读取的版本，写入队列只能使用该基线及自己的保存回包。 */
function openContinueWatching(animeId: number, episodeId: number) {
  const session = getAccessToken()
  const device = getDeviceId()
  const path = `/users/me/continue-watching/${animeId}/${episodeId}`
  const isCurrentOwner = () => getAccessToken() === session && getDeviceId() === device
  const requireCurrentOwner = () => {
    if (!isCurrentOwner()) throw new DOMException('观看归属已改变，已取消旧进度同步', 'AbortError')
  }
  let revision: number | undefined
  let blocked: unknown
  let pending: Promise<ContinueWatchingItem> | undefined

  return {
    isCurrentOwner,
    async read(): Promise<ContinueWatchingItem | null> {
      await pending?.catch(() => undefined)
      requireCurrentOwner()
      const current = await http.get<ContinueWatchingItem | null>(path).catch(checkProgressEndpoint)
      requireCurrentOwner()
      revision = current === null ? 0 : requireProgressRevision(current)
      blocked = undefined
      return current
    },
    save(item: Omit<ContinueWatchingItem, 'animeId' | 'episodeId' | 'updatedAt' | 'revision'>) {
      // 串行保存，避免迟到的旧请求覆盖新位置（包括回拖到零）。
      const operation = (pending ? pending.catch(() => undefined) : Promise.resolve()).then(async () => {
        requireCurrentOwner()
        if (blocked) throw blocked
        if (revision === undefined) throw new ProgressSyncUnavailable()
        try {
          const saved = await http.put<ContinueWatchingItem>(path, {
            ...item, animeId, episodeId, revision,
          }).catch(checkProgressEndpoint)
          requireCurrentOwner()
          revision = requireProgressRevision(saved)
          return saved
        } catch (error) {
          if (isProgressConflict(error) || error instanceof ProgressSyncUnavailable) blocked = error
          throw error
        }
      }).finally(() => {
        if (pending === operation) pending = undefined
      })
      pending = operation
      return operation
    },
  }
}

async function continueWatching(limit = 20) {
  const payload = await http.get<ContinueWatchingItem[] | { items?: ContinueWatchingItem[] } | null>(
    `/users/me/continue-watching?limit=${limit}`,
  )
  // 服务端当前返回数组；兼容网关包装为 { items } 或旧版本无数据时返回 null。
  return Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : []
}

export const favoriteApi = {
  // 收藏与历史接口统一使用当前登录用户或设备归属。
  /** 查询收藏分页。 */
  list: (page = 1, size = 20) =>
    http.get<PageResult<FavoriteItem>>(`/users/me/favorites?page=${page}&size=${size}`),
  /** 查询作品收藏状态。 */
  status: (animeId: string | number) =>
    http.get<{ favorite: boolean }>(`/users/me/favorites/${animeId}/status`),
  /** 添加收藏。 */
  add: (animeId: string | number) => http.post<void>(`/users/me/favorites/${animeId}`),
  /** 删除收藏。 */
  remove: (animeId: string | number) => http.delete<void>(`/users/me/favorites/${animeId}`),
  /** 查询观看历史分页。 */
  history: (page = 1, size = 20) =>
    http.get<PageResult<HistoryItem>>(`/users/me/history?page=${page}&size=${size}`),
  /** 记录作品观看历史。 */
  recordView: (animeId: string | number) => http.post<void>(`/users/me/history/${animeId}`),
  /** 删除指定作品的浏览记录。 */
  removeHistory: (animeId: string | number) => http.delete<void>(`/users/me/history/${animeId}`),
  /** 清空当前归属人的浏览记录。 */
  clearHistory: () => http.delete<void>('/users/me/history'),
  continueWatching,
  openContinueWatching,
}
