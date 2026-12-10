import {productImages,validateImages} from './product-media.mjs';
import {stockInfo} from './stock.mjs';
const normalized=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
export const optionKey=(id,variantId='')=>JSON.stringify([id,variantId||'']);
export const productCategories=p=>Array.isArray(p.categories)?p.categories:[p.category||'Sin categoría'];
export function cleanCategories(input){
  if(!Array.isArray(input)||input.length>20000)throw new Error('El catálogo admite hasta 120 categorías.');
  const seen=new Set(),result=[];
  for(const value of input){if(typeof value!=='string')throw new Error('Categoría inválida.');const name=String(value).trim().replace(/\s+/g,' '),key=normalized(name);if(!name||name.length>60)throw new Error('Cada categoría debe tener entre 1 y 60 caracteres.');if(seen.has(key))continue;seen.add(key);result.push(name);if(result.length>120)throw new Error('El catálogo admite hasta 120 categorías.');}
  return result;
}
export function catalogCategories(catalog){if(catalog.categories!==undefined&&!Array.isArray(catalog.categories))throw new Error('Lista de categorías inválida.');return cleanCategories([...(catalog.categories||[]),...catalog.products.flatMap(productCategories)]).sort((a,b)=>a.localeCompare(b,'es'));}
export function normalizeProductCategories(p){const result=cleanCategories(p.categories===undefined?[p.category]:p.categories);if(!result.length||result.length>12)throw new Error('Elegí entre 1 y 12 categorías por producto.');return result;}
export function validateVariants(input){
  if(input===undefined)return[];if(!Array.isArray(input)||input.length>30)throw new Error('Cada producto admite hasta 30 variantes.');
  const ids=new Set(),names=new Set();
  return input.map(v=>{if(!v||typeof v!=='object')throw new Error('Variante inválida.');const id=String(v.id||''),name=String(v.name||'').trim(),key=normalized(name);if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||!name||name.length>100||names.has(key))throw new Error('Las variantes necesitan nombres e identificadores únicos.');ids.add(id);names.add(key);
    const {basis}=v,priceCents=v.inheritPrice===true?Math.max(1,Number(v.priceCents)||1):Number(v.priceCents),baseGrams=Number(v.baseGrams),min=Number(v.min),step=Number(v.step);
    if(!['weight','unit'].includes(basis)||!Number.isSafeInteger(priceCents)||priceCents<1||priceCents>100000000)throw new Error(`Revisá el precio y la venta de la variante ${name}.`);
    if(!Number.isSafeInteger(min)||!Number.isSafeInteger(step)||min<1||step<1||min>(basis==='weight'?10000:100)||step>(basis==='weight'?1000:100)||basis==='weight'&&(!Number.isSafeInteger(baseGrams)||baseGrams<1||baseGrams>10000))throw new Error(`Revisá los gramos, mínimo e incremento de ${name}.`);
    const images=validateImages(v.image,v.images),stockQuantity=v.stockQuantity??0,stockUnits=v.stockUnits??1;if(!Number.isSafeInteger(stockQuantity)||stockQuantity<0||stockQuantity>1000000000||!Number.isSafeInteger(stockUnits)||stockUnits<1||stockUnits>100000)throw new Error(`Revisá el stock de ${name}.`);
    const barcode=typeof v.barcode==='string'?v.barcode.trim():v.barcode===undefined?'':null;if(barcode===null||barcode.length>64||barcode&&!/^[\x21-\x7e]+$/.test(barcode))throw Error('Revisá el código de barras de '+name+'.');
    return{barcode,id,name,images,image:images[0]||'',showPrice:v.showPrice!==false,stockQuantity,stockUnits,inheritPrice:v.inheritPrice===true,priceCents,basis,baseGrams:basis==='unit'?100:baseGrams,min,step,active:v.active!==false};
  });
}
export function resolveProduct(p,variantId='',requireActive=true){
  if(!p||requireActive&&!p.active)return null;
  if(!p.variants?.length)return variantId?null:{...p,categories:productCategories(p),variantId:'',variantName:'',productName:p.name,images:productImages(p),stock:stockInfo(p)};
  const v=p.variants.find(v=>v.id===variantId&&(!requireActive||v.active));if(!v)return null;
  const images=productImages(v).length?productImages(v):productImages(p);
  return{...p,...v,images,image:images[0]||'',stock:stockInfo(p,v.id),id:p.id,active:p.active&&v.active,priceCents:v.inheritPrice?p.priceCents:v.priceCents,category:p.category,categories:productCategories(p),name:`${p.name} — ${v.name}`,productName:p.name,variantName:v.name,variantId:v.id};
}
export const sellableOptions=p=>p.variants?.length?p.variants.filter(v=>v.active).map(v=>resolveProduct(p,v.id)).filter(Boolean):[resolveProduct(p)].filter(Boolean);
export function renameCategory(catalog,from,to){
  const name=String(to).trim().replace(/\s+/g,' ');cleanCategories([name]);
  if(catalogCategories(catalog).some(c=>c!==from&&normalized(c)===normalized(name)))throw new Error('Ya existe una categoría con ese nombre.');
  return{...catalog,categories:catalogCategories(catalog).map(c=>c===from?name:c),products:catalog.products.map(p=>{const categories=productCategories(p).map(c=>c===from?name:c);return{...p,categories,category:categories[0]};})};
}
export function removeCategory(catalog,name){
  const products=catalog.products.map(p=>{const categories=productCategories(p).filter(c=>c!==name);if(!categories.length)categories.push('Sin categoría');return{...p,categories,category:categories[0]};});
  return{...catalog,products,categories:cleanCategories([...catalogCategories(catalog).filter(c=>c!==name),...products.flatMap(productCategories)])};
}
export function adjustPrices(products,{kind,value}){
  let bps=0,fixed=0;
  if(kind==='percent'){const clean=String(value).trim().replace(',','.');if(!/^[+-]?\d+(\.\d{1,2})?$/.test(clean))throw new Error('Usá un porcentaje con hasta dos decimales.');bps=Math.round(Number(clean)*100);if(bps<=-10000||bps>100000)throw new Error('El porcentaje debe ser mayor que -100 y menor o igual que 1000.');}
  else if(kind==='fixed'){fixed=value;if(!Number.isSafeInteger(fixed)||fixed<1)throw new Error('Ingresá un precio mayor a cero.');}else throw new Error('Elegí el tipo de ajuste.');
  const update=old=>{const next=kind==='percent'?Math.round(old*(10000+bps)/10000):fixed;if(!Number.isSafeInteger(next)||next<1||next>100000000)throw new Error('El ajuste deja algún precio fuera del rango de $0,01 a $1.000.000.');return next;};
  return products.map(p=>({...p,priceCents:update(p.priceCents),variants:(p.variants||[]).map(v=>({...v,priceCents:v.inheritPrice?update(p.priceCents):update(v.priceCents)}))}));
}
