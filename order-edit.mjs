import {saleDiscountForSubtotal} from './coupons.mjs';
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
export function editedOrderQuote(order,items,catalog,notes,discount=order.quote.discount){
 if(!Array.isArray(items)||!items.length||items.length>80)throw Error('El pedido debe conservar entre 1 y 80 productos. Si no se va a preparar, rechazalo.');
 if(items.some(i=>!i||i.manual))throw Error('Elegí productos del catálogo para editar el pedido.');
 for(const item of items){
  const product=resolveProduct(catalog.products.find(p=>p.id===item.productId&&p.active),item.variantId);
  const old=order.quote.lines.find(l=>optionKey(l.id,l.variantId)===optionKey(item.productId,item.variantId));
  if(!product)throw Error('«'+(old?.name||item.productId)+'» ya no está disponible. Quitalo del pedido o elegí un reemplazo.');
  if(old&&old.basis!==product.basis)throw Error('Cambió la forma de venta de «'+old.name+'». Quitalo y elegí una presentación para revisar su cantidad.');
 }
 const normalized=normalizeSaleItems(items,catalog.products,orderSaleItems(order.quote)),totalCents=saleItemsTotal(normalized);
 if(!Number.isSafeInteger(totalCents)||totalCents<1||totalCents>10000000000)throw Error('El total del pedido debe ser mayor a cero y no superar $100.000.000.');
 checkStock(normalized,catalog.products);
 if(notes!==undefined&&(typeof notes!=='string'||notes.length>500))throw Error('Las aclaraciones del pedido admiten hasta 500 caracteres.');
 if(discount&&discount.source!=='manual'&&(!order.quote.discount||['id','code','type','value'].some(key=>discount[key]!==order.quote.discount[key])))throw Error('El cupón debe corresponder al pedido guardado.');
 const applied=saleDiscountForSubtotal(discount,totalCents);
 const quote={...order.quote,catalogVersion:catalog.version,subtotalCents:totalCents,totalCents:totalCents-(applied?.amountCents||0),notes:notes===undefined?order.quote.notes:notes.trim(),lines:normalized.map(i=>({...i,id:i.productId,quantityText:soldQuantity(i)}))};
 if(applied)quote.discount=applied;else delete quote.discount;
 return quote;
}
