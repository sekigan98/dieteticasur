export const MAX_PRODUCT_PHOTOS=8;
export function productImages(value){return Array.isArray(value?.images)?value.images.filter(Boolean):value?.image?[value.image]:[];}
export function validateImages(image,images){
 const list=images===undefined?(image?[image]:[]):images;
 if(!Array.isArray(list)||list.length>MAX_PRODUCT_PHOTOS)throw new Error(`Cada galería admite hasta ${MAX_PRODUCT_PHOTOS} fotos.`);
 if(list.some(src=>typeof src!=='string'||!/^\/api\/image\/[a-f0-9-]{36}$/.test(src)))throw new Error('Importá y optimizá las fotos desde el panel antes de guardar.');
 return [...new Set(list)];
}
export function variantLabel(base,option){return option.showPrice===false||option.priceCents===base.priceCents?option.variantName:`${option.variantName} · ${new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:option.priceCents%100?2:0}).format(option.priceCents/100)}${option.basis==='weight'?` / ${option.baseGrams} g`:''}`;}

export function showcaseImages(product){const own=productImages(product);return own.length?own:[...new Set((product?.variants||[]).filter(variant=>variant.active!==false).flatMap(productImages))];}
