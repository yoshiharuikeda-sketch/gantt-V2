function Get-GanttOrigin {
    param([Parameter(Mandatory = $true)][string]$Origin)

    $uri = $null
    if (-not [Uri]::TryCreate($Origin, [UriKind]::Absolute, [ref]$uri) -or
        [string]::IsNullOrEmpty($uri.Host) -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or
        $uri.AbsolutePath -ne '/' -or
        ($uri.Scheme -ne 'https' -and ($uri.Scheme -ne 'http' -or $uri.Host -ne 'localhost'))) {
        throw 'Invalid Gantt V2 origin.'
    }
    return $uri.GetLeftPart([UriPartial]::Authority)
}

function Get-GanttProjectUrl {
    param(
        [Parameter(Mandatory = $true)][string]$ShortcutPath,
        [Parameter(Mandatory = $true)][string]$Origin
    )

    $base = Get-GanttOrigin $Origin
    $item = Get-Item -LiteralPath $ShortcutPath -ErrorAction Stop
    if ($item -isnot [IO.FileInfo] -or $item.Extension -notin @('.ppmp', '.gantt') -or $item.Length -gt 4096) {
        throw 'Invalid .ppmp shortcut.'
    }

    $stream = $item.OpenRead()
    try {
        $bytes = New-Object byte[] 4097
        $count = 0
        while ($count -lt $bytes.Length) {
            $read = $stream.Read($bytes, $count, $bytes.Length - $count)
            if ($read -eq 0) { break }
            $count += $read
        }
        if ($count -gt 4096) { throw 'Invalid .ppmp shortcut.' }
        $text = [Text.UTF8Encoding]::new($false, $true).GetString($bytes, 0, $count)
    } finally {
        $stream.Dispose()
    }

    if (-not $text.TrimStart().StartsWith('{')) { throw 'Invalid .ppmp shortcut.' }
    $data = ConvertFrom-Json -InputObject $text -ErrorAction Stop
    if ($data.PSObject.Properties.Name -cnotcontains 'format' -or $data.format -cne 'gantt' -or $data.format -isnot [string] -or
        $data.PSObject.Properties.Name -cnotcontains 'version' -or
        ($data.version -isnot [int] -and $data.version -isnot [long] -and $data.version -isnot [double] -and $data.version -isnot [decimal]) -or $data.version -ne 1 -or
        $data.PSObject.Properties.Name -cnotcontains 'projectId' -or $data.projectId -isnot [string] -or
        $data.projectId -notmatch '\A[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}\z') {
        throw 'Invalid .ppmp shortcut.'
    }

    return "$base/projects/$($data.projectId)"
}

function Update-GanttFileAssociations {
    if (-not ('GanttShellRefresh' -as [type])) {
        Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class GanttShellRefresh {
    [DllImport("shell32.dll")]
    public static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);
}
'@
    }
    [GanttShellRefresh]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
}
