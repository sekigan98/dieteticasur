import {amountCents} from './finance.mjs';
import {saleDiscountForSubtotal} from './coupons.mjs';

export function manualDiscount(type,text,subtotalCents){
 if(!type)return null;
 if(type==='percent'&&!/^\d+(?:[.,]\d{1,2})?$/.test(String(text).trim()))throw Error('Ingresá un porcentaje con hasta dos decimales.');
 return saleDiscountForSubtotal({source:'manual',type,value:amountCents(text)},subtotalCents);
}
