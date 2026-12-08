param(
    [ValidateSet('menu', 'portable', 'desktop', 'android', 'apk', 'all', 'installer', 'client', 'admin', 'test', 'docs', 'output', 'check')]
    [string]$Action = 'menu',
    [string]$OutputDirectory,
    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$support = Join-Path $PSScriptRoot 'packaging-support.ps1'
. $support
Set-Location -LiteralPath $repo

function Invoke-PackagingChild {
    param([string]$Title, [scriptblock]$Action)
    & $Action
    if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) {
        throw "$Title 失败，退出码 $LASTEXITCODE"
    }
}

function Invoke-Portable {
    $parameters = @{ PublishDesktop = $true; NoOpen = $NoOpen }
    if ($OutputDirectory) { $parameters.OutputDirectory = $OutputDirectory }
    & (Join-Path $PSScriptRoot 'package-portable.ps1') @parameters
}

function Invoke-Android {
    $parameters = @{ NoOpen = $NoOpen }
    if ($OutputDirectory) { $parameters.OutputDirectory = $OutputDirectory }
    & (Join-Path $PSScriptRoot 'build-android.ps1') @parameters
}

function Invoke-Installer {
    $parameters = @{ NoOpen = $NoOpen }
    & (Join-Path $repo 'sanye_deploy/build-desktop.ps1') @parameters
}

function Invoke-All {
    $openWhenFinished = -not $NoOpen
    $NoOpen = $true
    try {
        Invoke-Portable
        Invoke-Android
    } finally {
        $NoOpen = -not $openWhenFinished
    }
    if ($openWhenFinished) {
        Open-PackagingLocation (Join-Path $repo 'sanye_android/dist')
    }
}

function Invoke-EnvironmentCheck {
    Write-PackagingBanner '打包环境检查' '只检查工具和目录，不执行完整构建。'
    Initialize-PackagingEnvironment $repo
    $pg = Resolve-PackagingPostgresHome $repo
    $sdk = Resolve-PackagingAndroidSdk $repo
    Write-Host "PostgreSQL：$pg" -ForegroundColor Green
    Write-Host "Android SDK：$sdk" -ForegroundColor Green
    & (Join-Path $PSScriptRoot 'package-portable.ps1') -Check
    & (Join-Path $PSScriptRoot 'build-android.ps1') -Check
    & (Join-Path $repo 'sanye_deploy/build-desktop.ps1') -Check
    Write-Host ''
    Write-Host '环境检查通过，可以开始打包。' -ForegroundColor Green
}

function Invoke-Output {
    $portable = Join-Path $repo 'sanye_desktop/dist/portable-packages'
    $android = Join-Path $repo 'sanye_android/dist'
    New-Item -ItemType Directory -Path $portable, $android -Force | Out-Null
    Open-PackagingLocation $portable
    Open-PackagingLocation $android
    Write-Host "免安装包：$portable"
    Write-Host "Android 测试包：$android"
}

function Show-Menu {
    Write-Host ''
    Write-Host '三叶动漫 · 一键打包' -ForegroundColor Cyan
    Write-Host '请选择操作：'
    Write-Host '  1. Windows 免安装包（推荐发给别人）'
    Write-Host '  2. Android 测试包（文件夹与快捷方式）'
    Write-Host '  3. 同时打包 Windows 和 Android'
    Write-Host '  4. Windows 本地安装包（自签名，仅本机测试）'
    Write-Host '  5. 检查打包环境'
    Write-Host '  6. 打开产物目录'
    Write-Host '  0. 退出'
    $choice = Read-Host '输入编号'
    switch ($choice) {
        '1' { Invoke-PackagingChild 'Windows 免安装包' { Invoke-Portable } }
        '2' { Invoke-PackagingChild 'Android 测试包' { Invoke-Android } }
        '3' { Invoke-All }
        '4' { Invoke-PackagingChild 'Windows 本地安装包' { Invoke-Installer } }
        '5' { Invoke-EnvironmentCheck }
        '6' { Invoke-Output }
        '0' { return }
        default { throw "无效编号：$choice" }
    }
}

try {
    switch ($Action) {
        'menu' { Show-Menu }
        'portable' { Invoke-PackagingChild 'Windows 免安装包' { Invoke-Portable } }
        'desktop' { Invoke-PackagingChild 'Windows 免安装包' { Invoke-Portable } }
        'android' { Invoke-PackagingChild 'Android 测试包' { Invoke-Android } }
        'apk' { Invoke-PackagingChild 'Android 测试包' { Invoke-Android } }
        'all' { Invoke-All }
        'installer' { Invoke-PackagingChild 'Windows 本地安装包' { Invoke-Installer } }
        'client' { Write-PackagingBanner '启动客户端开发服务'; Invoke-PackagingChild '启动客户端开发服务' { & pnpm dev:client-only } }
        'admin' { Write-PackagingBanner '启动管理端开发服务'; Invoke-PackagingChild '启动管理端开发服务' { & pnpm dev:admin } }
        'test' { Write-PackagingBanner '桌面回归测试'; Invoke-PackagingChild '桌面回归测试' { & pnpm test:desktop } }
        'docs' { Write-PackagingBanner '文档一致性检查'; Invoke-PackagingChild '文档一致性检查' { & pnpm docs:check } }
        'output' { Invoke-Output }
        'check' { Invoke-EnvironmentCheck }
    }
    exit 0
} catch {
    Write-Host ''
    Write-Host "操作失败：$($_.Exception.Message)" -ForegroundColor Red
    Write-Host '修复提示：先运行“检查打包环境”，日志位于 sanye_deploy/.local/tool-logs。' -ForegroundColor Yellow
    exit 1
}
