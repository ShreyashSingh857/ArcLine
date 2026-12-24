param([switch]$Restart)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$local = Join-Path $root '.local-modules'
New-Item -ItemType Directory -Force -Path $local | Out-Null
$pidFile = Join-Path $local 'worker-v2.pid'
if (Test-Path -LiteralPath $pidFile) {
  $workerId = [int](Get-Content -LiteralPath $pidFile)
  $existing = Get-CimInstance Win32_Process -Filter "ProcessId=$workerId"
  if ($existing -and $existing.Name -eq 'node.exe' -and $existing.CommandLine -match 'dist/build-worker/main\.js') {
    if (!$Restart) { Write-Output "ArcLine worker is already running ($workerId)."; exit 0 }
    Stop-Process -Id $workerId
    Wait-Process -Id $workerId -ErrorAction SilentlyContinue
  }
}
$settings = Get-Content -LiteralPath (Join-Path $root 'infrastructure/.env')
function Get-ArcLineSetting($name) {
  $line = $settings | Where-Object { $_ -match ('^' + $name + '=') } | Select-Object -First 1
  if ($line) { return ($line -split '=', 2)[1].Trim() }
}
$password = Get-ArcLineSetting 'ARCLINE_DB_PASSWORD'
$port = Get-ArcLineSetting 'POSTGRES_HOST_PORT'
$key = Get-ArcLineSetting 'ARCLINE_AI_ENCRYPTION_KEY'
if (!$password -or !$key) { throw 'Configure ARCLINE_DB_PASSWORD and ARCLINE_AI_ENCRYPTION_KEY in infrastructure/.env.' }
if (!$port) { $port = '15432' }
$env:DATABASE_URL = "postgresql://arcline_app:$([uri]::EscapeDataString($password))@localhost:${port}/arcline"
$env:ARCLINE_AI_ENCRYPTION_KEY = $key
$env:MODULEHUB_INTERNAL_URL = 'http://127.0.0.1:14302'
$allowed = Get-ArcLineSetting 'ARCLINE_AI_ALLOWED_URLS'
if ($allowed) { $env:ARCLINE_AI_ALLOWED_URLS = $allowed }
$start = @{
  FilePath = (Get-Command node).Source
  ArgumentList = 'dist/build-worker/main.js'
  WorkingDirectory = (Join-Path $root 'backend')
  WindowStyle = 'Hidden'
  RedirectStandardOutput = (Join-Path $local 'worker-v2.stdout.log')
  RedirectStandardError = (Join-Path $local 'worker-v2.stderr.log')
  PassThru = $true
}
$worker = Start-Process @start
Set-Content -LiteralPath $pidFile -Value $worker.Id
Start-Sleep -Seconds 2
if ($worker.HasExited) { throw 'Worker exited. Check .local-modules/worker-v2.stderr.log.' }
Write-Output "ArcLine worker started ($($worker.Id))."
