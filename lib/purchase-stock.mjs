import {validateProducts} from './catalog.mjs';

/** Only inventory settings are accepted here; supplier receipts cannot edit public prices or names. */
export function purchaseStockProduct(product,setup){
 if(!product||!setup||!['shared','separate'].includes(setup.mode)||!['g','unit'].includes(setup.unit))throw Error('Elegí cómo controlar el stock del producto.');
 if(!Number.isSafeInteger(setup.units)||setup.units<1||setup.units>100000)throw Error('Revisá el consumo de stock por unidad o presentación.');
 if(!Array.isArray(setup.variants)||setup.variants.length!==(product.variants||[]).length||new Set(setup.variants.map(v=>v.id)).size!==setup.variants.length)throw Error('Las variantes cambiaron. Actualizá el producto antes de recibirlo.');
 const variants=(product.variants||[]).map(variant=>{
  const input=setup.variants.find(row=>row.id===variant.id);
  if(!input||!Number.isSafeInteger(input.units)||input.units<1||input.units>100000)throw Error('Revisá el consumo de stock de cada variante.');
  return {...variant,stockUnits:input.units,stockQuantity:0};
 });
 const [next]=validateProducts([{...product,stockMode:setup.mode,stockUnit:setup.unit,stockUnits:setup.units,stockQuantity:0,variants,lotTracking:false,lots:[]}]);
 return next;
}

export function samePurchaseStock(product,desired){
 return product.stockMode===desired.stockMode&&product.stockUnit===desired.stockUnit&&(product.stockUnits??1)===desired.stockUnits&&(product.variants||[]).every(variant=>(variant.stockUnits??1)===desired.variants.find(row=>row.id===variant.id)?.stockUnits);
}
