; Included by electron-builder in the Windows installer.
; The links of the catalog site (agenteca://open?package=…) open the app as soon as it is installed,
; without waiting for its first launch, and they no longer point to a missing program once it is
; uninstalled. The app writes the same key itself when it starts (registerLinks in src/main.ts).

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\agenteca" "" "URL:agenteca"
  WriteRegStr SHELL_CONTEXT "Software\Classes\agenteca" "URL Protocol" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\agenteca\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro customUnInstall
  ; An update uninstalls the previous version first: the links stay.
  ${ifNot} ${isUpdated}
    DeleteRegKey SHELL_CONTEXT "Software\Classes\agenteca"
    DeleteRegKey HKCU "Software\Classes\agenteca"
  ${endIf}
!macroend
