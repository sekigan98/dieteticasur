import {discountQuote} from './coupons.mjs';
import {normalizeSaleItems,saleItemsTotal,soldQuantity} from './sales.mjs';
import {resolveProduct,optionKey} from './product-options.mjs';
import {checkStock} from './stock.mjs';

export const orderRevision=order=>order.revision||order.fingerprint||order.createdAt;
export function orderSaleItems(quote,products=[],currentPrices=false){
 return quote.lines.map(line=>{
  const base=products.find(p=>p.id===line.id),current=currentPrices?resolveProduct(base,line.variantId):null;
  const source=current||{...line,productId:line.id,category:line.category||base?.category||'Pedido web',categories:line.categories||base?.categories,productName:line.productName||base?.name||line.name};
  return normalizeSaleItems([{productId:line.id,variantId:line.variantId,quantity:line.quantity}],products,[{...source,productId:line.id}])[0];
 });
}
export function editedOrderQuote(order,items,catalog,notes){
 if(!Array.isArray(items)||!items.length||items.length>80)throw Error('El pedido debe conservar entre 1 y 80 productos. Si no se va a preparar, rechazalo.');
 if(items.some(i=>!i||i.manual))throw Error('Elegí productos del catálogo para editar el pedido.');
 for(const item of items){
  const product=resolveProduct(catalog.products.find(p=>p.id===item.productId&&p.active),item.variantId);
  if(!product){const old=order.quote.lines.find(l=>optionKey(l.id,l.variantId)===optionKey(item.productId,item.variantId));throw Error('«'+(old?.name||item.productId)+'» ya no está disponible. Quitalo del pedido o elegí un reemplazo.');}
 }
 const normalized=normalizeSaleItems(items,catalog.products),totalCents=saleItemsTotal(normalized);
 if(!Number.isSafeInteger(totalCents)||totalCents<1||totalCents>10000000000)throw Error('El total del pedido debe ser mayor a cero y no superar $100.000.000.');
 checkStock(normalized,catalog.products);
 if(notes!==undefined&&(typeof notes!=='string'||notes.length>500))throw Error('Las aclaraciones del pedido admiten hasta 500 caracteres.');
 const quote={...order.quote,catalogVersion:catalog.version,totalCents,notes:notes===undefined?order.quote.notes:notes.trim(),lines:normalized.map(i=>({...i,id:i.productId,quantityText:soldQuantity(i)}))};return order.quote.discount?discountQuote(quote,order.quote.discount):quote;
}
