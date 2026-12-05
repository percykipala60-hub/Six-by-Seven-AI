# Exécuteur du langage SixCAO (voir LANGAGE.md) : construit chaque programme de pièce dans SolidWorks, mesure la
# pièce (volume, aire, boîte englobante, nombre de corps) et la compare à « attendu ».
#   Une pièce :  .\executer-cao.ps1 -Entree piece.json [-Enregistrer dossier]   (la pièce reste ouverte)
#   En lot :     .\executer-cao.ps1 -Entree pieces.jsonl -Resultats resultats.jsonl   (chaque pièce est refermée)
# Une ligne JSON de résultat par pièce sur la sortie (et dans -Resultats).
# Attention : PowerShell ne distingue pas les majuscules des noms de variables ($L = $l) : noms tous différents.
# PowerShell ne lit pas la description des commandes de SolidWorks : tout passe par des appels directs (IDispatch).
param(
  [Parameter(Mandatory)] [string]$Entree,
  [string]$Resultats,
  [string]$Enregistrer
)
$ErrorActionPreference = 'Stop'
# Messages en UTF-8 (sinon « Pièce », « refusé » arrivent cassés dans Six).
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$LIAISON = [Reflection.BindingFlags]
function Appel($o, [string]$n, [object[]]$a = @()) { [System.__ComObject].InvokeMember($n, $LIAISON::InvokeMethod, $null, $o, $a) }
function Lire($o, [string]$n) { [System.__ComObject].InvokeMember($n, $LIAISON::GetProperty, $null, $o, $null) }
function Ecrire($o, [string]$n, $v) { [void][System.__ComObject].InvokeMember($n, $LIAISON::SetProperty, $null, $o, @($v)) }
function M($mm) { [double]$mm / 1000.0 }

$sw = New-Object -ComObject SldWorks.Application
Ecrire $sw 'Visible' $true
# SolidWorks confié à la personne : il reste ouvert quand ce programme se termine (sinon il se ferme avec lui).
try { Ecrire $sw 'UserControl' $true } catch { }

# Mettre la fenêtre de SolidWorks au premier plan, agrandie (pour que la personne voie la pièce).
Add-Type -Namespace Six -Name Fenetre -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
'@
function AuPremierPlan {
  # SolidWorks lancé par programme démarre réduit : on attend sa fenêtre, on la restaure, puis on l'agrandit.
  for ($i = 0; $i -lt 20; $i++) {
    $p = Get-Process sldworks -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if ($p) {
      $h = $p.MainWindowHandle
      [void][Six.Fenetre]::ShowWindow($h, 9)   # 9 = restaurer
      Start-Sleep -Milliseconds 400
      [void][Six.Fenetre]::ShowWindow($h, 3)   # 3 = agrandir
      # Windows n'autorise le premier plan qu'après une touche : une pression d'Alt débloque SetForegroundWindow.
      [Six.Fenetre]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [Six.Fenetre]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
      [void][Six.Fenetre]::SetForegroundWindow($h)
      Start-Sleep -Milliseconds 300
      if (-not [Six.Fenetre]::IsIconic($h)) { return }
    }
    Start-Sleep -Milliseconds 500
  }
}

$modele = Appel $sw 'GetUserPreferenceStringValue' @(8)
if (-not $modele) { throw 'Aucun modèle de pièce par défaut dans SolidWorks.' }
$INDEX_PLANS = @{ face = 0; dessus = 1; droite = 2 }

function Plans($doc) {
  $liste = @()
  $f = Appel $doc 'FirstFeature'
  while ($f -and $liste.Count -lt 3) {
    if ((Appel $f 'GetTypeName2') -eq 'RefPlane') { $liste += , $f }
    $f = Appel $f 'GetNextFeature'
  }
  return , $liste
}

