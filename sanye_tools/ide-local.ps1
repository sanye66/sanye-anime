[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('pc', 'android')]
    [string]$Platform,

    [ValidateSet('start', 'stop', 'status', 'worker')]
    [string]$Action = 'start',

    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
try {
    $utf8 = New-Object Text.UTF8Encoding($false)
    [Console]::OutputEncoding = $utf8
    $OutputEncoding = $utf8
} catch {
    # 旧版控制台不支持时仍保留中文输出，文件内容由外部日志查看器按 UTF-8 打开。
}
$repo = Split-Path -Parent $PSScriptRoot
$stateDirectory = Join-Path $repo 'sanye_deploy/.local/ide-local'
$statePath = Join-Path $stateDirectory "$Platform.json"
$stdoutPath = Join-Path $stateDirectory "$Platform.log"
$stderrPath = Join-Path $stateDirectory "$Platform.error.log"
$clientLogPath = Join-Path $stateDirectory 'pc-client.log'
$clientErrorLogPath = Join-Path $stateDirectory 'pc-client.error.log'
$emulatorLogPath = Join-Path $stateDirectory 'android-emulator.log'
$emulatorErrorLogPath = Join-Path $stateDirectory 'android-emulator.error.log'

New-Item -ItemType Directory -Path $stateDirectory -Force | Out-Null

function Write-WorkerLog {
    param([string]$Message)
    $line = '[' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '] ' + $Message
    [Console]::WriteLine($line)
}

function Test-ProcessAlive {
    param([int]$ProcessId)
    if ($ProcessId -le 0) { return $false }
    return $null -ne (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)
}

function Read-LocalState {
    if (-not (Test-Path -LiteralPath $statePath)) {
        return $null
    }
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        try {
            return Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
        } catch {
            if ($attempt -eq 3) {
                throw "无法读取本地状态文件：$statePath"
            }
            Start-Sleep -Milliseconds 150
        }
    }
}

function Update-LocalState {
    param([hashtable]$Changes)
    $state = [ordered]@{}
    $existing = Read-LocalState
    if ($existing) {
        foreach ($property in $existing.PSObject.Properties) {
            $state[$property.Name] = $property.Value
        }
    }
    foreach ($key in $Changes.Keys) {
        $state[$key] = $Changes[$key]
    }
    $state['updatedAt'] = (Get-Date).ToString('o')
    $json = $state | ConvertTo-Json -Depth 8
    [IO.File]::WriteAllText($statePath, $json, (New-Object Text.UTF8Encoding($false)))
}

function Get-PortListenerPid {
    param([int]$Port)
    $listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($listener) { return [int]$listener.OwningProcess }
    return 0
}

function Get-DescendantProcessIds {
    param([int]$RootProcessId)
    $result = New-Object System.Collections.Generic.List[int]
    $queue = New-Object System.Collections.Generic.Queue[int]
    $queue.Enqueue($RootProcessId)
    while ($queue.Count -gt 0) {
        $parent = $queue.Dequeue()
        $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $parent" -ErrorAction SilentlyContinue)
        foreach ($child in $children) {
            $childId = [int]$child.ProcessId
            if (-not $result.Contains($childId)) {
                $result.Add($childId)
                $queue.Enqueue($childId)
            }
        }
    }
    $array = $result.ToArray()
    [array]::Reverse($array)
    return $array
}

function Get-WorkerHost {
    $pwsh = Get-Command pwsh.exe -ErrorAction SilentlyContinue
    if ($pwsh) { return $pwsh.Source }
    return (Join-Path $PSHOME 'powershell.exe')
}

