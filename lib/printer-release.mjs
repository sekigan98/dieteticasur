/** Metadatos de una publicación de Windows, sin aceptar destinos de descarga externos. */
export function printerWindowsRelease(value){
 if(!value||value.available!==true||value.format!=='msi'||typeof value.version!=='string'||value.version!==value.version.trim()||value.version==='0.0.0'||!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value.version)||typeof value.sha256!=='string'||value.sha256.length!==64||!/^([a-f0-9]{64})$/.test(value.sha256)||!Number.isSafeInteger(value.bytes)||value.bytes<1||value.bytes>64*1024*1024)return null;
 return{version:value.version,sha256:value.sha256,bytes:value.bytes};
}
