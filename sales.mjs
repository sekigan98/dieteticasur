import {entryInPeriod,monthInPeriod} from './date-period.mjs';
import {netItemAmounts} from './coupons.mjs';
import { optionKey,resolveProduct,productCategories } from './product-options.mjs';
import { normalizeName } from './catalog.mjs';

const clean=(value,max=120)=>String(value||'').trim().slice(0,max);
function manualSnapshot(item,products,previous){
  const productId=String(item.productId||''),name=typeof item.name==='string'?item.name.trim():'';
  if(!/^manual-[a-zA-Z0-9_-]{1,70}$/.test(productId)||products.some(p=>p.id===productId)||previous&&!previous.manual)throw new Error('Identificador de importe manual inválido. Agregá una línea manual nueva.');
  if(!name||name.length>120)throw new Error('El concepto manual debe tener entre 1 y 120 caracteres.');
  if(item.variantId||item.quantity!==1||item.basis!==undefined&&item.basis!=='unit')throw new Error('El importe manual no lleva peso, variantes ni cantidad.');
  if(!Number.isSafeInteger(item.priceCents)||item.priceCents<1||item.priceCents>100000000)throw new Error('Ingresá un importe manual entre $0,01 y $1.000.000.');
  return{manual:true,productId,variantId:'',variantName:'',productName:name,name,category:'Importe manual',categories:['Importe manual'],basis:'unit',baseGrams:100,priceCents:item.priceCents,quantity:1,totalCents:item.priceCents};
}
function snapshot(row,quantity){
  const productId=String(row.productId||row.id||'');
  const name=clean(row.name,240),category=clean(row.category,60),basis=row.basis;
  const priceCents=row.priceCents,baseGrams=basis==='unit'?100:row.baseGrams;
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(productId)||!name||!category||!['unit','weight'].includes(basis))throw new Error('Producto de la venta inválido.');
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>(basis==='weight'?100000:10000))throw new Error(`Revisá la cantidad de ${name}: usá gramos o unidades enteros mayores a cero.`);
  if(!Number.isSafeInteger(priceCents)||priceCents<1||priceCents>100000000||!Number.isSafeInteger(baseGrams)||baseGrams<1||baseGrams>10000)throw new Error(`Precio o base inválidos para ${name}.`);
  const totalCents=basis==='weight'?Math.round(priceCents*quantity/baseGrams):priceCents*quantity;
  if(!Number.isSafeInteger(totalCents)||totalCents<1||totalCents>10000000000)throw new Error(`Subtotal fuera de rango: ${name}.`);
  return{productId,variantId:row.variantId||'',variantName:row.variantName||'',productName:row.productName||name,categories:productCategories(row),name,category,basis,priceCents,baseGrams,quantity,totalCents};
}
/** Las ventas conservan una copia de nombre, categoría y precio. Nunca dependen de precios futuros. */
export function normalizeSaleItems(input,products=[],previousItems=[],trustedSnapshots=false){
  if(input===undefined)return[];
  if(!Array.isArray(input)||input.length>80)throw new Error('La venta admite hasta 80 productos.');
  const seen=new Set();
  return input.map(item=>{
    if(!item)throw new Error('Producto inválido.');const key=optionKey(item.productId,item.variantId);if(seen.has(key))throw new Error('Hay productos repetidos en la venta.');seen.add(key);
    if(item.manual!==undefined&&typeof item.manual!=='boolean')throw new Error('Tipo de línea de venta inválido.');
    const previous=previousItems.find(p=>optionKey(p.productId,p.variantId)===key);
    if(item.manual===true){const line=manualSnapshot(item,products,previous);if(trustedSnapshots&&item.totalCents!==line.totalCents)throw new Error(`El subtotal del respaldo no coincide: ${line.name}.`);return line;}
    if(previous?.manual)throw new Error('No se puede convertir un importe manual en un producto del catálogo.');
    const source=trustedSnapshots?item:previous||resolveProduct(products.find(p=>p.id===item.productId&&p.active),item.variantId);
    if(!source)throw new Error('Un producto ya no está disponible. Actualizá el catálogo antes de registrar la venta.');
    const line=snapshot(source,item.quantity);
    if(trustedSnapshots&&item.totalCents!==line.totalCents)throw new Error(`El subtotal del respaldo no coincide: ${line.name}.`);
    return line;
  });
}
export const saleItemsTotal=items=>items.reduce((sum,line)=>sum+line.totalCents,0);
export const soldQuantity=line=>line.manual?'':line.basis==='weight'?`${new Intl.NumberFormat('es-AR').format(line.quantity)} g`:`${line.quantity} ${line.quantity===1?'unidad':'unidades'}`;
export const receiptReference=entry=>`DS-${entry.date.replaceAll('-','')}-${entry.id.replace(/[^a-zA-Z0-9]/g,'').slice(0,12).toUpperCase()}`;

