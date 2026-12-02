Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

Name "LifeSWITCH Remote"
OutFile "${SETUP_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\LifeSWITCH Remote"
InstallDirRegKey HKCU "Software\LifeSWITCH Remote" "InstallDirectory"
RequestExecutionLevel user
VIProductVersion "0.1.0.0"
VIAddVersionKey "ProductName" "LifeSWITCH Remote"
VIAddVersionKey "FileDescription" "LifeSWITCH Remote Setup"
VIAddVersionKey "FileVersion" "0.1.0"
VIAddVersionKey "ProductVersion" "0.1.0"
VIAddVersionKey "CompanyName" "Life Production Suite"
VIAddVersionKey "LegalCopyright" "Life Production Suite"
SetCompressor /SOLID lzma
SetCompressorDictSize 16

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeSWITCHRemote"
!define MUI_ICON "${PAYLOAD_DIR}\LifeSWITCH.ico"
!define MUI_UNICON "${PAYLOAD_DIR}\LifeSWITCH.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\LifeSWITCH Remote.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
    ${IfNot} ${RunningX64}
        MessageBox MB_ICONSTOP "LifeSWITCH Remote requires 64-bit Windows."
        Abort
    ${EndIf}
FunctionEnd

Section "LifeSWITCH Remote"
    SetOutPath "$INSTDIR"
    SetOverwrite on
    ClearErrors
    File /r "${PAYLOAD_DIR}\*"
    IfErrors install_error
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    CreateShortcut "$SMPROGRAMS\LifeSWITCH Remote.lnk" "$INSTDIR\LifeSWITCH Remote.exe" "" "$INSTDIR\LifeSWITCH.ico"
    WriteRegStr HKCU "Software\LifeSWITCH Remote" "InstallDirectory" "$INSTDIR"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "LifeSWITCH Remote"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\LifeSWITCH.ico"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "0.1.0"
    WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "Life Production Suite"
    WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
    Goto done
    install_error:
    MessageBox MB_ICONSTOP "Close LifeSWITCH Remote and run setup again."
    Abort
    done:
SectionEnd

Section "Uninstall"
    Delete "$SMPROGRAMS\LifeSWITCH Remote.lnk"
    SetOutPath "$TEMP"
    !include "${UNINSTALL_FILES}"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
    DeleteRegKey HKCU "Software\LifeSWITCH Remote"
    DeleteRegKey HKCU "${UNINSTALL_KEY}"
SectionEnd
