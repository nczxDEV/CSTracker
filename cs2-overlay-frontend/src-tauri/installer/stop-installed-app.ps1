param([Parameter(Mandatory = $true)][string]$InstallDirectory)
$ErrorActionPreference = 'Stop'
try {
    # Never stop by process name alone: other checkouts and development servers stay running.
    $directory = [IO.Path]::GetFullPath($InstallDirectory).TrimEnd('\')
    if (-not [IO.Path]::IsPathRooted($InstallDirectory) -or $directory -eq [IO.Path]::GetPathRoot($directory).TrimEnd('\')) {
        throw 'Invalid installation directory'
    }
    foreach ($name in 'cs2-overlay-frontend','cs2-overlay-backend') {
        $target = Join-Path $directory "$name.exe"
        foreach ($process in Get-Process -Name $name -ErrorAction SilentlyContinue) {
            if ($process.Path -ne $target) { continue }
            try {
                if ($process.CloseMainWindow()) { $null = $process.WaitForExit(2000) }
                if (-not $process.HasExited) { $process.Kill() }
                if (-not $process.WaitForExit(10000)) { throw 'CS Tracker is still running' }
            } catch { if (-not $process.HasExited) { throw } }
        }
        if (Test-Path -LiteralPath $target -PathType Leaf) {
            for ($retry=0; ; $retry++) {
                try {
                    [IO.File]::Open($target,'Open','ReadWrite','None').Dispose()
                    break
                } catch {
                    if ($retry -ge 40) { throw }
                    Start-Sleep -Milliseconds 150
                }
            }
        }
    }
    exit 0
} catch {
    Write-Error "Could not stop the installed CS Tracker. Use Quit CS Tracker Completely and retry installation." -ErrorAction Continue
    exit 1
}
