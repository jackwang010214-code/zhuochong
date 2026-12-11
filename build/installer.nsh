; 安装时让桌宠从干净的 v2 配置目录启动，避免旧 Chromium 配置导致静默退出。
!macro preInit
  !ifndef BUILD_UNINSTALLER
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/riskpet-headless" $R1
    ${IfNot} ${Errors}
      SetSilent silent
    ${EndIf}
  !endif
!macroend

!macro customInit
  !ifndef BUILD_UNINSTALLER
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/riskpet-headless" $R1
    ${IfNot} ${Errors}
      SetSilent silent
      ; Probe AFTER normal .onInit checks, but before any installation section.
      ClearErrors
      ${GetOptions} $R0 "/riskpet-probe=" $R1
      ${IfNot} ${Errors}
        ${If} ${Silent}
          WriteINIStr "$R1" "RiskPet" "Silent" "1"
        ${Else}
          WriteINIStr "$R1" "RiskPet" "Silent" "0"
        ${EndIf}
        SetErrorLevel 0
        Quit
      ${EndIf}
    ${EndIf}
  !endif
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "欢迎安装工单风险桌宠"
  !define MUI_WELCOMEPAGE_TEXT "把风险提醒和陪伴带到桌面。$\r$\n$\r$\n接下来可以选择安装用户及安装目录，例如 D:\Applications\工单风险桌宠。$\r$\n$\r$\n点击“下一步”继续。"
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customInstall
  WriteRegExpandStr HKCU "Environment" "RISKPET_USER_DATA" "$APPDATA\risk-pet-app-v2"
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "RiskPet"
  DeleteRegValue HKCU "Environment" "RISKPET_USER_DATA"
!macroend
