@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0\..\.."
set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
 echo Instala .NET Framework 4.8 para compilar.
 exit /b 1
)
where wix >nul 2>&1
if errorlevel 1 (
 echo Instala WiX Toolset 4.0.6: dotnet tool install --global wix --version 4.0.6
 exit /b 1
)
set "SRC=desktop\ticketera\SurTicketera.cs desktop\ticketera\SecureTransport.cs desktop\ticketera\RawTicket.cs desktop\ticketera\TicketeraUpdate.cs"
set "REFS=/r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Management.dll /r:System.Security.dll /r:System.Web.Extensions.dll"
"%CSC%" /nologo /utf8output /codepage:65001 /target:winexe /platform:anycpu /optimize+ /win32icon:desktop\ticketera\sur.ico /out:desktop\ticketera\Dietetica-Sur-Ticketera.exe %REFS% %SRC%
if errorlevel 1 exit /b 1
"%CSC%" /nologo /utf8output /codepage:65001 /target:exe /main:Checks /platform:anycpu /optimize+ /out:desktop\ticketera\Checks.exe %REFS% %SRC% desktop\ticketera\Checks.cs
if errorlevel 1 exit /b 1
set "SUR_TEST_BINARY=%CD%\desktop\ticketera\Dietetica-Sur-Ticketera.exe"
desktop\ticketera\Checks.exe
if errorlevel 1 exit /b 1
del desktop\ticketera\Checks.exe
rem Optional: use a trusted, already provisioned certificate in the Windows certificate store.
if defined SUR_SIGN_THUMBPRINT (
 signtool sign /sha1 "%SUR_SIGN_THUMBPRINT%" /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 desktop\ticketera\Dietetica-Sur-Ticketera.exe
 if errorlevel 1 exit /b 1
 signtool verify /pa desktop\ticketera\Dietetica-Sur-Ticketera.exe
 if errorlevel 1 exit /b 1
)
if not exist artifacts\ticketera mkdir artifacts\ticketera
wix build -arch x86 desktop\ticketera\Package.wxs -o artifacts\ticketera\Instalar-Dietetica-Sur-Ticketera.msi
if errorlevel 1 exit /b 1
if defined SUR_SIGN_THUMBPRINT (
 signtool sign /sha1 "%SUR_SIGN_THUMBPRINT%" /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 artifacts\ticketera\Instalar-Dietetica-Sur-Ticketera.msi
 if errorlevel 1 exit /b 1
 signtool verify /pa artifacts\ticketera\Instalar-Dietetica-Sur-Ticketera.msi
 if errorlevel 1 exit /b 1
)
echo Compilado para revision. No publicarlo hasta analizarlo y probarlo en Windows.
exit /b 0
