import {randomUUID} from 'node:crypto';
import {couponState,validateCoupon,couponForOrder,discountQuote} from '../coupons.mjs';
import {quoteProducts} from '../catalog.mjs';
import {emptyCatalog,catalogView} from './store.mjs';
import {recoverStock} from './stock-transaction.mjs';
import {requireAdmin,bodyJSON,HttpError,json,rateLimit} from './security.mjs';
export async function couponsApi(req,services){
 requireAdmin(req);const body=req.method==='GET'?null:await bodyJSON(req,20000);
 if(!['GET','POST'].includes(req.method))throw new HttpError(405,'Método no permitido.');
 for(let attempt=0;attempt<8;attempt++){
  await recoverStock(services.catalog,services.finance);const previous=await services.catalog.getWithMetadata('catalog',{type:'json'}),raw=previous?.data||emptyCatalog();
  if(raw.inventoryPending)continue;
  const state=couponState(raw);
  if(req.method==='GET')return json({enabled:state.enabled,coupons:state.entries.map(({holds,...row})=>({...row,heldCount:Object.keys(holds||{}).length}))});
  const next=structuredClone(state);
  if(body.action==='settings')next.enabled=body.enabled===true;
  else if(body.action==='save'){
   let row;try{row=validateCoupon({...body.coupon,id:body.coupon?.id||randomUUID()});}catch(error){throw new HttpError(400,error.message);}
   const old=next.entries.find(c=>c.id===row.id),occupied=(old?.usedCount||0)+Object.keys(old?.holds||{}).length;
   if(next.entries.some(c=>c.code===row.code&&c.id!==row.id))throw new HttpError(400,'Ese código ya existe. Usá otro nombre.');
   if(old&&occupied&&['code','type','value'].some(key=>row[key]!==old[key]))throw new HttpError(409,'Este cupón ya tiene usos o reservas. Conservá su código y descuento; podés pausarlo o crear otro.');
   if(row.maxUses!==null&&row.maxUses<occupied)throw new HttpError(400,'El límite no puede ser menor que los usos y reservas actuales.');
   if(body.expectedUpdatedAt!==undefined&&(old?.updatedAt||'')!==body.expectedUpdatedAt)throw new HttpError(409,'El cupón cambió en otro dispositivo. Actualizá la lista antes de editarlo.');
   const saved={...row,holds:old?.holds||{},usedCount:old?.usedCount||0,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
   if(old)next.entries=next.entries.map(c=>c.id===row.id?saved:c);else{if(next.entries.length>=200)throw new HttpError(400,'Podés administrar hasta 200 códigos.');next.entries.push(saved);}
  }else throw new HttpError(400,'Acción de cupón inválida.');
  const result=await services.catalog.setJSON('catalog',{...raw,coupons:next},previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
  if(result.modified)return json({enabled:next.enabled,coupons:next.entries.map(({holds,...row})=>({...row,heldCount:Object.keys(holds||{}).length}))});
 }
 throw new HttpError(409,'Los descuentos se actualizaron al mismo tiempo. Volvé a guardar.');
}
export async function previewCoupon(req,services,ip){
 if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');
 const body=await bodyJSON(req,20000);await rateLimit(services.security,'coupon-preview',ip||'local',40,600000);await recoverStock(services.catalog,services.finance);
 const raw=await services.catalog.get('catalog',{type:'json'})||emptyCatalog(),catalog=catalogView(raw);
 if(!catalog.published||catalog.version!==body.catalogVersion)throw new HttpError(409,'Actualizá el catálogo antes de aplicar el código.');
 try{const lines=quoteProducts(catalog,body.items),coupon=couponForOrder(couponState(raw),body.code);return json(discountQuote({lines},coupon));}catch(error){throw new HttpError(400,error.message);}
}
