import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tools = path.join(repo, 'sanye_tools')
const powershell = process.platform === 'win32' ? 'pwsh.exe' : 'pwsh'

function runPowerShell(args, timeout = 90000) {
  return spawnSync(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], {
    cwd: repo,
    encoding: 'utf8',
    timeout,
  })
}

test('打包入口 PowerShell 语法有效', () => {
  const scripts = [
    'sanye_tools/packaging-support.ps1',
    'sanye_tools/run.ps1',
    'sanye_tools/package-portable.ps1',
    'sanye_tools/publish-desktop.ps1',
    'sanye_tools/build-android.ps1',
    'sanye_deploy/build-desktop.ps1',
  ]
  for (const script of scripts) {
    const file = path.join(repo, script).replaceAll("'", "''")
    const command = [
      '$tokens = $null; $errors = $null;',
      `[void][System.Management.Automation.Language.Parser]::ParseFile('${file}', [ref]$tokens, [ref]$errors);`,
      'if ($errors.Count) { $errors | ForEach-Object { Write-Error $_.Message }; exit 1 }',
    ].join(' ')
    const result = runPowerShell(['-Command', command])
    assert.equal(result.status, 0, `${script} 语法错误：${result.stderr || result.stdout}`)
  }
})

test('统一环境检查通过并报告两个平台入口', () => {
  const result = runPowerShell(['-File', path.join(tools, 'run.ps1'), '-Action', 'check', '-NoOpen'])
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /工具链：Node\.js/)
  assert.match(result.stdout, /Windows 免安装包环境检查通过/)
  assert.match(result.stdout, /Android 测试包环境检查通过/)
  assert.match(result.stdout, /环境检查通过，可以开始打包/)
})

test('四个双击入口分别连接菜单、免安装包、安卓和本机安装包流水线', () => {
  const menu = readFileSync(path.join(tools, '一键打包.cmd'), 'utf8')
  const portable = readFileSync(path.join(tools, '01-一键打包免安装版.cmd'), 'utf8')
  const android = readFileSync(path.join(tools, '02-一键打包安卓APK.cmd'), 'utf8')
  const installer = readFileSync(path.join(tools, '03-一键打包本机测试安装包.cmd'), 'utf8')
  assert.match(menu, /run\.ps1" -Action menu/)
  assert.match(portable, /run\.ps1" -Action portable/)
  assert.match(android, /run\.ps1" -Action android/)
  assert.match(installer, /run\.ps1" -Action installer/)
  for (const script of [menu, portable, android, installer]) {
    assert.doesNotMatch(script, /powershell\.exe/)
    assert.match(script, /chcp 65001/)
    assert.match(script, /title 三叶动漫/)
    assert.match(script, /exit \/b %sanye_result%/)
  }
})

test('npm 桌面安装包入口也固定使用 PowerShell 7', () => {
  const packageJson = JSON.parse(readFileSync(path.join(repo, 'package.json'), 'utf8'))
  assert.match(packageJson.scripts['desktop:build'], /^pwsh -NoProfile/)
  assert.doesNotMatch(packageJson.scripts['desktop:build'], /\bpowershell\b/)
  assert.match(packageJson.scripts['test:packaging'], /packaging-scripts\.test\.mjs$/)
})

test('Android 打包只生成版本文件夹和桌面快捷方式', () => {
  const source = readFileSync(path.join(tools, 'build-android.ps1'), 'utf8')
  assert.match(source, /deliveryDirectory/)
  assert.match(source, /安卓使用说明\.txt/)
  assert.match(source, /三叶动漫-安卓测试版\.lnk/)
  assert.match(source, /archive = 'not-created'/)
  assert.doesNotMatch(source, /Compress-Archive|System\.IO\.Compression|\.zip\b/)
})

test('快捷方式创建函数指向目标文件夹', () => {
  const temporary = mkdtempSync(path.join(tmpdir(), 'sanye-packaging-'))
  const target = path.join(temporary, 'latest')
  const shortcut = path.join(temporary, '三叶动漫-安卓测试版.lnk')
  mkdirSync(target)
  const escape = (value) => value.replaceAll("'", "''")
  const command = [
    `. '${escape(path.join(tools, 'packaging-support.ps1'))}';`,
    `New-PackagingShortcut -ShortcutPath '${escape(shortcut)}' -TargetPath '${escape(target)}' -Description 'test';`,
    `$shell = New-Object -ComObject WScript.Shell;`,
    `$created = $shell.CreateShortcut('${escape(shortcut)}');`,
    `if ($created.TargetPath -ne '${escape(target)}') { Write-Error "目标不一致：$($created.TargetPath)"; exit 1 };`,
    `[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($created);`,
    `[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell)`,
  ].join(' ')
  try {
    const result = runPowerShell(['-Command', command])
    assert.equal(result.status, 0, result.stderr || result.stdout)
    assert.match(readFileSync(shortcut).toString('latin1'), /latest/)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
})
