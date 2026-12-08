[CmdletBinding()]
param(
  [switch]$SkipServerBuild,
  [switch]$SkipTests,
  [switch]$Check,
  [switch]$NoOpen
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $repo 'sanye_tools/packaging-support.ps1')
$buildId = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$logRoot = Join-Path $repo 'sanye_deploy/.local/tool-logs'
$logPath = Join-Path $logRoot "windows-installer-$buildId.log"
$lock = $null
$transcript = $false
$previousCert = $env:SANYE_DESKTOP_CERT_SHA1
Write-PackagingBanner 'Windows 本地安装包' '使用当前用户信任库中的自签名证书，仅用于本机测试。'
Initialize-PackagingEnvironment $repo
$certificate = Resolve-PackagingSigningCertificate
if ($Check) {
    if (-not (Get-Command 'pnpm' -ErrorAction SilentlyContinue)) { throw '缺少 pnpm。' }
    Write-Host "签名证书：$certificate" -ForegroundColor Green
    Write-Host 'Windows 本地安装包环境检查通过。' -ForegroundColor Green
    return
}
Push-Location $repo
try {
    New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
    $lock = Enter-PackagingLock (Join-Path $logRoot 'windows-installer-build.lock') 'Windows 本地安装包任务'
    Start-PackagingLog $logPath
    $transcript = $true
    $env:SANYE_DESKTOP_CERT_SHA1 = $certificate
  function Invoke-Step([string]$Name, [scriptblock]$Action) { & $Action; if ($LASTEXITCODE -ne 0) { throw "$Name 失败，退出码 $LASTEXITCODE" } }
  Write-PackagingStep 1 5 '构建桌面前端'
  Invoke-Step '桌面前端构建' { pnpm --dir sanye_client build:desktop }
  if (-not $SkipServerBuild) {
    Write-PackagingStep 2 5 '构建桌面业务服务'
    Invoke-Step '服务端构建' { mvn -B -ntp -f sanye_server/pom.xml -pl sanye-server-anime,sanye-server-search,sanye-server-favorite -am package -DskipTests }
  } else { Write-PackagingStep 2 5 '已跳过服务端构建' }
  Write-PackagingStep 3 5 '准备桌面运行时'
  Invoke-Step '桌面运行时准备' { pnpm desktop:prepare }
  if (-not $SkipTests) {
    Write-PackagingStep 4 5 '运行桌面包测试'
    Invoke-Step '桌面测试' { pnpm test:desktop }
  } else { Write-PackagingStep 4 5 '已跳过桌面包测试' }
  Write-PackagingStep 5 5 '构建 Windows 安装包'
  Invoke-Step '自签名安装包构建' { pnpm --filter @sanye/sanye_desktop dist:self-signed }
  $output = Join-Path $repo 'sanye_desktop/dist'
  $installer = Join-Path $output 'self-signed/sanye_anime Setup 0.1.0.exe'
  if (-not (Test-Path -LiteralPath $installer)) { throw "构建成功，但找不到安装包：$installer" }
  $hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash
  $reportPath = Join-Path (Split-Path -Parent $installer) "windows-installer-$buildId.report.json"
  Write-PackagingJson $reportPath ([ordered]@{
    buildId = $buildId
    installer = $installer
    sha256 = $hash
    certificateThumbprint = $certificate
    tests = if ($SkipTests) { 'skipped-by-user' } else { 'passed' }
    serverBuild = if ($SkipServerBuild) { 'skipped-by-user' } else { 'packaged' }
    log = $logPath
    distribution = 'local-test-only'
  })
  Write-Host ''
  Write-Host "安装包：$installer" -ForegroundColor Green
  Write-Host "SHA-256：$hash" -ForegroundColor Green
  Write-Host "构建报告：$reportPath"
  Write-Host "签名证书：$certificate"
  Write-Host "构建日志：$logPath"
  if (-not $NoOpen) { Open-PackagingLocation (Split-Path -Parent $installer) }
} catch {
  Write-Host ''
  Write-Host "Windows 本地安装包构建失败：$($_.Exception.Message)" -ForegroundColor Red
  Write-Host "日志：$logPath" -ForegroundColor Yellow
  throw
} finally {
  if ($transcript) { Stop-PackagingLog }
  $env:SANYE_DESKTOP_CERT_SHA1 = $previousCert
  if ($lock) { $lock.Dispose() }
  Pop-Location
}
