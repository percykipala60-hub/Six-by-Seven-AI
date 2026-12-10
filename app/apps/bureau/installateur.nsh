; Page « Scripts de Six » de l'installateur (electron-builder.config.cjs, nsis.include), après le choix du dossier
; d'installation. Pour fabriquer un document, une image ou une pièce, Six écrit parfois un programme (script) : la
; personne ne reçoit que le résultat, et choisit ici si ces scripts sont gardés dans un dossier à part (et lequel) ou
; effacés après chaque tâche. Le choix va dans HKCU\Software\Six (GarderScripts, DossierScripts), relu par l'app à
; chaque tâche (main.cjs, reglageScripts). Une mise à jour silencieuse (/S) ne montre pas la page : le choix reste.
!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
  Var SixCase
  Var SixChamp
  Var SixBouton
  Var SixGarder
  Var SixDossier

  Function SixScriptsPage
    ClearErrors
    ReadRegDWORD $SixGarder HKCU "Software\Six" "GarderScripts"
    ${If} ${Errors}
      StrCpy $SixGarder 1
    ${EndIf}
    ReadRegStr $SixDossier HKCU "Software\Six" "DossierScripts"
    ${If} $SixDossier == ""
      StrCpy $SixDossier "$DOCUMENTS\Six\Scripts de Six"
    ${EndIf}
    ; Titre de la page (en-tête de l'assistant ; la macro MUI_HEADER_TEXT n'est pas encore chargée ici).
    GetDlgItem $0 $HWNDPARENT 1037
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Scripts de Six"
    GetDlgItem $0 $HWNDPARENT 1038
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Les programmes que Six écrit pour fabriquer vos fichiers"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 40u "Pour créer un document, une image ou une pièce, Six écrit parfois un petit programme (un script). Vous recevez toujours seulement le résultat. Ces scripts peuvent être gardés dans un dossier à part, ou effacés après chaque tâche."
    Pop $0
    ${NSD_CreateCheckbox} 0 46u 100% 12u "Garder les scripts de Six dans ce dossier :"
    Pop $SixCase
    ${If} $SixGarder == 1
      ${NSD_Check} $SixCase
    ${EndIf}
    ${NSD_OnClick} $SixCase SixScriptsClic
    ${NSD_CreateDirRequest} 0 62u 74% 13u "$SixDossier"
    Pop $SixChamp
    ${NSD_CreateBrowseButton} 76% 61u 24% 15u "Parcourir..."
    Pop $SixBouton
    ${NSD_OnClick} $SixBouton SixScriptsParcourir
    Call SixScriptsActiver
    nsDialogs::Show
  FunctionEnd

  Function SixScriptsActiver
    ${NSD_GetState} $SixCase $0
    ${If} $0 == ${BST_CHECKED}
      EnableWindow $SixChamp 1
      EnableWindow $SixBouton 1
    ${Else}
      EnableWindow $SixChamp 0
      EnableWindow $SixBouton 0
    ${EndIf}
  FunctionEnd

  Function SixScriptsClic
    Pop $0 ; fenêtre de la case
    Call SixScriptsActiver
  FunctionEnd

  Function SixScriptsParcourir
    Pop $0 ; fenêtre du bouton
    ${NSD_GetText} $SixChamp $1
    nsDialogs::SelectFolderDialog "Dossier des scripts de Six" "$1"
    Pop $1
    ${If} $1 != error
      ${NSD_SetText} $SixChamp "$1"
    ${EndIf}
  FunctionEnd

  Function SixScriptsQuitter
    ${NSD_GetState} $SixCase $0
    ${NSD_GetText} $SixChamp $1
    ${If} $0 == ${BST_CHECKED}
      ${If} $1 == ""
        MessageBox MB_ICONEXCLAMATION|MB_OK "Choisissez un dossier pour les scripts de Six, ou décochez la case."
        Abort
      ${EndIf}
      WriteRegDWORD HKCU "Software\Six" "GarderScripts" 1
    ${Else}
      WriteRegDWORD HKCU "Software\Six" "GarderScripts" 0
    ${EndIf}
    WriteRegStr HKCU "Software\Six" "DossierScripts" "$1"
  FunctionEnd
!endif

!macro customPageAfterChangeDir
  Page custom SixScriptsPage SixScriptsQuitter
!macroend
