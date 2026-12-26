// Native, x86 Win32 installer. No .NET dependency. Windows 7 SP1 or newer.
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <wincrypt.h>
#include <wchar.h>
#include <stdint.h>
#include <string.h>

static const wchar_t *title=L"Dietética Sur · Ticketera";
static HWND window, status;
static wchar_t work[MAX_PATH],target[MAX_PATH];
static const wchar_t *files[]={L"Dietetica-Sur-Ticketera.exe",L"sur-https.exe",L"sur-ca.pem",L"LICENSE-curl.txt",L"LICENSE-LibreSSL.txt"};
static const BYTE runtime_hash[32]={0x0a,0x3a,0x39,0x0c,0x47,0xe6,0x39,0xd0,0xf7,0xfc,0x65,0xb2,0x11,0x95,0xfe,0xe6,0xb7,0xf6,0x5b,0x06,0x6f,0x80,0xf7,0x0c,0x60,0xfa,0xb1,0x91,0xd1,0x4b,0x7e,0x40};
static BOOL path(wchar_t *out,const wchar_t *dir,const wchar_t *name){
 return swprintf(out,MAX_PATH,L"%ls\\%ls",dir,name)>0;
}
static void message(const wchar_t *text,UINT flags){MessageBoxW(window,text,title,MB_OK|flags);}
static void progress(const wchar_t *text){
 SetWindowTextW(status,text);UpdateWindow(window);
 MSG m;while(PeekMessageW(&m,NULL,0,0,PM_REMOVE)){TranslateMessage(&m);DispatchMessageW(&m);}
}
static LRESULT CALLBACK wndproc(HWND h,UINT m,WPARAM w,LPARAM l){
 if(m==WM_CLOSE)return 0; // Do not interrupt an installation already in progress.
 return DefWindowProcW(h,m,w,l);
}
static BOOL make_window(HINSTANCE instance){
 WNDCLASSW wc={0};wc.lpfnWndProc=wndproc;wc.hInstance=instance;wc.hCursor=LoadCursor(NULL,IDC_ARROW);wc.hbrBackground=(HBRUSH)(COLOR_WINDOW+1);wc.lpszClassName=L"Dietética SurSetup";wc.hIcon=LoadIcon(instance,MAKEINTRESOURCE(1));
 if(!RegisterClassW(&wc))return FALSE;
 int x=(GetSystemMetrics(SM_CXSCREEN)-520)/2,y=(GetSystemMetrics(SM_CYSCREEN)-210)/2;
 window=CreateWindowW(wc.lpszClassName,title,WS_CAPTION|WS_SYSMENU,x,y,520,210,NULL,NULL,instance,NULL);
 if(!window)return FALSE;
 HWND heading=CreateWindowW(L"STATIC",L"Instalando Dietética Sur · Ticketera",WS_CHILD|WS_VISIBLE,22,19,465,30,window,NULL,instance,NULL);
 status=CreateWindowW(L"STATIC",L"Preparando instalación…",WS_CHILD|WS_VISIBLE|SS_NOPREFIX,23,67,465,72,window,NULL,instance,NULL);
 HFONT font=CreateFontW(-19,0,0,0,FW_NORMAL,FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,DEFAULT_PITCH,L"Segoe UI");
 if(font){SendMessageW(heading,WM_SETFONT,(WPARAM)font,TRUE);SendMessageW(status,WM_SETFONT,(WPARAM)font,TRUE);}
 ShowWindow(window,SW_SHOW);UpdateWindow(window);return TRUE;
}
static BOOL installed_runtime(void){
 const REGSAM views[]={KEY_WOW64_32KEY,KEY_WOW64_64KEY,0};
 for(unsigned i=0;i<3;i++){
  HKEY key;DWORD release=0,type=0,len=sizeof(release);
  if(RegOpenKeyExW(HKEY_LOCAL_MACHINE,L"SOFTWARE\\Microsoft\\NET Framework Setup\\NDP\\v4\\Full",0,KEY_QUERY_VALUE|views[i],&key)==ERROR_SUCCESS){
   LONG ok=RegQueryValueExW(key,L"Release",NULL,&type,(BYTE*)&release,&len);RegCloseKey(key);
   if(ok==ERROR_SUCCESS&&type==REG_DWORD&&release>=528040)return TRUE;
  }
 }
 return FALSE;
}
static BOOL extract(HINSTANCE h,int id,const wchar_t *filename){
 HRSRC resource=FindResourceW(h,MAKEINTRESOURCEW(id),RT_RCDATA);
 if(!resource)return FALSE;
 HGLOBAL data=LoadResource(h,resource);DWORD size=SizeofResource(h,resource),written=0;
 if(!data||!size)return FALSE;
 void *bytes=LockResource(data);
 HANDLE f=CreateFileW(filename,GENERIC_WRITE,0,NULL,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,NULL);
 if(f==INVALID_HANDLE_VALUE)return FALSE;
 BOOL ok=WriteFile(f,bytes,size,&written,NULL)&&written==size;CloseHandle(f);return ok;
}
static DWORD wait_process(HANDLE process){
 DWORD code=0xffffffff;
 while(MsgWaitForMultipleObjects(1,&process,FALSE,INFINITE,QS_ALLINPUT)==WAIT_OBJECT_0+1){
  MSG m;while(PeekMessageW(&m,NULL,0,0,PM_REMOVE)){TranslateMessage(&m);DispatchMessageW(&m);}
 }
 GetExitCodeProcess(process,&code);CloseHandle(process);return code;
}
static DWORD run_hidden(const wchar_t *exe,wchar_t *cmd,const wchar_t *cwd){
 STARTUPINFOW si={0};PROCESS_INFORMATION pi={0};si.cb=sizeof(si);
 if(!CreateProcessW(exe,cmd,NULL,NULL,FALSE,CREATE_NO_WINDOW,NULL,cwd,&si,&pi))return 0xffffffff;
 CloseHandle(pi.hThread);return wait_process(pi.hProcess);
}
static BOOL verify_runtime(const wchar_t *filename){
 HANDLE f=CreateFileW(filename,GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,NULL);
 if(f==INVALID_HANDLE_VALUE)return FALSE;
 HCRYPTPROV provider=0;HCRYPTHASH hash=0;BOOL ok=FALSE;BYTE data[32768],actual[32];DWORD n=0,size=32;
 if(CryptAcquireContextW(&provider,NULL,NULL,PROV_RSA_AES,CRYPT_VERIFYCONTEXT)&&CryptCreateHash(provider,CALG_SHA_256,0,0,&hash)){
  for(;;){
   if(!ReadFile(f,data,sizeof(data),&n,NULL))break;
   if(!n){ok=CryptGetHashParam(hash,HP_HASHVAL,actual,&size,0)&&size==32&&memcmp(actual,runtime_hash,32)==0;break;}
   if(!CryptHashData(hash,data,n,0))break;
  }
 }
 if(hash)CryptDestroyHash(hash);
 if(provider)CryptReleaseContext(provider,0);
 CloseHandle(f);return ok;
}
static void cleanup(void){
 wchar_t f[MAX_PATH];
 if(!work[0])return;
 for(unsigned i=0;i<sizeof(files)/sizeof(files[0]);i++){if(path(f,work,files[i]))DeleteFileW(f);}
 if(path(f,work,L"ndp48.exe"))DeleteFileW(f);
 RemoveDirectoryW(work);
}
static BOOL mkdir_ok(const wchar_t *dir){
 if(CreateDirectoryW(dir,NULL))return TRUE;
 DWORD attr=GetFileAttributesW(dir);return attr!=INVALID_FILE_ATTRIBUTES&&(attr&FILE_ATTRIBUTE_DIRECTORY)&&!(attr&FILE_ATTRIBUTE_REPARSE_POINT);
}
static BOOL start_app(const wchar_t *exe,BOOL background){
 wchar_t cmd[MAX_PATH+45];STARTUPINFOW si={0};PROCESS_INFORMATION pi={0};si.cb=sizeof(si);
 swprintf(cmd,sizeof(cmd)/sizeof(*cmd),L"\"%ls\"%ls",exe,background?L" --background":L" --after-install");
 if(!CreateProcessW(exe,cmd,NULL,NULL,FALSE,0,NULL,target,&si,&pi))return FALSE;
 CloseHandle(pi.hThread);CloseHandle(pi.hProcess);return TRUE;
}
int WINAPI wWinMain(HINSTANCE h,HINSTANCE previous,LPWSTR args,int show){
 (void)previous;(void)show;
 BOOL automatic=wcscmp(args,L"--automatic-update")==0;
 HANDLE guard=CreateMutexW(NULL,TRUE,L"Local\\SurTicketera-Setup-1");
 if(!guard||GetLastError()==ERROR_ALREADY_EXISTS){message(L"Ya hay una instalación de Dietética Sur en curso.",MB_ICONINFORMATION);if(guard)CloseHandle(guard);return 1;}
 int result=1;BOOL restart=FALSE,new_install=FALSE;
 wchar_t temp[MAX_PATH],dir[MAX_PATH],f[MAX_PATH],exe[MAX_PATH],runtime[MAX_PATH],cmd[2048];
 OSVERSIONINFOW os={0};os.dwOSVersionInfoSize=sizeof(os);
 if(GetVersionExW(&os)&&((os.dwMajorVersion<6)||(os.dwMajorVersion==6&&os.dwMinorVersion<1))){message(L"Esta versión necesita Windows 7 SP1 o superior. Recomendamos Windows vigente.",MB_ICONWARNING);goto done;}
 for(;;){
  HANDLE running=OpenMutexW(SYNCHRONIZE,FALSE,L"Local\\SurTicketera-1");
  if(!running)break;
  if(automatic){
   DWORD waited=WaitForSingleObject(running,30000);if(waited==WAIT_OBJECT_0||waited==WAIT_ABANDONED)ReleaseMutex(running);CloseHandle(running);
   if(waited==WAIT_TIMEOUT||waited==WAIT_FAILED){message(L"No se pudo cerrar la versión anterior. Se intentará actualizar más tarde.",MB_ICONWARNING);goto done;}
   break;
  }
  CloseHandle(running);
  if(MessageBoxW(NULL,L"Cerrá Dietética Sur · Ticketera desde su icono junto al reloj (opción Salir). Luego presioná Reintentar.",title,MB_RETRYCANCEL|MB_ICONINFORMATION)!=IDRETRY)goto done;
 }
 if(!automatic&&MessageBoxW(NULL,L"Este instalador prepara Dietética Sur · Ticketera y sus componentes automáticamente. Si falta .NET Framework 4.8, lo descargará desde Microsoft (aprox. 121 MB). ¿Continuar?",title,MB_OKCANCEL|MB_ICONINFORMATION)!=IDOK)goto done;
 if(!make_window(h)){message(L"No pudimos abrir el instalador.",MB_ICONERROR);goto done;}
 DWORD temp_len=GetTempPathW(MAX_PATH,temp);
 if(!temp_len||temp_len>=MAX_PATH||!GetTempFileNameW(temp,L"dlt",0,work)){message(L"No pudimos preparar los archivos temporales.",MB_ICONERROR);goto done;}
 DeleteFileW(work);if(!CreateDirectoryW(work,NULL)){work[0]=0;message(L"No pudimos preparar los archivos temporales.",MB_ICONERROR);goto done;}
 for(unsigned i=0;i<sizeof(files)/sizeof(files[0]);i++){
  if(!path(f,work,files[i])||!extract(h,101+i,f)){message(L"No pudimos preparar los componentes. Descargá de nuevo el instalador.",MB_ICONERROR);goto done;}
 }
 if(!installed_runtime()){
  progress(L"Descargando el componente de Windows .NET 4.8 desde Microsoft. Puede demorar unos minutos…");
  if(!path(exe,work,L"sur-https.exe")||!path(runtime,work,L"ndp48.exe"))goto done;
  // Use embedded Mozilla CA roots, a pinned Microsoft download, HTTPS only, and SHA-256.
  SetEnvironmentVariableW(L"SSLKEYLOGFILE",NULL);SetEnvironmentVariableW(L"SSL_CERT_FILE",NULL);SetEnvironmentVariableW(L"SSL_CERT_DIR",NULL);SetEnvironmentVariableW(L"CURL_CA_BUNDLE",NULL);SetEnvironmentVariableW(L"OPENSSL_CONF",NULL);SetEnvironmentVariableW(L"OPENSSL_MODULES",NULL);
  swprintf(cmd,2048,L"\"%ls\" -q --silent --show-error --fail --proto =https --proto-redir =https --tlsv1.2 --cacert sur-ca.pem --location --connect-timeout 15 --max-time 900 --output ndp48.exe https://download.microsoft.com/download/f/3/a/f3a6af84-da23-40a5-8d1c-49cc10c8e76f/NDP48-x86-x64-AllOS-ENU.exe",exe);
  if(run_hidden(exe,cmd,work)!=0){message(L"No se pudo descargar .NET 4.8 de Microsoft. Revisá Internet, fecha y hora de Windows y volvé a intentar.",MB_ICONERROR);goto done;}
  progress(L"Verificando la descarga de Microsoft…");
  if(!verify_runtime(runtime)){message(L"La descarga no coincide con el instalador oficial esperado. No se ejecutará. Contactá a soporte de Dietética Sur.",MB_ICONERROR);goto done;}
  progress(L"Instalando .NET Framework 4.8. Aceptá el permiso de Windows si aparece.");
  SHELLEXECUTEINFOW launch={0};launch.cbSize=sizeof(launch);launch.fMask=SEE_MASK_NOCLOSEPROCESS;launch.hwnd=window;launch.lpVerb=L"runas";launch.lpFile=runtime;launch.lpParameters=L"/passive /norestart";launch.lpDirectory=work;launch.nShow=SW_SHOWNORMAL;
  if(!ShellExecuteExW(&launch)||!launch.hProcess){message(L"No se pudo iniciar .NET. Aceptá el permiso de administrador y volvé a intentar.",MB_ICONERROR);goto done;}
  DWORD code=wait_process(launch.hProcess);
  if(code==3010||code==1641)restart=TRUE;
  else if(code!=0){wchar_t error[400];swprintf(error,400,L"Microsoft no pudo instalar .NET 4.8 (código %lu). En Windows 7 necesitás SP1 y sus actualizaciones. Contactá a soporte si continúa.",(unsigned long)code);message(error,MB_ICONERROR);goto done;}
  if(!installed_runtime()){
   if(restart){message(L"Reiniciá Windows para completar .NET y después abrí de nuevo este instalador.",MB_ICONINFORMATION);result=0;goto done;}
   message(L".NET 4.8 no quedó instalado. Revisá las actualizaciones de Windows.",MB_ICONERROR);goto done;
  }
 }
 progress(L"Instalando la aplicación y la conexión segura…");
 if(FAILED(SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA,NULL,SHGFP_TYPE_CURRENT,temp))||!path(dir,temp,L"DieteticaSur")||!mkdir_ok(dir)||!path(target,dir,L"Ticketera")||!mkdir_ok(target)){message(L"No se pudo acceder a la carpeta de Dietética Sur.",MB_ICONERROR);goto done;}
 if(!path(exe,target,files[0]))goto done;
 new_install=GetFileAttributesW(exe)==INVALID_FILE_ATTRIBUTES;
 // Copy dependencies first, replace the application last. Never touch pairing or job markers.
 for(unsigned n=1;n<=sizeof(files)/sizeof(files[0]);n++){
  unsigned i=n%(sizeof(files)/sizeof(files[0]));
  if(!path(f,work,files[i])||!path(dir,target,files[i])||!CopyFileW(f,dir,FALSE)){message(L"No pudimos actualizar los archivos. Cerrá Dietética Sur · Ticketera y volvé a intentar.",MB_ICONERROR);goto done;}
 }
 if(new_install){
  HKEY key;if(RegCreateKeyExW(HKEY_CURRENT_USER,L"Software\\Microsoft\\Windows\\CurrentVersion\\Run",0,NULL,0,KEY_SET_VALUE,NULL,&key,NULL)==ERROR_SUCCESS){
   swprintf(cmd,2048,L"\"%ls\" --background",exe);
   RegSetValueExW(key,L"SurTicketera",0,REG_SZ,(BYTE*)cmd,(DWORD)((wcslen(cmd)+1)*sizeof(wchar_t)));RegCloseKey(key);
  }
 }
 result=0;
 if(restart){message(L"Dietética Sur se instaló. Reiniciá Windows antes de abrir la ticketera.",MB_ICONINFORMATION);}
 else {progress(L"Listo. Abriendo Dietética Sur · Ticketera…");if(!start_app(exe,automatic)){message(L"Dietética Sur está instalada, pero no pudo abrirse. Reiniciá Windows y probá otra vez.",MB_ICONWARNING);result=1;}}
done:
 if(automatic&&result!=0){
  wchar_t local[MAX_PATH],parent[MAX_PATH],installed[MAX_PATH],app[MAX_PATH];
  if(SUCCEEDED(SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA,NULL,SHGFP_TYPE_CURRENT,local))&&path(parent,local,L"DieteticaSur")&&path(installed,parent,L"Ticketera")&&path(app,installed,L"Dietetica-Sur-Ticketera.exe")){
   wcscpy(target,installed);if(GetFileAttributesW(app)!=INVALID_FILE_ATTRIBUTES)start_app(app,TRUE);
  }
 }
 cleanup();if(window)DestroyWindow(window);ReleaseMutex(guard);CloseHandle(guard);return result;
}
