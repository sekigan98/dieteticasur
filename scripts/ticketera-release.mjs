// Publish only after checking the installer and testing Windows. Trusted signing is optional.
// The script checks the format and computes release metadata; it does not certify the file.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const p=process.argv[2];
if(!p||!process.argv.includes('--reviewed'))throw Error('Uso: node scripts/ticketera-release.mjs ruta.msi --reviewed (solo después de análisis y prueba de Windows; firma opcional).');
const input=resolve(p);
const binary=await readFile(input);
const source=await readFile(new URL('../desktop/ticketera/SurTicketera.cs',import.meta.url),'utf8');
const wix=await readFile(new URL('../desktop/ticketera/Package.wxs',import.meta.url),'utf8');
const version=source.match(/AssemblyFileVersion\("(\d+\.\d+\.\d+)\.0"\)/)?.[1];
if(!version||!wix.includes('Version="'+version+'"')||!binary.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex')))throw Error('No coincide la versión fuente o el archivo no tiene formato de Windows Installer.');
if(binary.length>64*1024*1024)throw Error('MSI demasiado grande.');
if(process.platform!=='win32')throw Error('Generá el manifiesto en Windows para comprobar las propiedades y firma del MSI.');
const inspect=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('../desktop/ticketera/inspect-msi.ps1',import.meta.url)),'-Msi',input,'-ExpectedVersion',version],{stdio:'inherit'});
if(inspect.error||inspect.status!==0)throw Error('No se pudo comprobar el MSI.');
const target=new URL('../public/downloads/Instalar-Dietetica-Sur-Ticketera.msi',import.meta.url);
if(input!==resolve(fileURLToPath(target)))await copyFile(input,target);
const manifest={version,format:'msi',available:true,sha256:createHash('sha256').update(binary).digest('hex'),bytes:binary.length};
await writeFile(new URL('../public/downloads/sur-ticketera-windows.json',import.meta.url),JSON.stringify(manifest,null,2)+'\n');
console.log('Manifest generado:',manifest.version,manifest.sha256);
