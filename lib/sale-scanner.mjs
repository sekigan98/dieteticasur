import {findBarcode} from './barcodes.mjs';
import {normalizeSaleItems} from './sales.mjs';
import {optionKey} from './product-options.mjs';
export function scanSaleItems(products,items,code){
 const p=findBarcode(products,code);if(!p)return null;
 const key=optionKey(p.id,p.variantId),quantity=p.basis==='weight'?p.baseGrams:1,exists=items.some(i=>optionKey(i.productId,i.variantId)===key);
 const next=exists?items.map(i=>optionKey(i.productId,i.variantId)===key?{...i,quantity:i.quantity+quantity}:i):[...items,{productId:p.id,variantId:p.variantId,quantity}];
 return normalizeSaleItems(next,products,items);
}
