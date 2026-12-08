import { http } from './http'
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

const progressWrites = new Map<string, Promise<ContinueWatchingItem>>()
const progressRevisions = new Map<string, number>()
const progressConflicts = new Map<string, unknown>()
function progressKey(session: string | null, device: string, animeId: number, episodeId: number) {
  return `${session || device}:${animeId}:${episodeId}`
}
function saveContinueWatching(item: Omit<ContinueWatchingItem, 'updatedAt'>) {
  const session = getAccessToken(), device = getDeviceId()
  const key = progressKey(session, device, item.animeId, item.episodeId)
  // 同集较早的请求必须先完成，避免归零／回拖后迟到的旧请求覆盖新位置。
  const previous = progressWrites.get(key)
  const operation = (previous ? previous.catch(() => undefined) : Promise.resolve())
    .then(async () => {
      if (getAccessToken() !== session || getDeviceId() !== device) throw new DOMException('观看归属已改变，已取消旧进度写入', 'AbortError')
      if (progressConflicts.has(key)) throw progressConflicts.get(key)
      if (!progressRevisions.has(key) && item.revision === undefined) {
        const current = await http.get<ContinueWatchingItem | null>(`/users/me/continue-watching/${item.animeId}/${item.episodeId}`)
        if (getAccessToken() !== session || getDeviceId() !== device) throw new DOMException('观看归属已改变，已取消旧进度写入', 'AbortError')
        progressRevisions.set(key, current?.revision ?? 0)
      }
      try {
        const saved = await http.put<ContinueWatchingItem>('/users/me/continue-watching', {
          ...item, revision: progressRevisions.get(key) ?? item.revision ?? 0,
        })
        if (saved.revision !== undefined && getAccessToken() === session && getDeviceId() === device) {
          progressRevisions.set(key, saved.revision)
        }
        return saved
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 409) progressConflicts.set(key, error)
        throw error
      }
    })
    .finally(() => { if (progressWrites.get(key) === operation) progressWrites.delete(key) })
  progressWrites.set(key, operation)
  return operation
}

async function continueWatching(limit = 20) {
  const session = getAccessToken(), device = getDeviceId()
  const payload = await http.get<ContinueWatchingItem[] | { items?: ContinueWatchingItem[] } | null>(
    `/users/me/continue-watching?limit=${limit}`,
  )
  // 服务端当前返回数组；兼容网关包装为 { items } 或旧版本无数据时返回 null。
  const items = Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : []
  if (getAccessToken() === session && getDeviceId() === device) {
    for (const item of items) {
      const key = progressKey(session, device, item.animeId, item.episodeId)
      if (item.revision !== undefined && !progressRevisions.has(key)) progressRevisions.set(key, item.revision)
    }
  }
  return items
}

async function reloadContinueWatching(animeId: number, episodeId: number): Promise<ContinueWatchingItem | null> {
  const session = getAccessToken(), device = getDeviceId()
  const key = progressKey(session, device, animeId, episodeId)
  await progressWrites.get(key)?.catch(() => undefined)
  if (getAccessToken() !== session || getDeviceId() !== device) throw new DOMException('观看归属已改变，已取消旧进度读取', 'AbortError')
  const current = await http.get<ContinueWatchingItem | null>(`/users/me/continue-watching/${animeId}/${episodeId}`)
  if (getAccessToken() !== session || getDeviceId() !== device) throw new DOMException('观看归属已改变，已取消旧进度读取', 'AbortError')
  progressRevisions.set(key, current?.revision ?? 0)
  progressConflicts.delete(key)
  return current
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
  continueWatching,
  reloadContinueWatching,
  saveContinueWatching,
}