function Esquisse($doc, $plans, $op) {
  $nom = if ($op.plan) { [string]$op.plan } else { 'face' }
  if (-not $INDEX_PLANS.ContainsKey($nom)) { throw "Plan inconnu : $nom" }
  [void](Appel $doc 'ClearSelection2' @($true))
  if (-not (Appel $plans[$INDEX_PLANS[$nom]] 'Select2' @($false, 0))) { throw "Plan $nom non sélectionnable" }
  $sk = Lire $doc 'SketchManager'
  Ecrire $sk 'AddToDB' $true          # pas d'aimantation ni de relations automatiques
  Ecrire $sk 'DisplayWhenAdded' $false
  [void](Appel $sk 'InsertSketch' @($true))
  foreach ($el in $op.elements) {
    switch ([string]$el.type) {
      'rectangle' {
        $cx = M $el.centre[0]; $cy = M $el.centre[1]
        $r = Appel $sk 'CreateCenterRectangle' @($cx, $cy, 0.0, ($cx + (M $el.largeur) / 2), ($cy + (M $el.hauteur) / 2), 0.0)
        if (-not $r) { throw 'Rectangle refusé' }
      }
      'cercle' {
        $c = Appel $sk 'CreateCircleByRadius' @((M $el.centre[0]), (M $el.centre[1]), 0.0, ((M $el.diametre) / 2))
        if (-not $c) { throw 'Cercle refusé' }
      }
      'polygone' {
        $pts = @($el.points)
        if ($pts.Count -lt 3) { throw 'Polygone : au moins 3 points' }
        for ($i = 0; $i -lt $pts.Count; $i++) {
          $p1 = $pts[$i]; $p2 = $pts[($i + 1) % $pts.Count]
          $seg = Appel $sk 'CreateLine' @((M $p1[0]), (M $p1[1]), 0.0, (M $p2[0]), (M $p2[1]), 0.0)
          if (-not $seg) { throw 'Segment de polygone refusé' }
        }
      }
      'arc' {
        # Arc de cercle : centre, rayon, angles de début et de fin en degrés (sens trigonométrique).
        $cx = M $el.centre[0]; $cy = M $el.centre[1]; $r = (M $el.rayon)
        $a1 = [double]$el.debut * [math]::PI / 180; $a2 = [double]$el.fin * [math]::PI / 180
        $arc = Appel $sk 'CreateArc' @($cx, $cy, 0.0, ($cx + $r * [math]::Cos($a1)), ($cy + $r * [math]::Sin($a1)), 0.0,
          ($cx + $r * [math]::Cos($a2)), ($cy + $r * [math]::Sin($a2)), 0.0, [int16]1)
        if (-not $arc) { throw 'Arc refusé' }
      }
      'ligne' {
        $l1 = Appel $sk 'CreateLine' @((M $el.de[0]), (M $el.de[1]), 0.0, (M $el.a[0]), (M $el.a[1]), 0.0)
        if (-not $l1) { throw 'Ligne refusée' }
      }
      'axe' {
        # Axe de révolution (ligne de construction) : la révolution tourne autour de lui.
        $ax = Appel $sk 'CreateCenterLine' @((M $el.de[0]), (M $el.de[1]), 0.0, (M $el.a[0]), (M $el.a[1]), 0.0)
        if (-not $ax) { throw 'Axe refusé' }
      }
      default { throw "Élément inconnu : $($el.type)" }
    }
  }
  Ecrire $sk 'AddToDB' $false
  Ecrire $sk 'DisplayWhenAdded' $true
  [void](Appel $sk 'InsertSketch' @($true))
  return (Appel $doc 'FeatureByPositionReverse' @(0))
}

