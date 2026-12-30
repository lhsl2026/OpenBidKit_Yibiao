Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-FeishuSupervisorLoop {
    param([Parameter(Mandatory = $true)][scriptblock]$Run, [Parameter(Mandatory = $true)][scriptblock]$NotifyFailure, [scriptblock]$Pause = { Start-Sleep -Seconds 60 }, [scriptblock]$StopRequested = { $false }, [string]$DataRoot)
    $mutex = $null; $owned = $false; $stopPath = $null
    try {
      if ($DataRoot) {
        $root = (Resolve-Path -LiteralPath $DataRoot).Path
        $sha = [Security.Cryptography.SHA256]::Create()
        try { $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToLowerInvariant()))).Replace('-','') } finally { $sha.Dispose() }
        $mutex = [Threading.Mutex]::new($false, ('Global\OpenBidKitFeishuLauncher-' + $hash))
        try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
        if (-not $owned) { return 0 }
        $stopPath = Join-Path $root 'startup.stop'
        # An explicit new start clears only this installation's old stop marker.
        if (Test-Path -LiteralPath $stopPath) { Remove-Item -LiteralPath $stopPath }
      }
      while ($true) {
        if ((& $StopRequested) -or ($stopPath -and (Test-Path -LiteralPath $stopPath))) { return 0 }
        try { $code = [int](& $Run) } catch { $code = 1 }
        # A verified control stop is intentional; never resurrect it.
        if ($code -eq 0) { return 0 }
        try { & $NotifyFailure | Out-Null } catch { [Console]::Error.WriteLine('supervisor_notice_unavailable') }
        & $Pause
      }
    } finally {
      if ($owned) { $mutex.ReleaseMutex() }
      if ($mutex) { $mutex.Dispose() }
    }
}

function ConvertFrom-FeishuJson {
    param([string]$Json)
    if ((Get-Command ConvertFrom-Json -ErrorAction Stop).Parameters.ContainsKey('DateKind')) {
        return ConvertFrom-Json -InputObject $Json -DateKind String
    }
    return ConvertFrom-Json -InputObject $Json
}

function Get-FeishuContext {
    param([string]$DataRoot, [string]$EnvironmentFile, [string]$NodePath)
    $integrationRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
    if (-not $NodePath) { $NodePath = (Get-Command node.exe -ErrorAction Stop).Source }
    $nodeExecutable = (Resolve-Path -LiteralPath $NodePath).Path
    if (-not $EnvironmentFile) { $EnvironmentFile = Join-Path $integrationRoot '.env' }
    $environmentPath = [IO.Path]::GetFullPath($EnvironmentFile)
    $supervisorPath = Join-Path $integrationRoot 'supervisor.cjs'
    $arguments = @("--env-file-if-exists=$environmentPath", $supervisorPath)
    $describeArguments = $arguments + @('describe')
    if ($DataRoot) { $describeArguments += @('--data-root', [IO.Path]::GetFullPath($DataRoot)) }
    $description = & $nodeExecutable @describeArguments
    if ($LASTEXITCODE -ne 0) { throw 'Unable to resolve Feishu supervisor configuration.' }
    $context = ConvertFrom-FeishuJson -Json ($description -join "`n")
    if ($context.executable -ine $nodeExecutable -or $context.supervisorPath -ine $supervisorPath) { throw 'Unexpected supervisor installation.' }
    $context | Add-Member -NotePropertyName Arguments -NotePropertyValue $arguments
    $context | Add-Member -NotePropertyName IntegrationRoot -NotePropertyValue $integrationRoot
    return $context
}

function Test-FeishuProcess {
    param($Context, [int]$ProcessId, [string]$Birth, [string]$EntryPath)
    if ($ProcessId -le 0 -or -not $Birth) { return $false }
    $info = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
    if (-not $info -or $info.ExecutablePath -ine $Context.executable) { return $false }
    if ($info.CreationDate.ToUniversalTime().ToString('o') -cne $Birth) { return $false }
    $exe = [regex]::Escape($Context.executable)
    $entry = [regex]::Escape($EntryPath)
    $pattern = '^\s*(?:"' + $exe + '"|' + $exe + ')(?:\s+(?:"--env-file-if-exists=[^"]*"|--env-file-if-exists=\S+))?\s+(?:"' + $entry + '"|' + $entry + ')(?=\s|$)'
    return $info.CommandLine -match $pattern
}

function Read-FeishuState {
    param($Context)
    if (-not (Test-Path -LiteralPath $Context.pidFile -PathType Leaf)) { return $null }
    $state = ConvertFrom-FeishuJson -Json (Get-Content -LiteralPath $Context.pidFile -Raw)
    if ($state.dataRoot -ine $Context.dataRoot -or $state.supervisorPath -ine $Context.supervisorPath -or $state.childPath -ine $Context.mainPath -or $state.executable -ine $Context.executable) {
        throw 'PID metadata does not belong to this installation; no process was stopped.'
    }
    return $state
}

function Invoke-FeishuControl {
    param($Context, [string]$Command)
    $arguments = $Context.Arguments + @($Command, '--data-root', $Context.dataRoot)
    $result = & $Context.executable @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Supervisor control request failed.' }
    return ConvertFrom-FeishuJson -Json ($result -join "`n")
}