function Start-BackgroundWorker {
    $state = Read-LocalState
    if ($state -and (Test-ProcessAlive -ProcessId ([int]$state.workerPid))) {
        Write-Host "三叶动漫 $Platform 本地任务已在后台运行（PID $($state.workerPid)）。"
        Write-Host "状态：$statePath"
        Write-Host "日志：$stdoutPath"
        return
    }

    $workerHost = Get-WorkerHost
    $arguments = @(
        '-NoLogo',
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-File', "`"$PSCommandPath`"",
        '-Platform', $Platform,
        '-Action', 'worker'
    )
    if ($NoOpen) { $arguments += '-NoOpen' }
    $argumentLine = $arguments -join ' '

    $worker = Start-Process -FilePath $workerHost `
        -ArgumentList $argumentLine `
        -WorkingDirectory $repo `
        -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutPath `
        -RedirectStandardError $stderrPath `
        -PassThru

    Update-LocalState @{
        platform = $Platform
        workerPid = $worker.Id
        phase = 'starting'
        startedAt = (Get-Date).ToString('o')
        stdoutLog = $stdoutPath
        stderrLog = $stderrPath
        noOpen = [bool]$NoOpen
    }

    Start-Sleep -Milliseconds 800
    if ($worker.HasExited) {
        $tail = if (Test-Path -LiteralPath $stderrPath) {
            (Get-Content -LiteralPath $stderrPath -Tail 20) -join [Environment]::NewLine
        } else {
            '未生成错误日志。'
        }
        throw "后台任务启动失败，退出码 $($worker.ExitCode)。`n$tail"
    }

    $platformName = if ($Platform -eq 'pc') { 'PC' } else { 'Android' }
    Write-Host "$platformName 本地启动已转到后台（PID $($worker.Id)）。"
    Write-Host "状态：$statePath"
    Write-Host "任务日志：$stdoutPath"
    Write-Host "错误日志：$stderrPath"
    if ($Platform -eq 'pc') {
        Write-Host "客户端日志：$clientLogPath"
        Write-Host '客户端就绪后会自动打开 http://localhost:5173。'
    } else {
        Write-Host "模拟器日志：$emulatorLogPath"
        Write-Host '构建和安装完成后会自动启动安卓测试包。'
    }
}

function Wait-HttpReady {
    param(
        [string]$Url,
        [int]$TimeoutSeconds = 90
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) { return }
        } catch {
            # Vite 首次启动时继续等待。
        }
        Start-Sleep -Seconds 1
    }
    throw "本地页面在 $TimeoutSeconds 秒内未就绪：$Url"
}

function Invoke-PcWorker {
    $baselineClientPid = Get-PortListenerPid -Port 5173
    $owned = New-Object System.Collections.Generic.List[int]

    Update-LocalState @{
        platform = 'pc'
        workerPid = $PID
        phase = 'starting-client'
        startedAt = (Get-Date).ToString('o')
        externalClientPid = $baselineClientPid
        ownedProcessIds = @()
        clientLog = $clientLogPath
        clientErrorLog = $clientErrorLogPath
    }

    Write-WorkerLog 'PC 后台任务启动：准备客户端开发服务器。'
    $clientPid = Get-PortListenerPid -Port 5173
    if ($clientPid -eq 0) {
        Write-WorkerLog '启动 PC 客户端开发服务器。'
        $client = Start-Process -FilePath $env:ComSpec `
            -ArgumentList @('/d', '/c', 'pnpm --filter @sanye/sanye_client dev') `
            -WorkingDirectory $repo `
            -WindowStyle Hidden `
            -RedirectStandardOutput $clientLogPath `
            -RedirectStandardError $clientErrorLogPath `
            -PassThru
        $owned.Add($client.Id)
        $clientPid = $client.Id
        Update-LocalState @{
            phase = 'starting-client'
            clientPid = $client.Id
            ownedProcessIds = @($owned.ToArray())
        }
    } else {
        Write-WorkerLog "检测到已有 PC 客户端监听 5173（PID $clientPid），直接复用。"
    }

    Wait-HttpReady -Url 'http://localhost:5173'
    $listenerPid = Get-PortListenerPid -Port 5173
    if ($listenerPid -ne $baselineClientPid -and $listenerPid -gt 0 -and -not $owned.Contains($listenerPid)) {
        $owned.Add($listenerPid)
    }
    if (-not $NoOpen) {
        Start-Process 'http://localhost:5173'
    }
    Update-LocalState @{
        phase = 'running'
        ownedProcessIds = @($owned.ToArray())
    }
    Write-WorkerLog 'PC 本地客户端已就绪：http://localhost:5173'

    while ($true) {
        Start-Sleep -Seconds 5
        if ($listenerPid -ne $baselineClientPid -and -not (Test-ProcessAlive -ProcessId $listenerPid)) {
            throw "PC 客户端进程已退出（PID $listenerPid），请查看 $clientErrorLogPath。"
        }
    }
}

function Resolve-AndroidSdk {
    $candidates = @()
    if ($env:ANDROID_HOME) { $candidates += $env:ANDROID_HOME }
    if ($env:ANDROID_SDK_ROOT) { $candidates += $env:ANDROID_SDK_ROOT }
    if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Android/Sdk') }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'platform-tools/adb.exe'))) {
            return [IO.Path]::GetFullPath($candidate)
        }
    }
    throw '未找到 Android SDK。请设置 ANDROID_HOME 或 ANDROID_SDK_ROOT。'
}

function Get-AdbDeviceSerials {
    param([string]$Adb)
    $lines = @(& $Adb devices 2>&1)
    return @($lines | ForEach-Object {
        if ($_ -match '^([^\s]+)\s+device$') { $Matches[1] }
    })
}

