const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')

test('安卓提醒覆盖通知权限、重启、校时、时区和应用更新', () => {
  const manifest = read('sanye_android/android/app/src/main/AndroidManifest.xml')
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/)
  assert.match(manifest, /android\.permission\.RECEIVE_BOOT_COMPLETED/)
  for (const action of ['BOOT_COMPLETED', 'TIME_SET', 'TIMEZONE_CHANGED', 'MY_PACKAGE_REPLACED']) {
    assert.match(manifest, new RegExp(`android\\.intent\\.action\\.${action}`))
  }
})

test('旧闹钟必须复核当前状态，取消先持久化再释放平台资源', () => {
  const receiver = read('sanye_android/android/app/src/main/java/com/sanye/sanye_anime/SanyeReminderReceiver.java')
  const plugin = read('sanye_android/android/app/src/main/java/com/sanye/sanye_anime/SanyeReminderPlugin.java')
  assert.ok(receiver.indexOf('findCurrent') < receiver.indexOf('manager.notify'))
  assert.match(receiver, /FLAG_NO_CREATE/)
  assert.ok(plugin.indexOf('putString(SanyeReminderReceiver.ITEMS, next.toString()).commit()') < plugin.indexOf('SanyeReminderReceiver.cancel'))
  assert.ok(plugin.indexOf('putString(SanyeReminderReceiver.ITEMS, next.toString()).commit()') < plugin.indexOf('SanyeReminderReceiver.schedule'))
})

test('权限拒绝和取消失败都保留可重试或日历降级入口', () => {
  const app = read('sanye_client/src/platform/android/androidApp.vue')
  assert.match(app, /未获得通知权限，标记已保存但不会发送系统提醒/)
  assert.match(app, /系统提醒取消失败/)
  assert.match(app, /保存提醒日历/)
})
