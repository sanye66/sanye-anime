import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const root = process.cwd()
const testDirectory = join(root, 'e2e')
const workflow = readFileSync(join(root, '.github/workflows/android-check.yml'), 'utf8')
const manifest = JSON.parse(readFileSync(join(root, 'sanye_deploy/android-manual-tests.json'), 'utf8'))
const manual = new Set(Object.keys(manifest.tests ?? {}))
const tests = readdirSync(testDirectory)
  .filter(name => /^android-.*\.test\.(?:cjs|mjs)$/.test(name))
  .sort()

const missingCi = []
const staleManual = []
for (const name of tests) {
  if (manual.has(name)) {
    if (workflow.includes(name)) staleManual.push(name)
    continue
  }
  if (!workflow.includes(name)) missingCi.push(name)
}
for (const name of manual) if (!tests.includes(name)) staleManual.push(name)

if (missingCi.length || staleManual.length) {
  if (missingCi.length) console.error(`未登记 CI 的安卓测试：\n${missingCi.join('\n')}`)
  if (staleManual.length) console.error(`手工矩阵已失效或重复运行：\n${staleManual.join('\n')}`)
  process.exit(1)
}
console.log(`安卓测试矩阵通过：${tests.length - manual.size} 个 CI 项，${manual.size} 个手工 live 项。`)
