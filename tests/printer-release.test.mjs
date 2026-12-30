import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {printerWindowsRelease} from '../lib/printer-release.mjs';

const ready={version:'2.22.0',format:'msi',available:true,bytes:50000,sha256:'a'.repeat(64)};
test('la descarga solo se ofrece con metadatos completos de un MSI disponible',()=>{
 assert.deepEqual(printerWindowsRelease(ready),{version:ready.version,bytes:ready.bytes,sha256:ready.sha256});
 for(const value of [null,{}, {...ready,available:false},{...ready,format:'exe'},{...ready,version:'0.0.0'},{...ready,version:'2.22.0\n'},{...ready,version:'../2.22.0'},{...ready,sha256:'a'.repeat(64)+'\n'},{...ready,bytes:0},{...ready,bytes:64*1024*1024+1},{...ready,bytes:1.5}])assert.equal(printerWindowsRelease(value),null);
});
test('el manifiesto legado no anuncia ejecuciones de instaladores antiguos',async()=>{
 const legacy=JSON.parse(await readFile(new URL('../public/downloads/sur-ticketera-release.json',import.meta.url),'utf8'));
 assert.equal(legacy.version,'0.0.0');assert.equal(legacy.bytes,0);assert.equal(legacy.sha256,'');
 await assert.rejects(access(new URL('../public/downloads/Instalar-Dietetica-Sur-Ticketera.exe',import.meta.url)),{code:'ENOENT'});
});
test('un MSI publicado debe corresponder con su hash y tamaño; un candidato no se publica como descarga lista',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/downloads/sur-ticketera-windows.json',import.meta.url),'utf8'));
 assert.equal(manifest.format,'msi');assert.equal(typeof manifest.available,'boolean');
 const file=new URL('../public/downloads/Instalar-Dietetica-Sur-Ticketera.msi',import.meta.url);
 if(manifest.available){
  assert.ok(printerWindowsRelease(manifest));const bytes=await readFile(file);assert.equal(bytes.subarray(0,8).toString('hex'),'d0cf11e0a1b11ae1');assert.equal(bytes.length,manifest.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.sha256);
 }else{assert.equal(printerWindowsRelease(manifest),null);await assert.rejects(access(file),{code:'ENOENT'});}
});
test('esta entrega conserva la descarga de Windows habilitada y su versión real',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/downloads/sur-ticketera-windows.json',import.meta.url),'utf8'));
 const desktop=await readFile(new URL('../desktop/ticketera/SurTicketera.cs',import.meta.url),'utf8');
 const version=desktop.match(/AssemblyVersion\("(\d+\.\d+\.\d+)\.0"\)/)?.[1];
 assert.equal(manifest.available,true,'No volver a entregar solo el código y dejar la descarga deshabilitada.');
 assert.ok(version,'La aplicación de Windows declara su versión.');
 assert.equal(manifest.version,version);
 assert.ok(printerWindowsRelease(manifest));
 await access(new URL('../public/downloads/Instalar-Dietetica-Sur-Ticketera.msi',import.meta.url));
});
