export const couponCode=value=>String(value||'').trim().toUpperCase();
export const couponState=raw=>raw?.coupons||{enabled:false,entries:[]};
function validateDiscountValue(type,value){
 if(!['percent','fixed'].includes(type)||!Number.isSafeInteger(value)||value<1||value>(type==='percent'?10000:10000000000))throw Error('Revisá el porcentaje (hasta 100%) o el importe del descuento.');
}
export function validateCoupon(input){
 const code=couponCode(input.code),id=String(input.id||'');
 if(!/^[A-Z0-9_-]{3,32}$/.test(code)||!/^[a-zA-Z0-9_-]{1,80}$/.test(id))throw Error('Usá un código de 3 a 32 letras, números, guiones o guiones bajos.');
 const type=input.type,value=Number(input.value),maxUses=input.maxUses===null?null:Number(input.maxUses),expiresAt=String(input.expiresAt||'');
 validateDiscountValue(type,value);
 if(maxUses!==null&&(!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>1000000))throw Error('El límite debe ser de 1 a 1.000.000 de usos.');
 if(expiresAt&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(expiresAt)||!Number.isFinite(Date.parse(expiresAt))))throw Error('Indicá un vencimiento válido.');
 if(maxUses===null&&!expiresAt)throw Error('Indicá una fecha de vencimiento o un límite de usos.');
 return{id,code,type,value,maxUses,expiresAt:expiresAt?new Date(expiresAt).toISOString():'',active:input.active!==false};
}
function discountAmount(type,value,subtotalCents){
 if(!Number.isSafeInteger(subtotalCents)||subtotalCents<0||subtotalCents>10000000000)throw Error('Subtotal inválido para el descuento.');
 return Math.min(subtotalCents,type==='fixed'?value:Number((BigInt(subtotalCents)*BigInt(value)+5000n)/10000n));
}
export function discountForSubtotal(rule,subtotalCents){
 if(!rule)return null;
 const {id,code,type,value}=validateCoupon({...rule,maxUses:1,expiresAt:''});
 return{id,code,type,value,subtotalCents,amountCents:discountAmount(type,value,subtotalCents)};
}
export function saleDiscountForSubtotal(rule,subtotalCents){
 if(rule?.source!=='manual')return discountForSubtotal(rule,subtotalCents);
 const {type,value}=rule;
 validateDiscountValue(type,value);
 if(type==='fixed'&&value>subtotalCents)throw Error('El descuento en pesos no puede superar el subtotal.');
 return{source:'manual',type,value,subtotalCents,amountCents:discountAmount(type,value,subtotalCents)};
}
export function discountLine(discount){
 const manual=discount.source==='manual';
 const quantity=manual?(discount.type==='percent'?new Intl.NumberFormat('es-AR').format(discount.value/100)+'%':'Monto fijo'):'Cupón';
 return{name:manual?'Descuento manual':'Descuento '+discount.code,quantity,totalCents:-discount.amountCents};
}
export function discountQuote(quote,rule){const subtotalCents=quote.lines.reduce((sum,line)=>sum+line.totalCents,0),discount=discountForSubtotal(rule,subtotalCents);return {...quote,subtotalCents,...(discount?{discount}:{}),totalCents:subtotalCents-(discount?.amountCents||0)};}
export function netSaleTotal(items,discount){const gross=items.reduce((sum,item)=>sum+item.totalCents,0);return gross-(saleDiscountForSubtotal(discount,gross)?.amountCents||0);}
export function couponForOrder(state,code,now=Date.now()){
 if(!state.enabled)throw Error('Los códigos de descuento no están habilitados.');
 const coupon=state.entries.find(row=>row.code===couponCode(code));
 if(!coupon||!coupon.active)throw Error('El código de descuento no está disponible.');
 if(coupon.expiresAt&&Date.parse(coupon.expiresAt)<=now)throw Error('El código de descuento venció.');
 const occupied=(coupon.usedCount||0)+Object.keys(coupon.holds||{}).length;
 if(coupon.maxUses!==null&&occupied>=coupon.maxUses)throw Error('El código alcanzó su límite de usos o está reservado en otro pedido.');
 return coupon;
}
export function holdCoupon(state,id,orderId,month){const next=structuredClone(state),row=next.entries.find(c=>c.id===id);if(!row)throw Error('Cupón no encontrado.');row.holds={...row.holds,[orderId]:{month,createdAt:new Date().toISOString()}};return next;}
export function settleCoupon(state,discount,orderId,consume=false){
 if(!discount||discount.source==='manual')return state;
 const next=structuredClone(state),row=next.entries.find(c=>c.id===discount.id);
 if(!row||!row.holds?.[orderId])throw Error('No se encuentra la reserva del descuento de este pedido.');
 delete row.holds[orderId];if(consume)row.usedCount=(row.usedCount||0)+1;return next;
}
/** Distribución proporcional sólo para el informe de productos; los comprobantes conservan el detalle bruto. */
export function netItemAmounts(entry){
 const items=entry.items||[],gross=items.reduce((sum,line)=>sum+line.totalCents,0),discount=entry.discount?.amountCents||0;
 if(!gross||!discount)return items.map(line=>line.totalCents);
 const parts=items.map((line,index)=>{const n=BigInt(discount)*BigInt(line.totalCents);return {index,amount:Number(n/BigInt(gross)),remainder:n%BigInt(gross)};});
 const remaining=discount-parts.reduce((sum,row)=>sum+row.amount,0),order=[...parts].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:a.remainder>b.remainder?-1:1);
 for(let i=0;i<remaining;i++)order[i].amount++;
 return items.map((line,index)=>line.totalCents-parts[index].amount);
}
