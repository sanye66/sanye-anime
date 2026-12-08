const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, 'runtime')
const seedFile = path.join(root, 'seed.sql')
const manifestFile = path.join(root, 'seed-manifest.json')
const prepared = fs.existsSync(seedFile) && fs.existsSync(manifestFile)

/**
 * 固定种子引用的站内资源必须随包分发。
 *
 * 历史缺陷：`seed.sql` 引用了 5 张 `/admin-profile/...` 封面，包内只复制了 4 张，
 * 客户端请求缺失的那张得到 404 后只能回退占位图（《你的名字》封面就是这么丢的）。
 * 该门禁同时检查「引用的文件存在」和「manifest 已登记且摘要一致」两个方向。
 */
function referencedAssets() {
  const seed = fs.readFileSync(seedFile, 'utf8')
  return [...new Set([...seed.matchAll(/\/admin-profile\/[A-Za-z0-9_./-]+/g)].map(match => match[0]))]
}

function fixedCatalogRows() {
  const seed = fs.readFileSync(seedFile, 'utf8')
  const match = seed.match(/insert into sanye_anime\.sanye_anime select \* from json_populate_recordset\(null::sanye_anime\.sanye_anime, '(.+)'\) on conflict \(id\) do nothing;/)
  assert.ok(match, '固定种子缺少作品目录写入语句')
  return JSON.parse(match[1].replaceAll("''", "'"))
}

test('seed references only bundled covers and the manifest matches the files on disk', { skip: !prepared }, () => {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  assert.equal(manifest.version, 1)
  const listed = new Set(manifest.files.map(entry => entry.path))

  const referenced = referencedAssets()
  assert.ok(referenced.length > 0, '固定种子必须引用随包封面')
  for (const asset of referenced) {
    const relative = `client/${asset.replace(/^\//, '')}`
    assert.ok(fs.existsSync(path.join(root, 'client', asset.replace(/^\//, ''))),
      `固定种子引用的封面没有随包分发：${asset}`)
    assert.ok(listed.has(relative), `固定种子引用的封面没有登记到 seed-manifest.json：${relative}`)
  }

  for (const entry of manifest.files) {
    const file = path.join(root, entry.path)
    assert.ok(fs.existsSync(file), `seed-manifest.json 登记的文件缺失：${entry.path}`)
    const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    assert.equal(digest, entry.sha256, `固定种子文件摘要不一致：${entry.path}`)
  }
})

test('fixed catalog contains the structured facts required by the current schema', { skip: !prepared }, () => {
  const expected = new Map([
    [127, { year: 2016, broadcastYear: 2016, broadcastQuarter: 3 }],
    [128, { year: 2026, broadcastYear: 2026, broadcastQuarter: null }],
    [133, { year: 2021, broadcastYear: 2021, broadcastQuarter: 1 }],
    [135, { year: 2024, broadcastYear: 2024, broadcastQuarter: 2 }],
    [136, { year: 2023, broadcastYear: 2023, broadcastQuarter: 3 }],
    [137, { year: 2022, broadcastYear: 2022, broadcastQuarter: 1 }],
  ])
  const rows = fixedCatalogRows()
  assert.equal(rows.length, expected.size)
  for (const row of rows) {
    const facts = expected.get(row.id)
    assert.ok(facts, `固定种子包含未登记作品：${row.id}`)
    assert.equal(row.language, 'ja', `作品 ${row.id} 缺少原始语言`)
    assert.equal(row.year, facts.year, `作品 ${row.id} 年份与迁移基线不一致`)
    assert.equal(row.broadcast_year, facts.broadcastYear, `作品 ${row.id} 播出年份与迁移基线不一致`)
    assert.equal(row.broadcast_quarter, facts.broadcastQuarter, `作品 ${row.id} 播出季度与迁移基线不一致`)
  }
})