function Wait-AndroidDevice {
    param(
        [string]$Adb,
        [string]$Serial,
        [int]$TimeoutSeconds = 180
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $booted = (& $Adb -s $Serial shell getprop sys.boot_completed 2>$null) -join ''
        if ($booted.Trim() -eq '1') { return }
        Start-Sleep -Seconds 2
    }
    throw "安卓设备 $Serial 在 $TimeoutSeconds 秒内未完成启动。"
}

function Invoke-Step {
    param(
        [string]$Name,
        [scriptblock]$Command
    )
    Write-WorkerLog "开始：$Name"
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Name 失败，退出码 $LASTEXITCODE。"
    }
    Write-WorkerLog "完成：$Name"
}

function Invoke-AndroidWorker {
    $sdk = Resolve-AndroidSdk
    $env:ANDROID_HOME = $sdk
    $env:ANDROID_SDK_ROOT = $sdk
    $adb = Join-Path $sdk 'platform-tools/adb.exe'
    $emulator = Join-Path $sdk 'emulator/emulator.exe'
    $initialSerials = @(Get-AdbDeviceSerials -Adb $adb)

    Update-LocalState @{
        platform = 'android'
        workerPid = $PID
        phase = 'starting-emulator'
        startedAt = (Get-Date).ToString('o')
        externalDeviceSerials = $initialSerials
        createdEmulator = $false
        ownedProcessIds = @()
        emulatorLog = $emulatorLogPath
        emulatorErrorLog = $emulatorErrorLogPath
    }

    $serial = if ($env:ANDROID_SERIAL) { $env:ANDROID_SERIAL } elseif ($initialSerials.Count -gt 0) { $initialSerials[0] } else { $null }
    if (-not $serial) {
        if (-not (Test-Path -LiteralPath $emulator)) {
            throw "未找到 Android 模拟器：$emulator"
        }
        $avdNames = @(& $emulator -list-avds 2>$null | Where-Object { $_ })
        $avd = if ($env:SANYE_ANDROID_AVD) {
            $env:SANYE_ANDROID_AVD
        } elseif ($avdNames.Count -gt 0) {
            $avdNames[0]
        } else {
            throw '没有可用 AVD。请先在 Android Studio Device Manager 创建模拟器，或连接实体设备。'
        }
        Write-WorkerLog "未发现在线设备，后台启动 AVD：$avd"
        $emulatorProcess = Start-Process -FilePath $emulator `
            -ArgumentList @('-avd', $avd, '-no-snapshot-save') `
            -RedirectStandardOutput $emulatorLogPath `
            -RedirectStandardError $emulatorErrorLogPath `
            -PassThru
        Update-LocalState @{
            phase = 'waiting-device'
            avd = $avd
            createdEmulator = $true
            emulatorPid = $emulatorProcess.Id
            ownedProcessIds = @($emulatorProcess.Id)
        }
        $deadline = (Get-Date).AddSeconds(60)
        while (-not $serial -and (Get-Date) -lt $deadline) {
            Start-Sleep -Seconds 2
            $serials = @(Get-AdbDeviceSerials -Adb $adb)
            if ($serials.Count -gt 0) { $serial = $serials[0] }
        }
        if (-not $serial) {
            throw "模拟器 $avd 在 60 秒内未注册为 adb 设备。"
        }
        Update-LocalState @{ serial = $serial; phase = 'waiting-device' }
    }

    Wait-AndroidDevice -Adb $adb -Serial $serial
    Write-WorkerLog "安卓设备已就绪：$serial"
    . (Join-Path $repo 'sanye_deploy/use-local-toolchain.ps1')

    Update-LocalState @{ phase = 'building-web' }
    Invoke-Step '构建安卓前端' {
        & pnpm --filter @sanye/sanye_client build:android
    }

    Push-Location -LiteralPath (Join-Path $repo 'sanye_android')
    try {
        if (-not (Test-Path -LiteralPath (Join-Path $repo 'sanye_android/node_modules'))) {
            Invoke-Step '安装 Capacitor 依赖' { & npm ci --no-audit --no-fund }
        }
        Update-LocalState @{ phase = 'syncing-capacitor' }
        Invoke-Step '同步 Capacitor 资源' { & npm run sync }
    } finally {
        Pop-Location
    }

    Push-Location -LiteralPath (Join-Path $repo 'sanye_android/android')
    try {
        Update-LocalState @{ phase = 'building-apk' }
        Invoke-Step '构建安卓调试 APK' {
            & (Join-Path $repo 'sanye_android/android/gradlew.bat') --offline :app:assembleDebug
        }
    } finally {
        Pop-Location
    }

    $apk = Join-Path $repo 'sanye_android/android/app/build/outputs/apk/debug/app-debug.apk'
    if (-not (Test-Path -LiteralPath $apk)) {
        throw "Gradle 已结束，但找不到 APK：$apk"
    }
    Update-LocalState @{ phase = 'installing' }
    Invoke-Step '覆盖安装安卓测试包' {
        & $adb -s $serial install -r $apk
    }
    Invoke-Step '启动三叶动漫' {
        & $adb -s $serial shell am start -W -n 'com.sanye.sanye_anime/.MainActivity'
    }

    $packagePath = (& $adb -s $serial shell pm path com.sanye.sanye_anime 2>$null) -join ''
    if ($packagePath -notmatch '^package:') {
        throw '安装命令已结束，但设备上没有找到 com.sanye.sanye_anime。'
    }
    Update-LocalState @{
        phase = 'running'
        serial = $serial
        apk = $apk
    }
    Write-WorkerLog "Android 本地启动完成：$serial / com.sanye.sanye_anime"
}

