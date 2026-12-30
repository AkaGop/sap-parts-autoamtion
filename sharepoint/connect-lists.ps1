# Connects the SAP SharePoint lists to the Power Apps code app (run in the react-app folder).
# The list names come from sap-lists.json (generated from the app's schema), so nothing is typed twice.
#
#   cd react-app
#   ..\sharepoint\connect-lists.ps1 -Site https://ats.sharepoint.com/sites/SAP-Parts
#
# Works with either Power Apps CLI (they write the same power.config.json and .power folder):
#   pac (default):  needs `pac auth create` and `pac code init` done once (docs/GO_LIVE.md)
#   pa:             add -Tool pa; needs `npm run pa -- auth login` and `npm run pa -- app init` done once
#                   (npm run pa uses the project's @microsoft/power-apps-cli; `npx pa` may fetch an unrelated package)
#                   -ConnectionId <id>: the SharePoint connection for every list, so pa asks nothing
#                   (the id is shown when pa asks "Select a connection", or by `npm run pa -- connection list`)
# Lists that are connected already (they are in power.config.json) are skipped. After a new column in a list: add -All.
param(
  [Parameter(Mandatory = $true)] [string]$Site,
  [ValidateSet("pac", "pa")] [string]$Tool = "pac",
  [string]$ConnectionId = "",
  [switch]$All
)
$ErrorActionPreference = "Stop"

if (-not (Test-Path "power.config.json")) { throw "Run this in the react-app folder after 'pac code init' (power.config.json not found)." }
$defs = Get-Content (Join-Path $PSScriptRoot "sap-lists.json") -Raw | ConvertFrom-Json
$lists = $defs | ForEach-Object { $_.title }

$config = Get-Content "power.config.json" -Raw

$failed = @()
$before = 0
foreach ($list in $lists) {
  if (-not $All -and $config -match ('"tableName":\s*"' + $list + '"')) {
    $before++
    continue
  }
  Write-Host "Connecting $list ..." -ForegroundColor Cyan
  if ($Tool -eq "pa") {
    if ($ConnectionId) {
      npm run -s pa -- app add data-source --non-interactive --connector shared_sharepointonline --connection-id $ConnectionId --dataset $Site --table $list --as table
    } else {
      npm run -s pa -- app add data-source --connector shared_sharepointonline --dataset $Site --table $list --as table
    }
  } else {
    pac code add-data-source -a sharepointonline -t $list -d $Site
  }
  if ($LASTEXITCODE -ne 0) { $failed += $list }
}

Write-Host ""
if ($failed.Count) {
  Write-Host "Not connected: $($failed -join ', ')" -ForegroundColor Red
  Write-Host "Check the list exists on the site (sharepoint/CREATE_LISTS.md) and you can open it, then run this script again."
  exit 1
}
Write-Host "All $($lists.Count) lists connected. $before of them were connected before." -ForegroundColor Green
Write-Host "Next: set APP_DATA_BACKEND=sharepoint in .env, npm run build, then push (pac code push or npm run pa -- app push, docs/GO_LIVE.md)."
