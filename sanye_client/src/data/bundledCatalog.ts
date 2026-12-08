/**
 * PC 与安卓共用的随包作品与已核验线路。
 *
 * 数据源仍由桌面 seed 生成；这里只统一读取入口，避免两个客户端各自维护一份
 * 线路清单而在无后台时出现“同一部作品安卓能看、PC 只剩空详情”的差异。
 */
export {
  catalogSnapshot,
  catalogSnapshotAsOf,
  type CatalogSnapshotItem,
  type CatalogSnapshotLine,
} from '@/platform/android/catalogSnapshot'