function Volume($doc, $esquisse, $op, [bool]$enlever) {
  if (-not $esquisse) { throw "$($op.op) sans esquisse avant" }
  [void](Appel $doc 'ClearSelection2' @($true))
  [void](Appel $esquisse 'Select2' @($false, 0))
  $fm = Lire $doc 'FeatureManager'
  $depart = if ($op.depart) { M $op.depart } else { 0.0 }
  $t0 = if ($depart -ne 0) { 3 } else { 0 }               # swStartOffset / swStartSketchPlane
  $inv = [bool]$op.inverser
  if ($enlever -and $op.traversant) {
    # À travers tout, dans les deux sens : marche quel que soit le côté de la matière.
    $sd = $false; $t1 = 1; $t2 = 1; $d1 = 0.01; $d2 = 0.01
  } elseif ($op.symetrique) {
    $sd = $true; $t1 = 6; $t2 = 0; $d1 = M $op.profondeur; $d2 = 0.0   # swEndCondMidPlane
  } else {
    if (-not $op.profondeur) { throw "$($op.op) : profondeur manquante" }
    $sd = $true; $t1 = 0; $t2 = 0; $d1 = M $op.profondeur; $d2 = 0.0
  }
  if ($enlever) {
    # SolidWorks enlève par défaut vers l'arrière du plan : on l'aligne sur l'extrusion (vers l'avant, sauf « inverser »).
    $f = Appel $fm 'FeatureCut4' @($sd, $false, (-not $inv), $t1, $t2, $d1, $d2, $false, $false, $false, $false,
      0.0, 0.0, $false, $false, $false, $false, $false, $true, $true, $true, $true, $false, $t0, $depart, $false, $false)
  } else {
    $f = Appel $fm 'FeatureExtrusion3' @($sd, $false, $inv, $t1, $t2, $d1, $d2, $false, $false, $false, $false,
      0.0, 0.0, $false, $false, $false, $false, $true, $true, $true, $t0, $depart, $false)
  }
  if (-not $f) { throw "$($op.op) refusé par SolidWorks" }
}

function Revolution($doc, $esquisse, $op) {
  # Fait tourner la dernière esquisse (profil fermé + un « axe ») autour de son axe, de « angle » degrés (360 par défaut).
  if (-not $esquisse) { throw 'revolution sans esquisse avant' }
  [void](Appel $doc 'ClearSelection2' @($true))
  [void](Appel $esquisse 'Select2' @($false, 0))
  $angle = if ($op.angle) { [double]$op.angle * [math]::PI / 180 } else { 2 * [math]::PI }
  $fm = Lire $doc 'FeatureManager'
  $f = Appel $fm 'FeatureRevolve2' @($true, $true, $false, [bool]$op.enlever, $false, $false, 0, 0, $angle, 0.0,
    $false, $false, 0.0, 0.0, 0, 0.0, 0.0, $true, $true, $true)
  if (-not $f) { throw 'revolution refusée par SolidWorks' }
}

