[CmdletBinding()]
param(
    [switch]$SkipCatalog,
    [switch]$SkipTests,
    [string]$OutputDirectory,
    [switch]$Check,
    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'packaging-support.ps1')
$androidRoot = Join-Path $repo 'sanye_android'
$gradle = Join-Path $androidRoot 'android/gradlew.bat'
$buildId = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
if (-not $OutputDirectory) {
    $OutputDirectory = Join-Path $androidRoot 'dist'
}
$output = [IO.Path]::GetFullPath($OutputDirectory)
$logRoot = Join-Path $repo 'sanye_deploy/.local/tool-logs'
$logPath = Join-Path $logRoot "android-$buildId.log"
$lock = $null
$transcript = $false
Write-PackagingBanner 'Android 测试包' "输出目录：$output"

function Invoke-Step([string]$Name, [scriptblock]$Action) {
    Write-Host "正在$Name……" -ForegroundColor DarkGray
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "$Name 失败，退出码 $LASTEXITCODE"
    }
}

if (-not (Test-Path -LiteralPath $gradle)) {
    throw "找不到 Android Gradle Wrapper：$gradle"
}
Initialize-PackagingEnvironment $repo
$sdk = Resolve-PackagingAndroidSdk $repo
Write-Host "Android SDK：$sdk" -ForegroundColor DarkGray

if ($Check) {
    Write-Host 'Android 测试包环境检查通过。' -ForegroundColor Green
    return
}

