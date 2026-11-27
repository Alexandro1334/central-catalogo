!ifndef BUILD_UNINSTALLER
!include nsDialogs.nsh
Var DialogMode
Var RadioAtualizar
Var RadioReparar

!macro customPageAfterChangeDir
  Page custom PageModoManutencao PageModoManutencaoLeave
!macroend

Function PageModoManutencao
  IfFileExists "$INSTDIR\*.exe" +2 0
    Abort

  nsDialogs::Create 1018
  Pop $DialogMode
  StrCmp $DialogMode "error" 0 +2
    Abort

  ${NSD_CreateLabel} 0 0 100% 24u "Uma instalacao do Central Catalogo ja foi encontrada nesta pasta. Escolha o que deseja fazer:"
  Pop $0

  ${NSD_CreateRadioButton} 10u 34u 90% 14u "Atualizar para a nova versao (mantem seus catalogos e imagens)"
  Pop $RadioAtualizar
  ${NSD_Check} $RadioAtualizar

  ${NSD_CreateRadioButton} 10u 56u 90% 14u "Reparar instalacao (reinstala os arquivos do programa sem apagar seus dados)"
  Pop $RadioReparar

  ${NSD_CreateLabel} 10u 84u 90% 28u "Seus catalogos, banco de produtos e imagens de backup nunca sao removidos durante a atualizacao ou reparo."
  Pop $0

  nsDialogs::Show
FunctionEnd

Function PageModoManutencaoLeave
  ${NSD_GetState} $RadioReparar $0
FunctionEnd
!endif
