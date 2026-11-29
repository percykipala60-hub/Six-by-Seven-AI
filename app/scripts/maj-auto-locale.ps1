# Mise à jour automatique de la copie locale de Six (lancée toutes les 5 minutes par le Planificateur de tâches).
# Règle : on ne prend QUE ce qui tourne déjà en ligne et y répond. Les nouveautés poussées sur GitHub (par Dyan ou
# d'autres) n'arrivent ici qu'une fois déployées sur app.sixbysevenai.com et le site en bonne santé.
#   1) le site en ligne répond (page d'accueil + /api/version) ;
#   2) son commit déployé est connu de GitHub (git fetch) et pas déjà dans la copie locale ;
#   3) fusion de CE commit (pas au-delà) dans la branche locale ; en cas de conflit : annulation, rien n'est écrasé ;
#   4) dépendances réinstallées si elles ont changé ; l'app de bureau est relancée pour charger la nouvelle version.
# Journal : app/scripts/maj-auto-locale.log (les 500 dernières lignes).
param([string]$Site = 'https://app.sixbysevenai.com')
$ErrorActionPreference = 'Stop'
$depot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$journal = Join-Path $PSScriptRoot 'maj-auto-locale.log'

function Noter([string]$m) {
  $ligne = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m"
  Add-Content -Path $journal -Value $ligne -Encoding UTF8
  $l = Get-Content $journal -Encoding UTF8 -ErrorAction SilentlyContinue
  if ($l.Count -gt 500) { $l | Select-Object -Last 500 | Set-Content $journal -Encoding UTF8 }
}
function Depot([string[]]$a) {
  $ErrorActionPreference = 'Continue'   # git écrit ses messages sur stderr : ce ne sont pas des erreurs
  $sortie = & git.exe -C $depot @a 2>&1
  return @{ code = $LASTEXITCODE; texte = ($sortie | Out-String).Trim() }
}

# Une seule exécution à la fois.
$verrou = Join-Path $env:TEMP 'six-maj-auto.lock'
if ((Test-Path $verrou) -and ((Get-Date) - (Get-Item $verrou).LastWriteTime).TotalMinutes -lt 20) { exit 0 }
Set-Content $verrou $PID
try {
  # 1) Le site en ligne marche-t-il ?
  try {
    $accueil = Invoke-WebRequest -UseBasicParsing "$Site/" -TimeoutSec 20
    $version = Invoke-RestMethod "$Site/api/version" -TimeoutSec 20
  } catch { Noter "En attente : le site en ligne ne répond pas ($($_.Exception.Message))."; exit 0 }
  if ($accueil.StatusCode -ne 200 -or -not $version.ok) { Noter 'En attente : le site en ligne ne va pas bien.'; exit 0 }
  $commit = [string]$version.commit
  if ($commit -notmatch '^[0-9a-f]{7,40}$') { exit 0 }   # version inconnue (déploiement d'avant cette règle)

  # 2) Ce commit est-il nouveau pour la copie locale ?
  [void](Depot @('fetch', '-q', 'origin'))
  if ((Depot @('cat-file', '-e', "$commit^{commit}")).code -ne 0) { Noter "En attente : le commit en ligne $commit n'est pas encore sur GitHub."; exit 0 }
  if ((Depot @('merge-base', '--is-ancestor', $commit, 'HEAD')).code -eq 0) { exit 0 }   # déjà à jour

  # 3) Fusion, sans jamais écraser un travail local.
  $avant = (Depot @('rev-parse', 'HEAD')).texte
  $fusion = Depot @('merge', '--no-edit', '-m', "Mise à jour automatique : version en ligne $($commit.Substring(0,7))", $commit)
  if ($fusion.code -ne 0) {
    [void](Depot @('merge', '--abort'))
    Noter "ANNULÉE : conflit avec des modifications locales en fusionnant $($commit.Substring(0,7)). Rien n'a été changé. $($fusion.texte)"
    exit 0
  }
  $changes = (Depot @('diff', '--name-only', $avant, 'HEAD')).texte -split "`n"
  Noter "Mise à jour : $($avant.Substring(0,7)) -> version en ligne $($commit.Substring(0,7)) ($($changes.Count) fichier(s))."

  # 4) Dépendances, puis l'app de bureau relancée sur la nouvelle version.
  if ($changes | Where-Object { $_ -match 'pnpm-lock\.yaml|package\.json' }) {
    Push-Location (Join-Path $depot 'app')
    try { & npx --yes pnpm@10.28.0 install --frozen-lockfile *> $null; Noter 'Dépendances réinstallées.' }
    catch { Noter "Dépendances : échec ($($_.Exception.Message))." }
    finally { Pop-Location }
  }
  $electron = Get-Process electron -ErrorAction SilentlyContinue
  if ($electron) {
    $exe = ($electron | Select-Object -First 1).Path
    $electron | Stop-Process -Force
    Start-Sleep -Seconds 1
    $env:SIX_URL = 'http://localhost:3000/cosinus'
    Start-Process $exe -ArgumentList '.' -WorkingDirectory (Join-Path $depot 'app\apps\bureau')
    Noter 'App de bureau relancée sur la nouvelle version.'
  }
} finally {
  Remove-Item $verrou -ErrorAction SilentlyContinue
}
