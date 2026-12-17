<#
.SYNOPSIS
  Uploads the project to GitHub in small, logical commits, a few at a time.
  Skips parts already on the branch (matched by subject) and pushes each commit right after making it.

.DESCRIPTION
  Each run commits the next part(s) that are not on the branch yet (matched by commit subject),
  pushing each one right after it is committed. Commits use your own git identity and real
  timestamps. With -IntervalMinutes the script waits between parts, so the history shows the
  project arriving step by step. It is safe to stop and re-run: finished parts are skipped.

  Examples (from the project folder):
    powershell -ExecutionPolicy Bypass -File scripts\commit-in-parts.ps1 -DryRun                  # preview only
    powershell -ExecutionPolicy Bypass -File scripts\commit-in-parts.ps1                          # next part
    powershell -ExecutionPolicy Bypass -File scripts\commit-in-parts.ps1 -Count 3                 # next 3 parts
    powershell -ExecutionPolicy Bypass -File scripts\commit-in-parts.ps1 -All -IntervalMinutes 30 # all, 30 min apart
    powershell -ExecutionPolicy Bypass -File scripts\commit-in-parts.ps1 -NoPush                  # local commit only

  Needs your git identity first:  git config user.name "..."  and  git config user.email "..."
#>
param(
  [int]$Count = 1,
  [switch]$All,
  [switch]$DryRun,
  [switch]$NoPush,
  [int]$IntervalMinutes = 0
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

# Order matters: CI goes last so GitHub Actions only runs once the whole project is there.
$Parts = @(
  @{
    Subject = "chore: remove the old Python + Next.js app"
    Body    = "The TypeScript rewrite replaces it. The old app stays available at tag v1-python.`nThe logo moves to assets/logo.svg."
    RemoveAll = $true
    Paths   = @("assets/logo.svg")
  },
  @{
    Subject = "chore: set up the TypeScript monorepo"
    Body    = "npm workspaces, TypeScript 6, ESLint 10, Prettier, Vitest, editor and git settings."
    Paths   = @(".editorconfig", ".gitattributes", ".gitignore", ".prettierignore", ".prettierrc.json",
                "eslint.config.js", "tsconfig.json", "vitest.config.ts", "package.json", "package-lock.json",
                "README.md", "scripts", "packages/shared/package.json", "packages/db/package.json",
                "packages/payroll/package.json")
  },
  @{
    Subject = "docs: roadmap, tech stack, old app map and decision records"
    Body    = "TODO.md is the roadmap; docs/adr holds the architecture decisions."
    Paths   = @("CLAUDE.md", "TODO.md", "docs")
  },
  @{
    Subject = "feat(shared): integer-paise money helpers and shared enums"
    Body    = "Money is whole paise with half-up rounding; percentages in thousandths; hours/days x100."
    Paths   = @("packages/shared/src/decimal.ts", "packages/shared/src/money.ts",
                "packages/shared/src/money.test.ts", "packages/shared/src/quantity.ts",
                "packages/shared/src/enums.ts", "packages/shared/src/payroll-names.ts")
  },
  @{
    Subject = "feat(db): SQLite schema, connection and migrations"
    Body    = "Drizzle schema for every table, organization scoping, archive columns, built-in migrations."
    Paths   = @("packages/db")
  },
  @{
    Subject = "feat(shared): zod schemas for every form and API body"
    Body    = "Strict bodies, camelCase JSON, money and hours as exact decimal text (ADR 0008)."
    Paths   = @("packages/shared/src/schemas", "packages/shared/src/index.ts")
  },
  @{
    Subject = "ci: lint, typecheck, test and format check on Windows"
    Body    = "GitHub Actions runs npm run check and the Prettier check on every push."
    Paths   = @(".github")
  }
)

function Invoke-Git {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$GitArgs)
  & git @GitArgs
  if ($LASTEXITCODE -ne 0) { throw "git $($GitArgs -join ' ') failed (exit $LASTEXITCODE)" }
}

function Test-StagedChanges {
  & git diff --cached --quiet
  return ($LASTEXITCODE -ne 0)
}

if (-not $DryRun) {
  $name = (& git config user.name)
  $email = (& git config user.email)
  if (-not $name -or -not $email) {
    Write-Host "Set your git identity first:" -ForegroundColor Yellow
    Write-Host '  git config user.name "Your Name"'
    Write-Host '  git config user.email "you@example.com"'
    exit 1
  }
  if (Test-StagedChanges) {
    Write-Host "Something is already staged. Commit or unstage it (git reset) before running this script." -ForegroundColor Yellow
    exit 1
  }
}

$doneSubjects = @(& git log --format=%s 2>$null)
$pending = @($Parts | Where-Object { $doneSubjects -notcontains $_.Subject })
if ($pending.Count -eq 0) {
  Write-Host "All parts are committed." -ForegroundColor Green
} else {
  $take = if ($All) { $pending.Count } else { [Math]::Min($Count, $pending.Count) }
  $committed = 0

  foreach ($part in ($pending | Select-Object -First $take)) {
    $existing = @($part.Paths | Where-Object { Test-Path $_ })

    if ($DryRun) {
      Write-Host "`n[would commit] $($part.Subject)" -ForegroundColor Cyan
      if ($part.RemoveAll) {
        $tracked = @(& git ls-files).Count
        Write-Host "  removes $tracked old tracked file(s), keeps: $($existing -join ', ')"
      } elseif ($existing.Count -gt 0) {
        & git status --short --untracked-files=all -- @existing
      } else {
        Write-Host "  (nothing to commit)"
      }
      continue
    }

    if ($committed -gt 0 -and $IntervalMinutes -gt 0) {
      Write-Host "Waiting $IntervalMinutes minute(s) before the next part..." -ForegroundColor DarkGray
      Start-Sleep -Seconds ($IntervalMinutes * 60)
    }

    if ($part.RemoveAll) { Invoke-Git rm -r --cached -q --ignore-unmatch . }
    foreach ($path in $existing) { Invoke-Git add -A -- $path }

    if (-not (Test-StagedChanges)) {
      Write-Host "Skipped (nothing to commit): $($part.Subject)" -ForegroundColor DarkGray
      continue
    }

    $messageFile = Join-Path ([IO.Path]::GetTempPath()) "pp360-commit-msg.txt"
    $message = "$($part.Subject)`n`n$($part.Body)`n"
    [IO.File]::WriteAllText($messageFile, $message, (New-Object Text.UTF8Encoding $false))
    Invoke-Git commit -q -F $messageFile
    Remove-Item $messageFile -ErrorAction SilentlyContinue
    Write-Host "$(Get-Date -Format 'HH:mm') Committed: $($part.Subject)" -ForegroundColor Green
    $committed++

    if (-not $NoPush) {
      Invoke-Git push -q origin main
      Write-Host "$(Get-Date -Format 'HH:mm') Pushed to origin/main." -ForegroundColor Green
    }
  }

  $left = $pending.Count - $take
  if ($left -gt 0) { Write-Host "`n$left part(s) left. Run the script again to upload the next one." }
}

$stillPending = @($Parts | Where-Object { @(& git log --format=%s) -notcontains $_.Subject })
if (-not $DryRun -and $stillPending.Count -eq 0) {
  $leftover = @(& git status --short --untracked-files=all)
  if ($leftover.Count -gt 0) {
    Write-Host "`nNot in any part yet (work in progress, left uncommitted):" -ForegroundColor DarkGray
    $leftover | Select-Object -First 20 | ForEach-Object { Write-Host "  $_" }
  }
}
