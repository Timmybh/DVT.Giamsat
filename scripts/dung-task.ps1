# Dừng hẳn DVT Giám sát (task + tiến trình node của thư mục này). PowerShell quyền Admin:
#   powershell -ExecutionPolicy Bypass -File scripts\dung-task.ps1
$app = Split-Path -Parent $PSScriptRoot
$ten = 'DVT Giam sat'
# Chỉ dừng cmd.exe đang chạy đúng chay-nen.bat của thư mục này và node.exe là con của nó
# (node chạy bằng "node.exe server.js" nên không phân biệt được với backend khác qua dòng lệnh)
$bat = Join-Path $app 'chay-nen.bat'
$ds = @(Get-CimInstance Win32_Process)
$cmd = @($ds | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -and $_.CommandLine.ToLower().Contains($bat.ToLower()) })
$node = @($ds | Where-Object { $_.Name -eq 'node.exe' -and ($cmd.ProcessId -contains $_.ParentProcessId) })
# Lấy danh sách trước khi dừng task: dừng task giết cmd.exe, node mồ côi thì không còn lần ra cha
Stop-ScheduledTask -TaskName $ten -ErrorAction SilentlyContinue
($cmd + $node) | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "Đã dừng $($_.Name) ($($_.ProcessId))" }
if (-not $node.Count) { Write-Host "Không thấy node.exe của DVT Giám sát đang chạy (node của ứng dụng khác không bị đụng tới)" }
Write-Host "Đã dừng '$ten'. Chạy lại: Start-ScheduledTask '$ten'"
