@echo off
setlocal
cd /d "%~dp0\..\.."
set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
 echo Instala .NET Framework 4.8 para compilar.
 exit /b 1
)
where i686-w64-mingw32-gcc >nul 2>&1
if errorlevel 1 (
 echo Instala el compilador MinGW-w64 x86 y agregalo al PATH.
 exit /b 1
)
"%CSC%" /nologo /target:winexe /platform:anycpu /optimize+ /win32icon:desktop\ticketera\sur.ico /out:desktop\ticketera\Dietetica-Sur-Ticketera.exe /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Management.dll /r:System.Security.dll /r:System.Web.Extensions.dll desktop\ticketera\SurTicketera.cs desktop\ticketera\SecureTransport.cs desktop\ticketera\RawTicket.cs desktop\ticketera\TicketeraUpdate.cs
if errorlevel 1 exit /b 1
"%CSC%" /nologo /target:exe /main:Checks /platform:anycpu /optimize+ /win32icon:desktop\ticketera\sur.ico /out:desktop\ticketera\Checks.exe /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Management.dll /r:System.Security.dll /r:System.Web.Extensions.dll desktop\ticketera\SurTicketera.cs desktop\ticketera\SecureTransport.cs desktop\ticketera\RawTicket.cs desktop\ticketera\TicketeraUpdate.cs desktop\ticketera\Checks.cs
if errorlevel 1 exit /b 1
desktop\ticketera\Checks.exe
if errorlevel 1 exit /b 1
del desktop\ticketera\Checks.exe
cd desktop\ticketera
i686-w64-mingw32-windres Installer.rc -O coff -o Installer.res.o
if errorlevel 1 exit /b 1
i686-w64-mingw32-gcc -municode -mwindows -static -O2 -D_WIN32_WINNT=0x0601 Installer.c Installer.res.o -o ..\..\public\downloads\Instalar-Dietetica-Sur-Ticketera.exe -ladvapi32 -lshell32 -luser32 -lgdi32
set "RESULT=%errorlevel%"
del Installer.res.o Dietetica-Sur-Ticketera.exe
if not "%RESULT%"=="0" exit /b %RESULT%
cd ..\..
node scripts\ticketera-release.mjs
exit /b %errorlevel%
