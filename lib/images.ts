export const MAX_IMAGE_SIDE=1200;
export const MAX_IMAGE_BYTES=600000;
function dimensions(bytes:Uint8Array):[number,number]|null{
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),str=(n:number,l:number)=>String.fromCharCode(...bytes.slice(n,n+l));
 if(bytes.length>=24&&bytes[0]===137&&str(1,3)==='PNG')return[v.getUint32(16),v.getUint32(20)];
 if(bytes.length>=30&&str(0,4)==='RIFF'&&str(8,4)==='WEBP'){
  const kind=str(12,4);if(kind==='VP8X')return[1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16),1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16)];
  if(kind==='VP8L')return[1+bytes[21]+((bytes[22]&63)<<8),1+(bytes[22]>>6)+(bytes[23]<<2)+((bytes[24]&15)<<10)];
  if(kind==='VP8 ')return[v.getUint16(26,true)&16383,v.getUint16(28,true)&16383];
 }
 if(bytes[0]===255&&bytes[1]===216){let p=2;while(p+9<bytes.length){if(bytes[p]!==255)break;while(bytes[p]===255)p++;const marker=bytes[p++];if(marker===217||marker===218)break;if(marker===1||marker>=208&&marker<=215)continue;const size=v.getUint16(p);if(size<2||p+size>bytes.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return[v.getUint16(p+5),v.getUint16(p+3)];p+=size;}}
 return null;
}
export async function optimizedImage(file:File|Blob){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw new Error('Elegí una foto JPG, PNG o WebP de hasta 12 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer()),size=dimensions(bytes);if(!size)throw new Error('No pudimos leer esa foto. Probá exportarla como JPG o WebP.');if(size[0]>12000||size[1]>12000||size[0]*size[1]>40000000)throw new Error('La foto supera 40 megapíxeles o 12.000 px por lado. Reducila antes de subirla.');
 const bitmap=await createImageBitmap(file),scale=Math.min(1,MAX_IMAGE_SIDE/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');if(!ctx){bitmap.close();throw new Error('El navegador no pudo preparar la imagen.');}ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 for(const quality of [0.82,0.72,0.6,0.48]){const blob=await new Promise<Blob|null>(r=>canvas.toBlob(r,'image/webp',quality));if(blob&&blob.size<=MAX_IMAGE_BYTES)return blob;}
 throw new Error('La foto sigue siendo muy pesada. Elegí una imagen más simple o de menor tamaño.');
}
export function productImageProps(path:string){if(!path.startsWith('/api/image/'))return{src:path};return{src:path+'?w=480',srcSet:`${path}?w=480 480w, ${path} 1200w`,sizes:'(max-width: 760px) calc(50vw - 30px), (max-width: 1100px) 30vw, 22vw'};}
export async function imageFromURL(url:string){
 const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw new Error('Usá una URL HTTPS pública de una foto.');
 const response=await fetch(parsed.toString(),{credentials:'omit'});if(!response.ok||!response.body)throw new Error('No se pudo descargar esa foto. Subila como archivo.');
 const max=12*1024*1024;if(Number(response.headers.get('content-length')||0)>max)throw new Error('La imagen de esa URL supera 12 MB.');const reader=response.body.getReader();let size=0;const chunks:Uint8Array<ArrayBuffer>[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new Error('La imagen de esa URL supera 12 MB.');}chunks.push(new Uint8Array(value));}
 return new Blob(chunks,{type:(response.headers.get('content-type')||'').split(';')[0].trim()});
}
