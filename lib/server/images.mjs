import sharp from 'sharp';
export async function prepareProductImage(bytes){
 const isJpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const isPng=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const isWebp=bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
 if(!isJpeg&&!isPng&&!isWebp)throw new Error('Elegí una foto JPG, PNG o WebP válida.');
 const options={limitInputPixels:40000000,failOn:'error'};
 const meta=await sharp(bytes,options).metadata();if(!meta.width||!meta.height||meta.width>12000||meta.height>12000||(meta.pages||1)>1)throw new Error('Imagen demasiado grande o animada. Usá una foto estática de hasta 40 megapíxeles.');
 let full;
 for(const quality of [82,72,60,48]){full=await sharp(bytes,options).rotate().resize({width:1200,height:1200,fit:'inside',withoutEnlargement:true}).webp({quality,effort:4}).toBuffer();if(full.length<=600000)break;}
 if(!full||full.length>600000)throw new Error('La foto supera el tamaño final de 600 KB. Elegí otra imagen.');
 const thumbnail=await sharp(full).resize({width:480,height:480,fit:'inside',withoutEnlargement:true}).webp({quality:75}).toBuffer();
 const result=await sharp(full).metadata();return{full,thumbnail,width:result.width,height:result.height};
}
