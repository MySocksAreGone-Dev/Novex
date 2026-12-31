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
;
; PowerShell answers with exit codes 10 (yes) and 11 (no) rather than 0 and 1. Wine's
; powershell.exe is a stub that exits 0 whatever it is asked, which used to read as
; "Novex is running" and blocked installs and upgrades on Linux. Any other code means
; PowerShell gave no answer, so tasklist/taskkill are used instead.

!macro novexFindApp _RETURN
  ; Result: 0 = running, 1 = not running.
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { $$p = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { $$_.ExecutablePath -and ($$_.ExecutablePath -ieq $$env:NOVEX_APP_EXE) }); if ($$p.Count -gt 0) { exit 10 } else { exit 11 } } catch { exit 12 }"`
  Pop ${_RETURN}
  ${If} ${_RETURN} == 10
    StrCpy ${_RETURN} 0
  ${ElseIf} ${_RETURN} == 11
    StrCpy ${_RETURN} 1
  ${Else}
    ; PowerShell/CIM unavailable: fall back to an exact image-name match for the current user.
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop ${_RETURN}
    ${If} ${_RETURN} != 0
      StrCpy ${_RETURN} 1
    ${EndIf}
  ${EndIf}
!macroend

!macro novexKillApp
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { $$_.ExecutablePath -and ($$_.ExecutablePath -ieq $$env:NOVEX_APP_EXE) } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; exit 10 } catch { exit 12 }"`
  Pop $R2
  ${If} $R2 != 10
    nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /T /FI "USERNAME eq %USERNAME%" /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $R2
    ${If} $R2 != 0
      ; Wine's taskkill supports neither /T nor /FI.
      nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /IM "${APP_EXECUTABLE_FILENAME}"`
      Pop $R2
    ${EndIf}
  ${EndIf}
!macroend

!ifndef BUILD_UNINSTALLER
  !include "WordFunc.nsh"

  ; An upgrade runs the uninstaller of the installed version first. Up to 1.0.3 that uninstaller
  ; takes the exit code of Wine's PowerShell stub for "Novex is running" and never finishes, so
  ; the upgrade fails. In exactly that case, forget the old uninstaller and install over the old
  ; files; the installer registers its own uninstaller afterwards.
  !macro novexSkipBrokenUninstaller _ROOT
    ReadRegStr $R2 ${_ROOT} "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
    ${If} $R2 != ""
      ${VersionCompare} "$R2" "1.0.4" $R3
      ${If} $R3 == 2
        nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "exit 7"`
        Pop $R3
        ${If} $R3 == 0
          DeleteRegValue ${_ROOT} "${UNINSTALL_REGISTRY_KEY}" UninstallString
        ${EndIf}
      ${EndIf}
    ${EndIf}
  !macroend
!endif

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

  !ifndef BUILD_UNINSTALLER
    !insertmacro novexSkipBrokenUninstaller SHELL_CONTEXT
    !insertmacro novexSkipBrokenUninstaller HKCU
  !endif
!macroend
