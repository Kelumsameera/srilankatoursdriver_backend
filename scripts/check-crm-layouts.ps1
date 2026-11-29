param([int]$PageId = 2)
$ErrorActionPreference = 'Stop'
function Invoke-CrmBrowser {
  param([string[]]$Arguments)
  $result = & chrome-devtools @Arguments 2>$null
  if ($LASTEXITCODE -ne 0) { throw "Browser command failed: $($Arguments[0])" }
  return ($result -join "`n")
}
function Read-CrmJson {
  param([string]$Text)
  $match = [regex]::Match($Text, '(?s)```json\s*(.*?)\s*```')
  if (!$match.Success) { throw 'Browser did not return JSON' }
  return ($match.Groups[1].Value | ConvertFrom-Json)
}
$helper = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'admin-step2-local-api.js'))))
$review = Read-CrmJson (Invoke-CrmBrowser -Arguments @('evaluate_script','--pageId',"$PageId",'--sourcePath',(Join-Path $PSScriptRoot 'admin-step2-review.js'),'--format','script'))
if (!$review.authenticated) { throw 'Log in to the isolated local review API first' }
$paths = @('/admin','/admin/bookings','/admin/calendar',"/admin/bookings/$($review.booking)","/admin/tailor-made/$($review.openEnquiry)",'/admin/messages',"/admin/messages/$($review.message)","/admin/customers/$($review.customer)",'/admin/customers/guest/message%40example.invalid',"/admin/chats/$($review.chat)","/admin/bookings/$($review.booking)/print?document=invoice",'/admin/content/drivers')
$count = 0
foreach ($path in $paths) {
  Invoke-CrmBrowser -Arguments @('navigate_page',"$PageId",'--url',"http://localhost:3000$path",'--initScript',"eval(atob('$helper'))") | Out-Null
  foreach ($theme in @('light','dark')) {
    Invoke-CrmBrowser -Arguments @('evaluate_script',"() => document.documentElement.dataset.theme = '$theme'",'--pageId',"$PageId") | Out-Null
    foreach ($width in @(360,768,1366,1920)) {
      Invoke-CrmBrowser -Arguments @('emulate',"$PageId",'--viewport',"$($width)x1000") | Out-Null
      $layout = Read-CrmJson (Invoke-CrmBrowser -Arguments @('evaluate_script','--pageId',"$PageId",'--sourcePath',(Join-Path $PSScriptRoot 'admin-layout-check.js'),'--format','script'))
      if ($layout.horizontalOverflow -or $layout.path -like '*/login*') { throw "Layout/authentication failure: $path at $width $theme" }
      $count += 1
    }
  }
  Write-Output "PASS $path - 360/768/1366/1920, light/dark"
}
Write-Output "PASS $count authenticated viewport checks; no page-wide overflow."
