; New Ransiri House of Bakers - NSIS Setup Installer Script
Unicode True

!include "MUI2.nsh"
!include "FileFunc.nsh"

Name "New Ransiri House of Bakers"
OutFile "..\release\New Ransiri House of Bakers Setup 1.0.0.exe"
InstallDir "$LOCALAPPDATA\Programs\New Ransiri House of Bakers"
InstallDirRegKey HKCU "Software\NewRansiriHouseOfBakers" "InstallDir"
RequestExecutionLevel user

; Icons
!define MUI_ICON "..\release\.icon-ico\icon.ico"
!define MUI_UNICON "..\release\.icon-ico\icon.ico"

; Modern UI Settings
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to New Ransiri House of Bakers Setup"
!define MUI_WELCOMEPAGE_TEXT "This will install New Ransiri House of Bakers on your computer.$\r$\n$\r$\nIt is recommended that you close all other applications before continuing.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\New Ransiri House of Bakers.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch New Ransiri House of Bakers"

; Pages
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

; Language
!insertmacro MUI_LANGUAGE "English"

; Version Info
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "New Ransiri House of Bakers"
VIAddVersionKey "CompanyName" "New Ransiri House of Bakers"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 New Ransiri House of Bakers"
VIAddVersionKey "FileDescription" "New Ransiri House of Bakers Offline Setup"
VIAddVersionKey "FileVersion" "1.0.0.0"
VIAddVersionKey "ProductVersion" "1.0.0.0"

Section "Install" SecInstall
    SetOutPath "$INSTDIR"
    
    ; Copy all packaged files
    File /r "..\release\win-unpacked\*.*"
    
    ; Ensure .prisma hidden folder is explicitly included
    SetOutPath "$INSTDIR\resources\node_modules\.prisma"
    File /r "..\release\win-unpacked\resources\node_modules\.prisma\*.*"
    SetOutPath "$INSTDIR"
    
    ; Write the installation path into the registry
    WriteRegStr HKCU "Software\NewRansiriHouseOfBakers" "InstallDir" "$INSTDIR"
    
    ; Create uninstaller
    WriteUninstaller "$INSTDIR\Uninstall New Ransiri House of Bakers.exe"
    
    ; Shortcuts in Start Menu
    CreateDirectory "$SMPROGRAMS\New Ransiri House of Bakers"
    CreateShortcut "$SMPROGRAMS\New Ransiri House of Bakers\New Ransiri House of Bakers.lnk" "$INSTDIR\New Ransiri House of Bakers.exe" "" "$INSTDIR\New Ransiri House of Bakers.exe" 0
    CreateShortcut "$SMPROGRAMS\New Ransiri House of Bakers\Uninstall New Ransiri House of Bakers.lnk" "$INSTDIR\Uninstall New Ransiri House of Bakers.exe" "" "$INSTDIR\Uninstall New Ransiri House of Bakers.exe" 0
    
    ; Shortcut on Desktop
    CreateShortcut "$DESKTOP\New Ransiri House of Bakers.lnk" "$INSTDIR\New Ransiri House of Bakers.exe" "" "$INSTDIR\New Ransiri House of Bakers.exe" 0
    
    ; Add/Remove Programs Registry Entries
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "DisplayName" "New Ransiri House of Bakers"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "DisplayVersion" "1.0.0"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "Publisher" "New Ransiri House of Bakers"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "DisplayIcon" "$INSTDIR\New Ransiri House of Bakers.exe,0"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "UninstallString" '"$INSTDIR\Uninstall New Ransiri House of Bakers.exe"'
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "QuietUninstallString" '"$INSTDIR\Uninstall New Ransiri House of Bakers.exe" /S'
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "NoModify" 1
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers" "NoRepair" 1
SectionEnd

Section "Uninstall"
    ; Remove desktop shortcut
    Delete "$DESKTOP\New Ransiri House of Bakers.lnk"
    
    ; Remove Start Menu shortcuts
    Delete "$SMPROGRAMS\New Ransiri House of Bakers\New Ransiri House of Bakers.lnk"
    Delete "$SMPROGRAMS\New Ransiri House of Bakers\Uninstall New Ransiri House of Bakers.lnk"
    RMDir "$SMPROGRAMS\New Ransiri House of Bakers"
    
    ; Remove registry keys
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NewRansiriHouseOfBakers"
    DeleteRegKey HKCU "Software\NewRansiriHouseOfBakers"
    
    ; Remove installed files and folder
    RMDir /r "$INSTDIR"
SectionEnd

