import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import test from 'node:test'

test('本地 PostgreSQL 启动不通过管道捕获可能被后台进程继承的输出', async () => {
  const script = await fs.readFile(new URL('./run-local.ps1', import.meta.url), 'utf8')

  assert.match(script, /Get-NetTCPConnection[\s\S]*?-LocalPort 5433/)
  assert.match(script, /\$pgStartArgs[\s\S]*?-o `"-p 5433 -h 127\.0\.0\.1`" start/)
  assert.match(script, /Start-Process[\s\S]*?'pg_ctl\.exe'[\s\S]*?-PassThru/)
  assert.match(script, /\$pgCtl\.WaitForExit\(60000\)/)
  assert.doesNotMatch(script, /-WindowStyle Hidden -Wait -PassThru/)
  assert.doesNotMatch(script, /'pg_ctl\.exe'[\s\S]*?\bstart\s+\|\s+Out-Null/)
  assert.doesNotMatch(script, /'pg_ctl\.exe'[\s\S]*?\bstart\s+\*>/)
  assert.match(script, /MANAGEMENT_HEALTH_RABBIT_ENABLED = 'false'/)
  assert.match(script, /SPRING_RABBITMQ_LISTENER_SIMPLE_AUTO_STARTUP = 'false'/)
})
