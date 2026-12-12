@echo off
setlocal EnableExtensions EnableDelayedExpansion
title INTA Windows Rescue
wpeinit
:menu
echo.
echo INTA Windows Rescue
echo 1. Storage inventory
echo 2. Network interfaces
if exist "%SystemRoot%\System32\manage-bde.exe" echo 3. BitLocker status
echo 4. Command prompt
echo 5. Shut down
echo 6. Firmware and Secure Boot state
if exist "%SystemRoot%\System32\inta-news.txt" echo 7. INTA News ^(offline edition^)
set "intaTask="
set /p "intaTask=Select a task number and press Enter: "
if "!intaTask!"=="5" goto poweroff
if "!intaTask!"=="6" goto firmware
if "!intaTask!"=="7" if exist "%SystemRoot%\System32\inta-news.txt" goto news
if "!intaTask!"=="4" goto shell
if "!intaTask!"=="3" if exist "%SystemRoot%\System32\manage-bde.exe" goto bitlocker
if "!intaTask!"=="2" goto network
if "!intaTask!"=="1" goto storage
goto menu
:storage
(echo list disk&echo list volume) > X:\Windows\Temp\inta-list.txt
diskpart /s X:\Windows\Temp\inta-list.txt
goto menu
:network
ipconfig /all
goto menu
:bitlocker
manage-bde -status
goto menu
:shell
echo Type exit to return to INTA Rescue.
cmd.exe /d
goto menu
:poweroff
wpeutil shutdown
exit /b
:news
for /f "tokens=2 delims=:" %%c in ('chcp') do set "intaCodePage=%%c"
chcp 65001 > nul
if exist "%SystemRoot%\System32\more.com" (
  more "%SystemRoot%\System32\inta-news.txt"
) else (
  type "%SystemRoot%\System32\inta-news.txt"
  pause
)
if defined intaCodePage chcp !intaCodePage! > nul
goto menu
:firmware
wpeutil UpdateBootInfo
reg query HKLM\SYSTEM\CurrentControlSet\Control /v PEFirmwareType
for /f "tokens=1,3" %%k in ('reg query HKLM\SYSTEM\CurrentControlSet\Control /v PEFirmwareType 2^>nul') do if /i "%%k"=="PEFirmwareType" (
  if /i "%%l"=="0x1" echo Firmware evidence: BIOS
  if /i "%%l"=="0x2" echo Firmware evidence: UEFI
)
reg query HKLM\SYSTEM\CurrentControlSet\Control\SecureBoot\State /v UEFISecureBootEnabled
for /f "tokens=1,3" %%k in ('reg query HKLM\SYSTEM\CurrentControlSet\Control\SecureBoot\State /v UEFISecureBootEnabled 2^>nul') do if /i "%%k"=="UEFISecureBootEnabled" (
  if /i "%%l"=="0x1" echo Secure Boot evidence: enabled
  if /i "%%l"=="0x0" echo Secure Boot evidence: disabled
)
goto menu
