# Start the local PostgreSQL server used by this shop app.
# The server files live outside the project, under Local AppData.

$root = Join-Path $env:LOCALAPPDATA 'shop-postgres'
$bin = Join-Path $root 'pgsql\bin'
$data = Join-Path $root 'data'
$log = Join-Path $root 'postgres.log'
$pgCtl = Join-Path $bin 'pg_ctl.exe'

if (-not (Test-Path $pgCtl)) {
  Write-Error "PostgreSQL binaries were not found at $bin"
  exit 1
}

$env:PATH = "$bin;" + $env:PATH
& $pgCtl -D $data status | Out-Null
if ($LASTEXITCODE -eq 0) {
  Write-Output 'PostgreSQL is already running on 127.0.0.1:5432'
  exit 0
}

& $pgCtl -D $data -l $log -w start
if ($LASTEXITCODE -ne 0) {
  Write-Error "PostgreSQL failed to start. See $log"
  exit $LASTEXITCODE
}

Write-Output 'PostgreSQL started on 127.0.0.1:5432'
