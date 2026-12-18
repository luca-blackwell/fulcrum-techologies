# Creates the two Windows scheduled tasks. Run from the outreach-engine folder:
#   powershell -ExecutionPolicy Bypass -File scripts\install-tasks.ps1
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$py = Join-Path $root ".venv\Scripts\pythonw.exe"   # pythonw = no console window pops up
if (-not (Test-Path $py)) { throw "Run scripts\setup.ps1 first." }

# 06:00 every day: wakes the PC, syncs the inbox, flags day-14 leads, drafts follow-ups, sends what is due.
$morningSettings = New-ScheduledTaskSettingsSet -WakeToRun -StartWhenAvailable -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "Fulcrum outreach - morning" -Force `
    -Description "Fulcrum outreach engine: daily 06:00 run" `
    -Action (New-ScheduledTaskAction -Execute $py -Argument "-m fulcrum_outreach morning" -WorkingDirectory $root) `
    -Trigger (New-ScheduledTaskTrigger -Daily -At 6:00am) -Settings $morningSettings | Out-Null

# Every 15 minutes while the PC is on: replies, your approvals, sends; summary at 18:00; Sheet + backup at 23:00.
$tickTrigger = New-ScheduledTaskTrigger -Daily -At 12:00am
$tickTrigger.Repetition = (New-ScheduledTaskTrigger -Once -At 12:00am -RepetitionInterval (New-TimeSpan -Minutes 15) `
    -RepetitionDuration (New-TimeSpan -Days 1)).Repetition
$tickSettings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 40) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "Fulcrum outreach - every 15 min" -Force `
    -Description "Fulcrum outreach engine: inbox, approvals and sending" `
    -Action (New-ScheduledTaskAction -Execute $py -Argument "-m fulcrum_outreach tick" -WorkingDirectory $root) `
    -Trigger $tickTrigger -Settings $tickSettings | Out-Null

Write-Host "Scheduled: 'Fulcrum outreach - morning' (06:00) and 'Fulcrum outreach - every 15 min'."
Write-Host "Check them any time in Task Scheduler (press Win, type Task Scheduler)."
