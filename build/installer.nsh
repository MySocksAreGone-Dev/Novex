; Novex Client NSIS customisations (picked up automatically by electron-builder).
;
; electron-builder's stock CHECK_APP_RUNNING treats *any* process whose path
; starts with $INSTDIR as "Novex Client is running" and runs even on a first
; install. That prefix match produced a false "Novex Client is running" prompt
; before Novex was ever installed, blocking installation.
;
; This replacement only reports Novex as running when:
;   1. $INSTDIR\novex.exe actually exists (nothing installed => nothing running), and
;   2. a process's executable path is exactly $INSTDIR\novex.exe.
; The path is handed to PowerShell through an environment variable, so install
; folders containing quotes or other special characters cannot break the command.
; The macro is used by both the installer and the uninstaller.

!macro novexFindApp _RETURN
  ; Result: 0 = running, 1 = not running.
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { $$p = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { $$_.ExecutablePath -and ($$_.ExecutablePath -ieq $$env:NOVEX_APP_EXE) }); if ($$p.Count -gt 0) { exit 0 } else { exit 1 } } catch { exit 2 }"`
  Pop ${_RETURN}
  ${If} ${_RETURN} != 0
  ${AndIf} ${_RETURN} != 1
    ; PowerShell/CIM unavailable: fall back to an exact image-name match for the current user.
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop ${_RETURN}
    ${If} ${_RETURN} != 0
      StrCpy ${_RETURN} 1
    ${EndIf}
  ${EndIf}
!macroend

!macro novexKillApp
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "Get-CimInstance -ClassName Win32_Process | Where-Object { $$_.ExecutablePath -and ($$_.ExecutablePath -ieq $$env:NOVEX_APP_EXE) } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"`
  Pop $R2
  ${If} $R2 != 0
    nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /T /FI "USERNAME eq %USERNAME%" /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R2
  ${EndIf}
!macroend

!macro customCheckAppRunning
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ; Normalise 8.3 short names so the exact path comparison matches Windows' process paths.
    StrCpy $R3 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    System::Call 'kernel32::GetLongPathName(t R3, t .R4, i ${NSIS_MAX_STRLEN}) i .R5'
    ${If} $R5 > 0
      StrCpy $R3 $R4
    ${EndIf}
    System::Call 'kernel32::SetEnvironmentVariable(t "NOVEX_APP_EXE", t R3)'

    !insertmacro novexFindApp $R0
    ${If} $R0 == 0
    ${AndIf} ${isUpdated}
      ; Give an updating app a moment to exit on its own.
      Sleep 1500
      !insertmacro novexFindApp $R0
    ${EndIf}

    ${If} $R0 == 0
      ${IfNot} ${isUpdated}
        MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK novex_close_app
        Quit
      ${EndIf}

      novex_close_app:
      DetailPrint "$(appClosing)"
      StrCpy $R1 0

      novex_close_loop:
        IntOp $R1 $R1 + 1
        !insertmacro novexKillApp
        Sleep 1000
        !insertmacro novexFindApp $R0
        ${If} $R0 == 0
          ${If} $R1 < 3
            Sleep 1000
            Goto novex_close_loop
          ${EndIf}
          MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY novex_close_loop
          Quit
        ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
