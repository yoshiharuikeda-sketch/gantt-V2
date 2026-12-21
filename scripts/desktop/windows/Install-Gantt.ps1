param([Parameter(Mandatory = $true)][string]$Origin)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Run this installer on Windows.' }
. (Join-Path $PSScriptRoot 'Shortcut.ps1')
$origin = Get-GanttOrigin $Origin
$directory = Join-Path $env:LOCALAPPDATA 'Gantt V2\Shortcut'
$launcher = Join-Path $directory 'Open-Gantt.ps1'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$progId = 'GanttV2.Shortcut.1'
$classes = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Classes')

try {
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Shortcut.ps1'), (Join-Path $PSScriptRoot 'Open-Gantt.ps1') -Destination $directory -Force
    [IO.File]::WriteAllText((Join-Path $directory 'origin.txt'), $origin, [Text.UTF8Encoding]::new($false))

    $type = $classes.CreateSubKey($progId)
    try {
        $type.SetValue('', 'Gantt V2 Shortcut')
        $command = $type.CreateSubKey('shell\open\command')
        try {
            $command.SetValue('', ('"{0}" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "{1}" -ShortcutPath "%1"' -f $powershell, $launcher))
        } finally { $command.Dispose() }
    } finally { $type.Dispose() }

    foreach ($suffix in @('.ppmp', '.gantt')) {
        $existingExtension = [Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey($suffix)
        $existingDefault = $null
        if ($existingExtension) {
            try { $existingDefault = $existingExtension.GetValue('') } finally { $existingExtension.Dispose() }
        }
        $extension = $classes.CreateSubKey($suffix)
        try {
            $openWith = $extension.CreateSubKey('OpenWithProgids')
            try { $openWith.SetValue($progId, [byte[]]@(), [Microsoft.Win32.RegistryValueKind]::None) } finally { $openWith.Dispose() }
            if (-not $existingDefault -and -not $extension.GetValue('')) { $extension.SetValue('', $progId) }
        } finally { $extension.Dispose() }
    }
} finally { $classes.Dispose() }

$capabilities = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\GanttV2\Shortcut\Capabilities')
try {
    $capabilities.SetValue('ApplicationName', 'Gantt V2')
    $capabilities.SetValue('ApplicationDescription', 'Open Gantt V2 project shortcut files')
    $associations = $capabilities.CreateSubKey('FileAssociations')
    try { foreach ($suffix in @('.ppmp', '.gantt')) { $associations.SetValue($suffix, $progId) } } finally { $associations.Dispose() }
} finally { $capabilities.Dispose() }
$applications = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\RegisteredApplications')
try { $applications.SetValue('Gantt V2', 'Software\GanttV2\Shortcut\Capabilities') } finally { $applications.Dispose() }

Update-GanttFileAssociations
Write-Host 'Gantt V2 registered. If another app is the default, choose Gantt V2 Shortcut in Open with and select Always.'