/** Ranking sobre ventas activas de la fuente diaria; las cantidades de gramos y unidades nunca se suman entre sí. */
/** @param {any} state @param {string|{from:string,to:string}} [period] */
export function productSalesReport(state,period='all'){
  const states=Array.isArray(state)?state:[state],sources=new Map(states.map(source=>[source.year,source]));
  const sales=states.flatMap(source=>source.entries.filter(e=>!e.voided&&!e.credit&&e.kind==='sale'&&entryInPeriod(e,source.year,period)));
  const eligible=sales.filter(e=>sources.get(Number(e.date.slice(0,4))).monthSources[e.date.slice(0,7)]!=='summary');
  const withItems=eligible.filter(e=>e.items?.some(i=>!i.manual)),rows=new Map();
  for(const sale of withItems){const amounts=netItemAmounts(sale);for(const [index,item]of sale.items.entries()){if(item.manual)continue;const key=`${optionKey(item.productId,item.variantId)}:${item.basis}`,old=rows.get(key)||{key,productId:item.productId,variantId:item.variantId||'',name:item.name,category:item.category,categories:productCategories(item),basis:item.basis,quantity:0,revenueCents:0,saleCount:0};old.quantity+=item.quantity;old.revenueCents+=amounts[index];old.saleCount++;rows.set(key,old);}}
  const summaryMonths=states.reduce((total,source)=>total+Object.keys(source.monthlySales).filter(m=>source.monthSources[m]==='summary'&&monthInPeriod(m,source.year,period)).length,0);
  return{rows:[...rows.values()].sort((a,b)=>b.saleCount-a.saleCount||b.revenueCents-a.revenueCents||a.name.localeCompare(b.name,'es')),detailedSales:withItems.length,undetailedSales:eligible.length-withItems.length,referenceSales:sales.length-eligible.length,summaryMonths,revenueCents:withItems.reduce((sum,entry)=>sum+netItemAmounts(entry).reduce((n,value,index)=>n+(entry.items[index].manual?0:value),0),0)};
}
export function filterAdminProducts(products,query='',category=''){
  const needle=normalizeName(query);
  return products.filter(p=>(!category||productCategories(p).includes(category))&&normalizeName(`${p.name} ${productCategories(p).join(' ')} ${(p.variants||[]).map(v=>v.name).join(' ')}`).includes(needle)).sort((a,b)=>a.category.localeCompare(b.category,'es')||a.name.localeCompare(b.name,'es'));
}

export function sortEntriesNewestFirst(entries){return entries.map((entry,index)=>({entry,index})).sort((a,b)=>b.entry.date.localeCompare(a.entry.date)||(b.entry.createdAt||'').localeCompare(a.entry.createdAt||'')||b.index-a.index).map(row=>row.entry);}

/** Orden de edición únicamente: el comprobante conserva el orden de items. */
export function saleItemsForEditor(items,recentKeys=[]){
  const priority=new Map();
  recentKeys.forEach(key=>{if(!priority.has(key))priority.set(key,priority.size);});
  return items.map((item,index)=>({item,index,rank:priority.get(optionKey(item.productId,item.variantId))??Infinity}))
    .sort((a,b)=>a.rank-b.rank||b.index-a.index).map(row=>row.item);
}
