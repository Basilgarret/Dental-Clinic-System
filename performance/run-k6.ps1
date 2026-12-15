param(
  [ValidateSet('normal', 'load', 'baseline', 'matrix', 'staged-50', 'stress')]
  [string]$Profile = 'normal',
  [ValidateSet('unspecified', '1000', '10000', '50000', '100000', '200000')]
  [string]$DatasetSize = 'unspecified',
  [ValidateRange(1, 200)]
  [int]$Vus = 5,
  [switch]$ShowRequestTimings
)

$requiredSettings = @('K6_USERNAME', 'K6_PASSWORD', 'K6_ADMIN_USERNAME', 'K6_ADMIN_PASSWORD', 'K6_CLINIC_ID', 'K6_DENTIST_ID')
foreach ($setting in $requiredSettings) {
  if (-not [Environment]::GetEnvironmentVariable($setting)) {
    throw "Set $setting in this PowerShell terminal before running this script."
  }
}

if (-not (Get-Command k6 -ErrorAction SilentlyContinue)) {
  throw 'k6 was not found. Install k6 or add it to PATH, then reopen PowerShell.'
}

if ($Profile -eq 'staged-50') {
  $freeMemoryGB = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
  if ($freeMemoryGB -lt 2) {
    throw ('staged-50 requires at least 2 GB of free memory; currently {0:N2} GB is available.' -f $freeMemoryGB)
  }
}

if (($Profile -eq 'matrix' -and $Vus -gt 25) -or $Profile -in @('staged-50', 'stress')) {
  Write-Warning 'High-concurrency profiles can overload a workstation. Use an isolated test database and stop if the host becomes unstable.'
}

$env:K6_OTEL_EXPORTER_PROTOCOL = 'http/protobuf'
$env:K6_OTEL_HTTP_EXPORTER_ENDPOINT = '127.0.0.1:9090'
$env:K6_OTEL_HTTP_EXPORTER_URL_PATH = '/api/v1/otlp/v1/metrics'
$env:K6_OTEL_HTTP_EXPORTER_INSECURE = 'true'
$env:K6_OTEL_METRIC_PREFIX = 'k6_'
$env:K6_OTEL_SERVICE_NAME = 'k6-patient-dashboard'
$env:K6_OTEL_EXPORT_INTERVAL = '5s'
$requestTimingSetting = if ($ShowRequestTimings) { 'true' } else { 'false' }
$testRunId = Get-Date -Format 'yyyyMMdd-HHmmss'
$apiBaseUrl = if ($env:API_BASE_URL) { $env:API_BASE_URL } else { 'http://localhost:4000' }
$k6Arguments = @(
  'run', '-o', 'opentelemetry',
  '-e', "TEST_PROFILE=$Profile",
  '-e', "TEST_VUS=$Vus",
  '-e', "DATASET_SIZE=$DatasetSize",
  '-e', "TEST_RUN_ID=$testRunId",
  '-e', "LOG_REQUEST_TIMINGS=$requestTimingSetting",
  '-e', "API_BASE_URL=$apiBaseUrl"
)
foreach ($setting in $requiredSettings) {
  $k6Arguments += @('-e', "$setting=$([Environment]::GetEnvironmentVariable($setting))")
}
$k6Arguments += 'performance\k6\login-dashboard.js'

$repositoryRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repositoryRoot
try {
  Write-Host "Grafana test run ID: $testRunId"
  & k6 @k6Arguments
  $exitCode = $LASTEXITCODE
} finally {
  Pop-Location
}

if ($exitCode -ne 0) {
  exit $exitCode
}