function Stop-LocalProcesses {
    $state = Read-LocalState
    $stopped = New-Object System.Collections.Generic.List[int]

    if ($state) {
        $roots = @()
        if ($state.workerPid -and (Test-ProcessAlive -ProcessId ([int]$state.workerPid))) {
            $roots += [int]$state.workerPid
        }
        if ($state.ownedProcessIds) {
            $roots += @($state.ownedProcessIds | ForEach-Object { [int]$_ })
        }
        foreach ($root in @($roots | Select-Object -Unique)) {
            foreach ($child in @(Get-DescendantProcessIds -RootProcessId $root)) {
                if (-not $stopped.Contains([int]$child)) {
                    Stop-Process -Id $child -Force -ErrorAction SilentlyContinue
                    $stopped.Add([int]$child)
                }
            }
            if (-not $stopped.Contains([int]$root)) {
                Stop-Process -Id $root -Force -ErrorAction SilentlyContinue
                $stopped.Add([int]$root)
            }
        }

        if ($Platform -eq 'android' -and $state.createdEmulator -and $state.serial) {
            $sdk = Resolve-AndroidSdk
            $adb = Join-Path $sdk 'platform-tools/adb.exe'
            & $adb -s ([string]$state.serial) emu kill 2>$null | Out-Null
            Start-Sleep -Seconds 2
        }

    }

    if (Test-Path -LiteralPath $statePath) {
        Remove-Item -LiteralPath $statePath -Force
    }
    $platformName = if ($Platform -eq 'pc') { 'PC' } else { 'Android' }
    Write-Host "$platformName 本地任务已停止（清理 $($stopped.Count) 个进程）。"
}

function Show-LocalStatus {
    $state = Read-LocalState
    if (-not $state) {
        Write-Host "没有找到 $Platform 本地状态记录。"
        return
    }
    $alive = Test-ProcessAlive -ProcessId ([int]$state.workerPid)
    Write-Host "平台：$Platform"
    Write-Host "阶段：$($state.phase)"
    Write-Host "后台任务：PID $($state.workerPid)，$(if ($alive) { '运行中' } else { '已结束' })"
    Write-Host "状态文件：$statePath"
    Write-Host "日志：$stdoutPath"
    if ($Platform -eq 'pc') {
        Write-Host "客户端：$((Get-PortListenerPid -Port 5173))"
    } else {
        $sdk = Resolve-AndroidSdk
        $adb = Join-Path $sdk 'platform-tools/adb.exe'
        & $adb devices -l
        if ($state.serial) {
            Write-Host "当前应用：$((& $adb -s ([string]$state.serial) shell dumpsys package com.sanye.sanye_anime 2>$null | Select-String -Pattern 'versionName=' | Select-Object -First 1).ToString().Trim())"
        }
    }
}

try {
    switch ($Action) {
        'start' {
            Start-BackgroundWorker
        }
        'worker' {
            if ($Platform -eq 'pc') {
                Invoke-PcWorker
            } else {
                Invoke-AndroidWorker
            }
        }
        'stop' {
            Stop-LocalProcesses
        }
        'status' {
            Show-LocalStatus
        }
    }
} catch {
    $message = $_.Exception.Message
    if ($Action -eq 'worker') {
        Write-WorkerLog "失败：$message"
        Update-LocalState @{
            phase = 'failed'
            error = $message
            finishedAt = (Get-Date).ToString('o')
        }
        exit 1
    }
    Write-Host "三叶动漫本地启动失败：$message" -ForegroundColor Red
    Write-Host "日志：$stdoutPath"
    Write-Host "错误日志：$stderrPath"
    exit 1
}
