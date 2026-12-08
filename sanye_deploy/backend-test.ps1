param(
    [ValidateSet("Quick", "Postgres", "Live")]
    [string]$Mode = "Quick",
    [ValidateSet("All", "Server", "Admin")]
    [string]$Project = "All"
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "use-local-toolchain.ps1")

Write-Host "Java: $(& java -version 2>&1 | Select-Object -First 1)"
Write-Host "Maven: $(& mvn -version | Select-Object -First 1)"

function Invoke-Maven {
    param([string]$Pom, [string[]]$Arguments)
    & mvn -B -f $Pom @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Maven 执行失败，退出码 $LASTEXITCODE"
    }
}

function Assert-TestDatabase {
    $url = $env:SANYE_FAVORITE_TEST_DB_URL
    if ([string]::IsNullOrWhiteSpace($url)) {
        throw "PostgreSQL 模式需要设置 SANYE_FAVORITE_TEST_DB_URL。"
    }
    $database = ([Uri]$url).AbsolutePath.Trim("/")
    if ([string]::IsNullOrWhiteSpace($database) -or $database -notmatch "test") {
        throw "测试数据库名必须包含 test，且不得指向应用数据库。"
    }
}

function Resolve-PostgresBin {
    $configured = $env:SANYE_POSTGRES_BIN
    if (-not [string]::IsNullOrWhiteSpace($configured)) {
        $candidate = (Resolve-Path -LiteralPath $configured).Path
        if ((Test-Path (Join-Path $candidate "initdb.exe")) -and
                (Test-Path (Join-Path $candidate "pg_ctl.exe")) -and
                (Test-Path (Join-Path $candidate "psql.exe"))) {
            return $candidate
        }
        throw "SANYE_POSTGRES_BIN 缺少 initdb.exe、pg_ctl.exe 或 psql.exe。"
    }

    $fromPath = Get-Command initdb.exe,pg_ctl.exe,psql.exe -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty Source -Unique
    if ($fromPath.Count -ge 3) {
        return Split-Path -Parent $fromPath[0]
    }

    $usersRoot = Join-Path $env:LOCALAPPDATA "sanye_anime/users"
    if (Test-Path $usersRoot) {
        $candidate = Get-ChildItem $usersRoot -Directory -ErrorAction SilentlyContinue |
            ForEach-Object { Get-ChildItem $_.FullName -Directory -Filter "postgres-*" -ErrorAction SilentlyContinue } |
            ForEach-Object { Join-Path $_.FullName "bin" } |
            Where-Object {
                (Test-Path (Join-Path $_ "initdb.exe")) -and
                    (Test-Path (Join-Path $_ "pg_ctl.exe")) -and
                    (Test-Path (Join-Path $_ "psql.exe"))
            } |
            Select-Object -First 1
        if ($candidate) {
            return $candidate
        }
    }
    throw "未找到 PostgreSQL 工具。请设置 SANYE_POSTGRES_BIN 指向包含 initdb.exe、pg_ctl.exe 和 psql.exe 的 bin 目录。"
}

function Get-FreeLoopbackPort {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    try {
        return ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
    } finally {
        $listener.Stop()
    }
}

function Invoke-PostgresTool {
    param(
        [string]$Executable,
        [string[]]$Arguments,
        [string]$LogPath
    )
    $startInfo = [System.Diagnostics.ProcessStartInfo]::new($Executable)
    $startInfo.UseShellExecute = $false
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $startInfo.CreateNoWindow = $true
    foreach ($argument in $Arguments) {
        $startInfo.ArgumentList.Add($argument)
    }
    $process = [System.Diagnostics.Process]::new()
    $process.StartInfo = $startInfo
    if (-not $process.Start()) {
        throw "PostgreSQL 命令无法启动：$(Split-Path -Leaf $Executable)"
    }
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    $process.WaitForExit()
    $output = $stdout.GetAwaiter().GetResult()
    $errorOutput = $stderr.GetAwaiter().GetResult()
    [System.IO.File]::WriteAllText($LogPath, $output + $errorOutput)
    if ($process.ExitCode -ne 0) {
        Get-Content $LogPath | Select-Object -Last 20
        throw "PostgreSQL 命令失败：$(Split-Path -Leaf $Executable)，退出码 $($process.ExitCode)"
    }
}