function Construire($prog) {
  $res = [ordered]@{ id = $prog.id; ok = $false; volume_cm3 = $null; aire_cm2 = $null; boite_mm = $null; centre_mm = $null
    corps = 0; verification = 'sans_attendu'; erreur = $null; etape = $null }
  $doc = Appel $sw 'NewDocument' @($modele, 0, 0.0, 0.0)
  if (-not $doc) { $res.erreur = 'Pièce non créée'; return @($res, $null) }
  try {
    $plans = Plans $doc
    $esq = $null; $n = 0
    foreach ($op in $prog.operations) {
      $n++; $res.etape = $n
      switch ([string]$op.op) {
        'esquisse' { $esq = Esquisse $doc $plans $op }
        'extrusion' { Volume $doc $esq $op $false }
        'enlevement' { Volume $doc $esq $op $true }
        'revolution' { Revolution $doc $esq $op }
        default { throw "Opération inconnue : $($op.op)" }
      }
    }
    $res.etape = $null
    $corps = Appel $doc 'GetBodies2' @(0, $true)
    $res.corps = if ($corps) { @($corps).Count } else { 0 }
    $mp = Appel (Lire $doc 'Extension') 'CreateMassProperty'
    $res.volume_cm3 = [math]::Round((Lire $mp 'Volume') * 1e6, 3)
    $res.aire_cm2 = [math]::Round((Lire $mp 'SurfaceArea') * 1e4, 3)
    $cg = Lire $mp 'CenterOfMass'
    $res.centre_mm = @($cg | ForEach-Object { [math]::Round($_ * 1000, 3) })
    # Boîte du solide lui-même (GetPartBox compterait aussi les esquisses inutilisées).
    $bt = if ($corps) { Appel (@($corps)[0]) 'GetBodyBox' } else { Appel $doc 'GetPartBox' @($true) }
    $res.boite_mm = @(
      [math]::Round([math]::Abs($bt[3] - $bt[0]) * 1000, 3),
      [math]::Round([math]::Abs($bt[4] - $bt[1]) * 1000, 3),
      [math]::Round([math]::Abs($bt[5] - $bt[2]) * 1000, 3))
    $res.ok = ($res.corps -eq 1 -and $res.volume_cm3 -gt 0)
    if (-not $res.ok) { $res.erreur = "Pièce invalide : $($res.corps) corps solide(s)" }
    $att = $prog.attendu
    if ($att -and $res.ok) {
      $bon = $true
      if ($null -ne $att.volume_cm3) {
        $bon = $bon -and ([math]::Abs($res.volume_cm3 - $att.volume_cm3) -le [math]::Max(0.005 * [math]::Abs($att.volume_cm3), 0.001))
      }
      if ($att.boite_mm) {
        $m = @($res.boite_mm | Sort-Object -Descending); $a = @($att.boite_mm | Sort-Object -Descending)
        for ($i = 0; $i -lt 3; $i++) { $bon = $bon -and ([math]::Abs($m[$i] - $a[$i]) -le 0.05) }
      }
      $res.verification = if ($bon) { 'reussie' } else { 'echec' }
    } elseif ($att) { $res.verification = 'echec' }
  } catch {
    $res.erreur = $_.Exception.Message
  }
  return @($res, $doc)
}

# Programmes : un fichier .json (une pièce) ou .jsonl (une pièce par ligne).
$texte = Get-Content -Raw -Encoding UTF8 $Entree
$programmes = if ($Entree -match '\.jsonl$') {
  @($texte -split "`n" | Where-Object { $_.Trim() } | ForEach-Object { $_ | ConvertFrom-Json })
} else { @($texte | ConvertFrom-Json) }
$lot = $programmes.Count -gt 1
if ($Resultats) { Set-Content -Encoding UTF8 $Resultats '' }
if ($Enregistrer) { New-Item -ItemType Directory -Force $Enregistrer | Out-Null }

foreach ($prog in $programmes) {
  $res, $doc = Construire $prog
  if ($doc -and $Enregistrer -and $res.ok) {
    $nom = ([string]$prog.id -replace '[^\w-]', '_')
    [void](Appel $doc 'SaveAs3' @([IO.Path]::GetFullPath((Join-Path $Enregistrer "$nom.SLDPRT")), 0, 1))
  }
  if ($doc -and $lot) { Appel $sw 'CloseDoc' @((Appel $doc 'GetTitle')) | Out-Null }
  elseif ($doc) {
    # Une seule pièce demandée : elle reste ouverte, en vue isométrique, cadrée, et SolidWorks passe devant.
    try { [void](Appel $doc 'ShowNamedView2' @('', 7)) } catch { }   # 7 = vue isométrique
    [void](Appel $doc 'ViewZoomtofit2')
    AuPremierPlan
    # SolidWorks finit parfois de démarrer après coup et remet sa taille : seconde passe un peu plus tard.
    Start-Sleep -Milliseconds 1500
    AuPremierPlan
    [void](Appel $doc 'ViewZoomtofit2')
  }
  $ligne = $res | ConvertTo-Json -Compress
  Write-Output $ligne
  if ($Resultats) { Add-Content -Encoding UTF8 $Resultats $ligne }
}
