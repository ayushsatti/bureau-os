; Bureau installer for Windows (per-user, no admin rights needed).
; Built from release/win-unpacked with makensis. Adds a desktop shortcut and a Start menu entry.
Unicode true
SetCompressor /SOLID lzma
!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "1.1.0"
!endif
!define APPNAME "Bureau"
!define APPID "com.bureau.desktop"
!define SRC "..\release\win-unpacked"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"

Name "${APPNAME}"
OutFile "..\release\Bureau-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "Software\${APPNAME}" "InstallDir"
RequestExecutionLevel user
BrandingText "Bureau ${VERSION} · created by Ayush Satti"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "CompanyName" "Ayush Satti"
VIAddVersionKey "LegalCopyright" "Bureau, created by Ayush Satti"
VIAddVersionKey "FileDescription" "Bureau installer"
VIAddVersionKey "FileVersion" "${VERSION}"

!define MUI_ICON "build\icon.ico"
!define MUI_UNICON "build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Bureau.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Bureau now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Bureau" Main
  SectionIn RO
  ; close a running copy so files can be replaced
  nsExec::Exec 'taskkill /IM Bureau.exe /F'
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Bureau.exe"
  CreateShortCut "$DESKTOP\Bureau.lnk" "$INSTDIR\Bureau.exe" "" "$INSTDIR\Bureau.exe" 0
  CreateShortCut "$SMPROGRAMS\Bureau.lnk" "$INSTDIR\Bureau.exe" "" "$INSTDIR\Bureau.exe" 0
  WriteRegStr HKCU "Software\${APPNAME}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "Ayush Satti"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\Bureau.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Bureau.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM Bureau.exe /F'
  Delete "$DESKTOP\Bureau.lnk"
  Delete "$SMPROGRAMS\Bureau.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\${APPNAME}"
  ; your data in %APPDATA%\Bureau is kept on purpose
SectionEnd