function Invoke-PostgresControl {
    param(
        [string]$PgCtl,
        [string[]]$Arguments
    )
    & $PgCtl @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "pg_ctl 失败，退出码 $LASTEXITCODE"
    }
}

function Invoke-PostgresTests {
    if (-not [string]::IsNullOrWhiteSpace($env:SANYE_FAVORITE_TEST_DB_URL)) {
        Assert-TestDatabase
        Invoke-Maven $serverPom @("-pl", "sanye-server-favorite", "-am", "test")
        return
    }

    $postgresBin = Resolve-PostgresBin
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $testRoot = Join-Path $repoRoot ".runtime/favorite-db-test-$stamp"
    $dataDir = Join-Path $testRoot "data"
    $port = Get-FreeLoopbackPort
    $database = "sanye_favorite_test_$($stamp -replace '-', '_')"
    New-Item -ItemType Directory -Path $testRoot | Out-Null

    $previousUrl = $env:SANYE_FAVORITE_TEST_DB_URL
    $started = $false
    try {
        Write-Host "初始化 PostgreSQL 临时集群：$testRoot"
        Invoke-PostgresTool (Join-Path $postgresBin "initdb.exe") @(
            "-D", $dataDir, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"
        ) (Join-Path $testRoot "initdb.log")
        Write-Host "启动临时 PostgreSQL：127.0.0.1:$port"
        Invoke-PostgresControl (Join-Path $postgresBin "pg_ctl.exe") @(
            "-D", $dataDir, "-l", (Join-Path $testRoot "postgres.log"),
            "-o", "-p $port -h 127.0.0.1", "start"
        )
        $started = $true
        Write-Host "创建隔离测试库：$database"
        Invoke-PostgresTool (Join-Path $postgresBin "psql.exe") @(
            "-h", "127.0.0.1", "-p", "$port", "-U", "postgres", "-d", "postgres",
            "-v", "ON_ERROR_STOP=1", "-c", "create database $database;"
        ) (Join-Path $testRoot "createdb.log")
        $env:SANYE_FAVORITE_TEST_DB_URL = "jdbc:postgresql://127.0.0.1:$port/$database"
        Assert-TestDatabase
        Write-Host "执行收藏与继续观看专项"
        Invoke-Maven $serverPom @("-pl", "sanye-server-favorite", "-am", "test")
    } finally {
        if ($started) {
            try {
                Invoke-PostgresControl (Join-Path $postgresBin "pg_ctl.exe") @(
                    "-D", $dataDir, "stop", "-m", "fast"
                )
            } catch {
                Write-Warning "临时 PostgreSQL 停止失败：$($_.Exception.Message)"
            }
        }
        $env:SANYE_FAVORITE_TEST_DB_URL = $previousUrl
        Write-Host "PostgreSQL 专项日志：$testRoot"
    }
}

$serverPom = Join-Path $repoRoot "sanye_server/pom.xml"
$adminPom = Join-Path $repoRoot "sanye_admin_server/pom.xml"

switch ($Mode) {
    "Quick" {
        if ($Project -in @("All", "Server")) {
            Invoke-Maven $serverPom @("test")
        }
        if ($Project -in @("All", "Admin")) {
            Invoke-Maven $adminPom @("test")
        }
    }
    "Postgres" {
        Invoke-PostgresTests
    }
    "Live" {
        $previousLiveSubscription = $env:SANYE_LIVE_SUBSCRIPTION
        try {
            $env:SANYE_LIVE_SUBSCRIPTION = "1"
            Invoke-Maven $serverPom @(
                "-pl", "sanye-server-search", "-am",
                "-Dsanye.search.live=true",
                "-Dsanye.subscription.live=true",
                "test"
            )
            Invoke-Maven $serverPom @(
                "-pl", "sanye-server-anime", "-am",
                "-Dsanye.media.live=true",
                "test"
            )
        } finally {
            $env:SANYE_LIVE_SUBSCRIPTION = $previousLiveSubscription
        }
    }
}
