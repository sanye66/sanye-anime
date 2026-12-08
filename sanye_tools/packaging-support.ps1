$ErrorActionPreference = 'Stop'

function Write-PackagingBanner {
    param([string]$Title, [string]$Subtitle)
    Write-Host ''
    Write-Host "===== $Title =====" -ForegroundColor Cyan
    if ($Subtitle) { Write-Host $Subtitle -ForegroundColor DarkGray }
    Write-Host ''
}

function Write-PackagingStep {
    param([int]$Number, [int]$Total, [string]$Message)
    Write-Host ("[{0}/{1}] {2}" -f $Number, $Total, $Message) -ForegroundColor Cyan
}

function Assert-PackagingCommand {
    param([string]$Name, [string]$FriendlyName)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "缺少 $FriendlyName（$Name）。请先安装并重新打开终端。"
    }
}

function Initialize-PackagingEnvironment {
    param([string]$Repo)
    . (Join-Path $Repo 'sanye_deploy/use-local-toolchain.ps1')
    Assert-PackagingCommand 'node' 'Node.js'
    Assert-PackagingCommand 'pnpm' 'pnpm'
    Assert-PackagingCommand 'npm' 'npm'
    Assert-PackagingCommand 'java' 'Java'
    Assert-PackagingCommand 'mvn' 'Maven'
    $node = (& node --version).Trim()
    $pnpm = (& pnpm --version).Trim()
    $javaVersion = ((& java -version 2>&1 | Select-Object -First 1) -join '').Trim()
    $mavenVersion = ((& mvn --version 2>&1 | Select-Object -First 1) -join '').Trim()
    Write-Host "工具链：Node.js $node；pnpm $pnpm；$javaVersion；$mavenVersion" -ForegroundColor DarkGray
}

function Resolve-PackagingPostgresHome {
    param([string]$Repo)
    $candidates = @()
    if ($env:SANYE_DESKTOP_PG_HOME) { $candidates += $env:SANYE_DESKTOP_PG_HOME }
    $candidates += (Join-Path $env:ProgramFiles 'PostgreSQL/18')
    $programFilesX86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
    if ($programFilesX86) { $candidates += (Join-Path $programFilesX86 'PostgreSQL/18') }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'bin/postgres.exe'))) {
            return [IO.Path]::GetFullPath($candidate)
        }
    }
    throw '未找到 PostgreSQL 运行时。请安装 PostgreSQL 18，或设置 SANYE_DESKTOP_PG_HOME 指向其安装目录。'
}

function Resolve-PackagingAndroidSdk {
    param([string]$Repo)
    $candidates = @()
    if ($env:ANDROID_HOME) { $candidates += $env:ANDROID_HOME }
    if ($env:ANDROID_SDK_ROOT) { $candidates += $env:ANDROID_SDK_ROOT }
    if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Android/Sdk') }
    $localProperties = Join-Path $Repo 'sanye_android/android/local.properties'
    if (Test-Path -LiteralPath $localProperties) {
        $line = Get-Content -LiteralPath $localProperties |
            Where-Object { $_ -match '^sdk\.dir=' } |
            Select-Object -First 1
        if ($line) { $candidates += (($line -replace '^sdk\.dir=', '') -replace '\\:', ':' -replace '\\', '/') }
    }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) {
            return [IO.Path]::GetFullPath($candidate)
        }
    }
    throw '未找到 Android SDK。请设置 ANDROID_HOME，或在 sanye_android/android/local.properties 中配置 sdk.dir。'
}

function Resolve-PackagingSigningCertificate {
    $thumbprint = if ($env:SANYE_DESKTOP_CERT_SHA1) {
        $env:SANYE_DESKTOP_CERT_SHA1
    } else {
        '79398737B4195416A6EC21802900F0D6F34F2118'
    }
    if ($thumbprint -notmatch '^[A-Fa-f0-9]{40}$') {
        throw 'SANYE_DESKTOP_CERT_SHA1 必须是 40 位证书指纹。'
    }
    $certificate = Get-ChildItem -LiteralPath "Cert:\CurrentUser\My\$thumbprint" -ErrorAction SilentlyContinue
    if (-not $certificate) {
        throw "未找到 Windows 本地测试签名证书。请先运行 sanye_desktop/create-test-certificate.ps1 和 install-test-certificate.ps1。"
    }
    if (-not $certificate.HasPrivateKey) {
        throw "签名证书没有私钥，无法生成本机安装包：$thumbprint"
    }
    if ((Get-Date) -lt $certificate.NotBefore -or (Get-Date) -gt $certificate.NotAfter) {
        throw "签名证书不在有效期内：$thumbprint"
    }
    return $thumbprint
}

function Find-PackagingAndroidTool {
    param([string]$SdkHome, [string]$Name)
    $buildTools = Join-Path $SdkHome 'build-tools'
    if (-not (Test-Path -LiteralPath $buildTools)) { return $null }
    $directories = Get-ChildItem -LiteralPath $buildTools -Directory |
        Sort-Object { try { [version]$_.Name } catch { [version]'0.0.0' } } -Descending
    foreach ($directory in $directories) {
        $candidate = Join-Path $directory.FullName $Name
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    return $null
}

function Enter-PackagingLock {
    param([string]$Path, [string]$Title)
    New-Item -ItemType Directory -Path (Split-Path -Parent $Path) -Force | Out-Null
    try {
        return [IO.File]::Open($Path, 'OpenOrCreate', 'ReadWrite', 'None')
    } catch [IO.IOException] {
        throw "$Title 正在运行。请等待当前任务结束后再试。"
    }
}

function Start-PackagingLog {
    param([string]$Path)
    Start-Transcript -Path $Path -Force | Out-Null
}

function Stop-PackagingLog {
    Stop-Transcript | Out-Null
}

function Open-PackagingLocation {
    param([string]$Path)
    if ($Path -and (Test-Path -LiteralPath $Path)) {
        Start-Process explorer.exe -ArgumentList "`"$Path`""
    }
}

function New-PackagingShortcut {
    param(
        [Parameter(Mandatory)][string]$ShortcutPath,
        [Parameter(Mandatory)][string]$TargetPath,
        [string]$WorkingDirectory,
        [string]$IconLocation,
        [string]$Description
    )
    $parent = Split-Path -Parent $ShortcutPath
    if ($parent) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $shell = New-Object -ComObject WScript.Shell
    try {
        $shortcut = $shell.CreateShortcut($ShortcutPath)
        $shortcut.TargetPath = $TargetPath
        if ($WorkingDirectory) { $shortcut.WorkingDirectory = $WorkingDirectory }
        if ($IconLocation -and (Test-Path -LiteralPath $IconLocation)) {
            $shortcut.IconLocation = $IconLocation
        }
        if ($Description) { $shortcut.Description = $Description }
        $shortcut.Save()
    } finally {
        if ($shortcut) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shortcut) }
        if ($shell) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) }
    }
}

function Write-PackagingJson {
    param([string]$Path, [object]$Value)
    $json = $Value | ConvertTo-Json -Depth 8
    [IO.File]::WriteAllText($Path, $json, (New-Object Text.UTF8Encoding($false)))
}
