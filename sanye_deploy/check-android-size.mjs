import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const MIB = 1024 * 1024
export const ANDROID_SIZE_BUDGETS = {
  debugBytes: 36 * MIB,
  releaseBytes: 8 * MIB,
  assetsBytes: 48 * MIB,
  // 当前 debug 构建含调试符号与未优化 DEX，实测约 18 MiB；门禁防止继续无界增长。
  dexBytes: 24 * MIB,
  nativeLibBytes: 16 * MIB,
}

function argument(name, fallback = '') {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] ?? fallback : fallback
}

export function parseZipEntries(buffer) {
  let eocd = -1
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 65_557); index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) { eocd = index; break }
  }
  if (eocd < 0) throw new Error('APK 缺少 ZIP 中央目录')
  const count = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  const entries = []
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('APK ZIP 中央目录损坏')
    const compressed = buffer.readUInt32LE(offset + 20)
    const size = buffer.readUInt32LE(offset + 24)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    entries.push({ name, size, compressed })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function safeRelative(path) {
  const value = relative(process.cwd(), resolve(path)).replaceAll('\\', '/')
  return value.startsWith('../') ? resolve(path) : value
}

function inspect(kind, path, maximum) {
  const buffer = readFileSync(path)
  const entries = parseZipEntries(buffer)
  const totals = { dex: 0, assets: 0, nativeLibs: 0, resources: 0 }
  for (const entry of entries) {
    if (/^classes\d*\.dex$/.test(entry.name)) totals.dex += entry.size
    else if (entry.name.startsWith('assets/')) totals.assets += entry.size
    else if (entry.name.startsWith('lib/')) totals.nativeLibs += entry.size
    else if (entry.name.startsWith('res/') || entry.name === 'resources.arsc') totals.resources += entry.size
  }
  return {
    kind,
    path: safeRelative(path),
    bytes: buffer.length,
    sha256: createHash('sha256').update(buffer).digest('hex').toUpperCase(),
    entries: entries.length,
    totals,
    budgetBytes: maximum,
    withinBudget: buffer.length <= maximum && totals.assets <= ANDROID_SIZE_BUDGETS.assetsBytes
      && totals.dex <= ANDROID_SIZE_BUDGETS.dexBytes && totals.nativeLibs <= ANDROID_SIZE_BUDGETS.nativeLibBytes,
  }
}

function sourceCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function main() {
  const requireFiles = process.argv.includes('--require')
  const debugPath = resolve(argument('--debug', 'sanye_android/android/app/build/outputs/apk/debug/app-debug.apk'))
  const releasePath = resolve(argument('--release', 'sanye_android/android/app/build/outputs/apk/release/app-release-unsigned.apk'))
  const reportPath = resolve(argument('--report', 'sanye_deploy/.local/android-size-report.json'))
  const files = [
    ['debug', debugPath, ANDROID_SIZE_BUDGETS.debugBytes],
    ['release', releasePath, ANDROID_SIZE_BUDGETS.releaseBytes],
  ]
  const missing = files.filter(([, path]) => !existsSync(path)).map(([, path]) => safeRelative(path))
  if (requireFiles && missing.length) {
    throw new Error(`安卓产物缺失：${missing.join(', ')}`)
  }
  const artifacts = files.filter(([, path]) => existsSync(path)).map(([kind, path, budget]) => inspect(kind, path, budget))
  if (!artifacts.length) {
    console.log('安卓产物体积门禁：当前目录没有 APK，构建步骤后需加 --require 强制执行。')
    return
  }
  const report = { format: 'sanye-android-size-report', version: 1, createdAt: new Date().toISOString(), sourceCommit: sourceCommit(), budgets: ANDROID_SIZE_BUDGETS, artifacts, missing }
  mkdirSync(dirname(reportPath), { recursive: true })
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
  for (const artifact of artifacts) {
    console.log(`${artifact.kind}: ${(artifact.bytes / MIB).toFixed(2)} MiB，assets ${(artifact.totals.assets / MIB).toFixed(2)} MiB，DEX ${(artifact.totals.dex / MIB).toFixed(2)} MiB，原生库 ${(artifact.totals.nativeLibs / MIB).toFixed(2)} MiB`)
  }
  const exceeded = artifacts.filter(artifact => !artifact.withinBudget)
  if (exceeded.length) throw new Error(`安卓产物超出体积预算：${exceeded.map(item => item.kind).join(', ')}`)
  console.log(`安卓产物体积门禁通过，报告：${safeRelative(reportPath)}`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main()
