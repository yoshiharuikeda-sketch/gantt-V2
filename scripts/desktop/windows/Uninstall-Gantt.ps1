$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Run this uninstaller on Windows.' }
. (Join-Path $PSScriptRoot 'Shortcut.ps1')

$progId = 'GanttV2.Shortcut.1'
$classes = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Classes', $true)
try {
    if ($classes) {
        foreach ($suffix in @('.ppmp', '.gantt')) {
            $extension = $classes.OpenSubKey($suffix, $true)
            if ($extension) {
                try {
                    if ($extension.GetValue('') -eq $progId) { $extension.DeleteValue('', $false) }
                    $openWith = $extension.OpenSubKey('OpenWithProgids', $true)
                    if ($openWith) {
                        try { $openWith.DeleteValue($progId, $false) } finally { $openWith.Dispose() }
                    }
                } finally { $extension.Dispose() }
            }
        }
        $classes.DeleteSubKeyTree($progId, $false)
    }
} finally { if ($classes) { $classes.Dispose() } }

$applications = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\RegisteredApplications', $true)
if ($applications) {
    try {
        if ($applications.GetValue('Gantt V2') -eq 'Software\GanttV2\Shortcut\Capabilities') {
            $applications.DeleteValue('Gantt V2', $false)
        }
    } finally { $applications.Dispose() }
}
[Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree('Software\GanttV2\Shortcut', $false)

$directory = Join-Path $env:LOCALAPPDATA 'Gantt V2\Shortcut'
foreach ($name in @('Shortcut.ps1', 'Open-Gantt.ps1', 'origin.txt')) {
    $file = Join-Path $directory $name
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
}
Update-GanttFileAssociations
Write-Host 'Gantt V2 shortcut association removed. Windows may prompt for a new default application.'
