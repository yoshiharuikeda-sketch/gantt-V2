param([Parameter(Mandatory = $true)][string]$ShortcutPath)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Shortcut.ps1')

try {
    $origin = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'origin.txt')).Trim()
    $url = Get-GanttProjectUrl -ShortcutPath $ShortcutPath -Origin $origin
    Start-Process -FilePath $url
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Gantt V2')
    exit 1
}