Push-Location -LiteralPath $repo
try {
    New-Item -ItemType Directory -Path $logRoot, $output -Force | Out-Null
    $lock = Enter-PackagingLock (Join-Path $logRoot 'android-build.lock') 'Android 打包任务'
    Start-PackagingLog $logPath
    $transcript = $true
    $env:ANDROID_HOME = $sdk
    $env:ANDROID_SDK_ROOT = $sdk

    $buildGradle = Get-Content -LiteralPath (Join-Path $androidRoot 'android/app/build.gradle') -Raw
    $versionCode = [regex]::Match($buildGradle, '(?m)^\s*versionCode\s+(\d+)').Groups[1].Value
    $versionName = [regex]::Match($buildGradle, '(?m)^\s*versionName\s+"([^"]+)"').Groups[1].Value
    if (-not $versionCode -or -not $versionName) { throw '无法从 sanye_android/android/app/build.gradle 读取版本号。' }

    if (-not $SkipCatalog) {
        Write-PackagingStep 1 7 '生成安卓随包目录快照'
        Invoke-Step '生成随包目录' { node sanye_android/generate-catalog.cjs }
    } else {
        Write-PackagingStep 1 7 '已跳过随包目录快照'
    }

    Invoke-Step '生成原生 Anime4K 着色器' { node sanye_android/generate-native-anime4k.cjs }

    Write-PackagingStep 2 7 '构建 Android 前端'
    Invoke-Step '构建 Android 前端' { pnpm --filter @sanye/sanye_client build:android }

    Push-Location -LiteralPath $androidRoot
    try {
        Write-PackagingStep 3 7 '安装 Android JavaScript 依赖'
        Invoke-Step '安装 Android JavaScript 依赖' { npm ci --no-audit --no-fund }
        Write-PackagingStep 4 7 '同步 Capacitor 资源'
        Invoke-Step '同步 Capacitor 资源' { npm run sync }

        $gradleTasks = @(':app:assembleDebug')
        if (-not $SkipTests) {
            $gradleTasks += ':app:testDebugUnitTest'
            $gradleTasks += ':app:lintDebug'
        }
        $gradleMessage = if ($SkipTests) { '构建 APK（已跳过测试和 lint）' } else { '构建 APK，并运行单元测试和 lint' }
        Write-PackagingStep 5 7 $gradleMessage
        Push-Location -LiteralPath (Join-Path $androidRoot 'android')
        try {
            Invoke-Step '构建 Android APK' { & $gradle '--quiet' '--no-daemon' @gradleTasks }
        } finally {
            Pop-Location
        }
    } finally {
        Pop-Location
    }

    Write-PackagingStep 6 7 '校验 APK 页面资源、签名和包信息'
    Invoke-Step '校验 APK 页面资源' { pnpm verify:android-assets }
    $apk = Join-Path $androidRoot 'android/app/build/outputs/apk/debug/app-debug.apk'
    if (-not (Test-Path -LiteralPath $apk)) { throw "Gradle 已返回成功，但找不到 APK：$apk" }

    $apksigner = Find-PackagingAndroidTool $sdk 'apksigner.bat'
    if ($apksigner) {
        & $apksigner verify --verbose $apk
        if ($LASTEXITCODE -ne 0) { throw 'APK 签名校验失败。' }
    } else {
        Write-Warning '未找到 apksigner，跳过签名校验。'
    }
    $aapt = Find-PackagingAndroidTool $sdk 'aapt.exe'
    $badging = $null
    if ($aapt) {
        $badging = (& $aapt dump badging $apk 2>&1) -join "`n"
        if ($LASTEXITCODE -ne 0) { throw 'APK 包信息校验失败。' }
        $expectedPackage = "package: name='com.sanye.sanye_anime' versionCode='$versionCode' versionName='$([regex]::Escape($versionName))'"
        if ($badging -notmatch $expectedPackage) {
            throw "APK 包名或版本与 build.gradle 不一致。期望 v$versionCode/$versionName。"
        }
    } else {
        Write-Warning '未找到 aapt，跳过包信息校验。'
    }

    $packageName = "三叶动漫-安卓测试版-v$versionCode-$versionName-$buildId"
    $deliveryDirectory = Join-Path $output $packageName
    if (Test-Path -LiteralPath $deliveryDirectory) {
        throw "Android 交付文件夹已存在，拒绝混入旧文件：$deliveryDirectory"
    }
    New-Item -ItemType Directory -Path $deliveryDirectory | Out-Null
    $artifact = Join-Path $deliveryDirectory "$packageName.apk"
    Copy-Item -LiteralPath $apk -Destination $artifact -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '安卓使用说明.txt') -Destination $deliveryDirectory
    $iconPath = Join-Path $deliveryDirectory 'icon.ico'
    Copy-Item -LiteralPath (Join-Path $repo 'sanye_desktop/assets/icon.ico') -Destination $iconPath
    $hash = (Get-FileHash -LiteralPath $artifact -Algorithm SHA256).Hash
    $reportPath = [IO.Path]::ChangeExtension($artifact, '.report.json')
    $desktop = [Environment]::GetFolderPath('Desktop')
    if (-not $desktop) { throw '无法确定当前用户桌面目录，不能创建 Android 测试包快捷方式。' }
    $shortcutPath = Join-Path $desktop '三叶动漫-安卓测试版.lnk'
    New-PackagingShortcut `
        -ShortcutPath $shortcutPath `
        -TargetPath $deliveryDirectory `
        -IconLocation $iconPath `
        -Description '打开最新的三叶动漫 Android 测试包文件夹'
    $report = [ordered]@{
        buildId = $buildId
        deliveryDirectory = $deliveryDirectory
        artifact = $artifact
        shortcut = $shortcutPath
        archive = 'not-created'
        sha256 = $hash
        versionCode = [int]$versionCode
        versionName = $versionName
        packageName = 'com.sanye.sanye_anime'
        signing = 'debug'
        tests = if ($SkipTests) { 'skipped-by-user' } else { 'passed' }
        catalog = if ($SkipCatalog) { 'skipped-by-user' } else { 'generated' }
        apkSignature = if ($apksigner) { 'passed' } else { 'not-checked' }
        apkBadging = if ($badging) { 'passed' } else { 'not-checked' }
        log = $logPath
        deviceAcceptance = 'not-run'
    }
    Write-PackagingJson $reportPath $report
    Write-PackagingStep 7 7 '打包完成'
    Write-Host ''
    Write-Host "交付文件夹：$deliveryDirectory" -ForegroundColor Green
    Write-Host "APK：$artifact" -ForegroundColor Green
    Write-Host "桌面快捷方式：$shortcutPath" -ForegroundColor Green
    Write-Host "SHA-256：$hash" -ForegroundColor Green
    Write-Host "构建报告：$reportPath"
    Write-Host "构建日志：$logPath"
    Write-Host '压缩包：未生成（按要求只交付文件夹和快捷方式）'
    if (-not $NoOpen) { Open-PackagingLocation $deliveryDirectory }
} catch {
    Write-Host ''
    Write-Host "Android 打包失败：$($_.Exception.Message)" -ForegroundColor Red
    Write-Host "日志：$logPath" -ForegroundColor Yellow
    throw
} finally {
    if ($transcript) { Stop-PackagingLog }
    if ($lock) { $lock.Dispose() }
    Pop-Location
}
