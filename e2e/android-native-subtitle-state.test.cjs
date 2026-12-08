const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const activity = fs.readFileSync(path.resolve(__dirname, '../sanye_android/android/app/src/main/java/com/sanye/sanye_anime/SanyeMediaPlayerActivity.java'), 'utf8')
const between = (start, end) => activity.slice(activity.indexOf(start), activity.indexOf(end, activity.indexOf(start)))

test('原生播放工具不再提供字幕与外部播放器入口', () => {
  const tools = between('private void tools()', 'private void enhancement()')
  assert.doesNotMatch(tools, /字幕轨|导入 SRT|字幕时间偏移|用外部播放器打开/)
  assert.doesNotMatch(activity, /private void externalPlayback\(/)
  assert.match(tools, /"播放速度", "音轨", "睡眠定时"/)
})

test('原生播放器统一关闭文本轨，避免内嵌字幕在画面上重新出现', () => {
  const reset = between('private TrackSelectionParameters resetTrackSelection', 'private void loadTrackPreferences')
  assert.match(reset, /setTrackTypeDisabled\(C\.TRACK_TYPE_TEXT, true\)/)
  const prepare = between('private void prepare(', 'private void emit(')
  assert.match(prepare, /setTrackTypeDisabled\(C\.TRACK_TYPE_TEXT, true\)/)
  assert.match(prepare, /restoreTrackPreferences\(\)/)
  assert.doesNotMatch(prepare, /setSubtitleConfigurations/)
  const restore = between('private void restoreTrackPreferences()', 'private void prepare(')
  assert.match(restore, /setTrackTypeDisabled\(C\.TRACK_TYPE_TEXT, true\)/)
})
