[CmdletBinding()]
param([string]$DataRoot, [string]$EnvironmentFile, [string]$NodePath, [switch]$StartDocker)
. (Join-Path $PSScriptRoot 'Process-Feishu.ps1')

# Foreground entry for an existing terminal or a hidden Task Scheduler action.
# The supervisor itself owns identity checks, the instance lock and child shutdown.
$context = Get-FeishuContext -DataRoot $DataRoot -EnvironmentFile $EnvironmentFile -NodePath $NodePath
$arguments = $context.Arguments + @('run', '--data-root', $context.dataRoot)
$noticeArguments = @($context.Arguments[0], (Join-Path $context.IntegrationRoot 'service-notice.cjs'), 'failed', '--data-root', $context.dataRoot)
# Preserve the already registered account and action. This outer process remains
# available to report and retry even when Node's supervisor itself has exited.
$startupState = @{ dockerStarted = $false }
$exitCode = Invoke-FeishuSupervisorLoop -DataRoot $context.dataRoot -Run {
    if ($StartDocker -and -not $startupState.dockerStarted) {
        $dockerDesktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
        if (-not (Test-Path -LiteralPath $dockerDesktop -PathType Leaf)) { throw 'Docker Desktop is not installed at its standard path.' }
        Start-Process -FilePath $dockerDesktop -WindowStyle Hidden | Out-Null
        $startupState.dockerStarted = $true
    }
    & $context.executable @arguments | Out-Host
    return $LASTEXITCODE
} -NotifyFailure {
    & $context.executable @noticeArguments | Out-Host
} -Pause {
    for ($i = 0; $i -lt 60; $i++) {
        if (Test-Path -LiteralPath (Join-Path $context.dataRoot 'startup.stop')) { break }
        Start-Sleep -Seconds 1
    }
}
exit $exitCode
