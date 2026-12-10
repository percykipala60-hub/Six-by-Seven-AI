# Mise à jour du code de Six (mise-a-jour.cjs, type « code ») : lancé par Six juste avant de quitter, depuis une copie
# rangée dans le dossier des mises à jour (le fichier d'origine est dans app.asar.unpacked, qui est remplacé).
# 1. attend que Six soit fermé (tous ses processus de ce dossier) ;
# 2. extrait l'archive (vérifiée par Six : empreinte sha512) ;
# 3. remplace resources\app.asar et resources\app.asar.unpacked ; l'ancien code est gardé à côté et remis en place
#    si quoi que ce soit échoue ; Electron et le SDK (resources\claude) ne sont jamais touchés ;
# 4. relance Six (caché près de l'horloge avec -Cache), sauf avec -SansRelance (essais).
param(
  [Parameter(Mandatory = $true)][int]$Processus,
  [Parameter(Mandatory = $true)][string]$Archive,
  [Parameter(Mandatory = $true)][string]$Ressources,
  [Parameter(Mandatory = $true)][string]$App,
  [switch]$Cache,
  [switch]$SansRelance
)
$ErrorActionPreference = 'Stop'
$journal = Join-Path (Split-Path -Parent $Archive) 'appliquer-code.log'
function Noter([string]$texte) {
  Add-Content -LiteralPath $journal -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $texte) -Encoding utf8
}
function Relancer {
  if ($SansRelance) { return }
  if ($Cache) { Start-Process -FilePath $App -ArgumentList '--six-cache' } else { Start-Process -FilePath $App }
}

$asar = Join-Path $Ressources 'app.asar'
$depl = Join-Path $Ressources 'app.asar.unpacked'
$ancienAsar = "$asar.ancien"
$ancienDepl = "$depl.ancien"
$extrait = Join-Path ([IO.Path]::GetTempPath()) ("six-code-" + [Guid]::NewGuid().ToString('N'))

try {
  Noter "début : $Archive"
  # 1. Six fermé : le processus qui a lancé ce script, puis tout Six.exe de ce dossier (fenêtres, aides).
  try { Wait-Process -Id $Processus -Timeout 60 -ErrorAction SilentlyContinue } catch {}
  $limite = (Get-Date).AddSeconds(60)
  while ((Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $App }) -and (Get-Date) -lt $limite) {
    Start-Sleep -Milliseconds 500
  }

  # 2. Archive extraite à part : rien n'est touché tant qu'elle n'est pas complète.
  Expand-Archive -LiteralPath $Archive -DestinationPath $extrait -Force
  if (-not (Test-Path -LiteralPath (Join-Path $extrait 'app.asar') -PathType Leaf)) { throw 'archive sans app.asar' }

  # 3. Remplacement, l'ancien code gardé (quelques essais : un fichier peut rester ouvert un instant).
  Remove-Item -LiteralPath $ancienAsar, $ancienDepl -Recurse -Force -ErrorAction SilentlyContinue
  $essais = 0
  while ($true) {
    try {
      Rename-Item -LiteralPath $asar -NewName 'app.asar.ancien'
      break
    } catch {
      $essais++
      if ($essais -ge 20) { throw }
      Start-Sleep -Milliseconds 500
    }
  }
  if (Test-Path -LiteralPath $depl) { Rename-Item -LiteralPath $depl -NewName 'app.asar.unpacked.ancien' }
  try {
    Move-Item -LiteralPath (Join-Path $extrait 'app.asar') -Destination $asar
    $nouveauDepl = Join-Path $extrait 'app.asar.unpacked'
    if (Test-Path -LiteralPath $nouveauDepl) { Move-Item -LiteralPath $nouveauDepl -Destination $depl }
  } catch {
    # Échec au milieu : l'ancien code revient tel quel.
    Remove-Item -LiteralPath $asar, $depl -Recurse -Force -ErrorAction SilentlyContinue
    Rename-Item -LiteralPath $ancienAsar -NewName 'app.asar'
    if (Test-Path -LiteralPath $ancienDepl) { Rename-Item -LiteralPath $ancienDepl -NewName 'app.asar.unpacked' }
    throw
  }
  Remove-Item -LiteralPath $ancienAsar, $ancienDepl -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $Archive -Force -ErrorAction SilentlyContinue
  Noter 'code remplacé'
} catch {
  Noter ("échec : " + $_.Exception.Message)
} finally {
  Remove-Item -LiteralPath $extrait -Recurse -Force -ErrorAction SilentlyContinue
  Relancer
}
