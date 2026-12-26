import {saveContact} from './directory.mjs';
import {couponState,couponCode,couponForOrder,discountQuote,holdCoupon,settleCoupon} from '../coupons.mjs';
import {editedOrderQuote,orderRevision,orderSaleItems} from '../order-edit.mjs';
import {reservationFor} from '../reservations.mjs';
import {createHash,randomUUID} from 'node:crypto';import {HttpError,json,bodyJSON,requireAdmin,rateLimit} from './security.mjs';import {readCatalog,catalogView,emptyCatalog} from './store.mjs';import {buildQuote,buildMessage} from '../catalog.mjs';import {inventoryToday,validDate} from '../inventory.mjs';import {resolveProduct} from '../product-options.mjs';import {financeApi} from './finance-api.mjs';import {recoverStock,commitStock} from './stock-transaction.mjs';import {paymentMethods} from '../payments.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v),monthValid=m=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(String(m)),keyFor=month=>'web-orders-'+month;
const fingerprint=body=>createHash('sha256').update(JSON.stringify({items:body.items,customer:body.customer,phone:body.phone||'',fulfillment:body.fulfillment,payment:body.payment,deliveryAddress:body.deliveryAddress||'',notes:body.notes||'',catalogVersion:body.catalogVersion,...(couponCode(body.couponCode)?{couponCode:couponCode(body.couponCode)}:{})})).digest('hex');
async function mutate(store,month,fn){for(let i=0;i<8;i++){const old=await store.getWithMetadata(keyFor(month),{type:'json'}),data=old?.data||{orders:[],version:'initial'},next=structuredClone(data),result=await fn(next);next.version=randomUUID();const saved=await store.setJSON(keyFor(month),next,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});if(saved.modified)return result;}throw new HttpError(409,'Los pedidos se actualizaron al mismo tiempo. Volvé a intentar.');}
function publicResult(row,settings){return{reserved:row.reserved===true&&['pending','confirming'].includes(row.status),reference:row.reference,quote:row.quote,whatsappUrl:'https://wa.me/'+settings.whatsapp+'?text='+encodeURIComponent(row.message),status:row.status};}
export async function createWebOrder(req,services,ip='local') {
 const body=await bodyJSON(req,30000);
 if(!uuid(body.requestId)||!monthValid(body.intentMonth))throw new HttpError(400,'Volvé a preparar el pedido desde el carrito.');
 await rateLimit(services.security,'web-order',ip,30,3600000);
 const hash=fingerprint(body);
 for(let attempt=0;attempt<8;attempt++){
  await recoverStock(services.catalog,services.finance);
  const base=await services.catalog.getWithMetadata('catalog',{type:'json'}),raw=base?.data||emptyCatalog(),catalog=catalogView(raw);
  const previous=await services.finance.getWithMetadata(keyFor(body.intentMonth),{type:'json'}),existing=previous?.data.orders.find(o=>o.id===body.requestId);
  if(existing){if(existing.fingerprint!==hash)throw new HttpError(409,'Ese intento ya tiene otro pedido. Usá Armar un pedido nuevo.');return json(publicResult(existing,catalog.settings));}
  if(body.intentMonth!==inventoryToday().slice(0,7))throw new HttpError(409,'Ese pedido quedó pendiente de otro mes. Volvé a armarlo para revisar disponibilidad.','ORDER_NOT_SAVED');
  if(!catalog.published)throw new HttpError(409,'El catálogo está en preparación. Consultanos por WhatsApp.','ORDER_NOT_SAVED');
  if(body.catalogVersion!==catalog.version)throw new HttpError(409,'Los precios cambiaron. Actualizá el catálogo y revisá tu pedido.','ORDER_NOT_SAVED');
  let quote;try{if(!body.payment)throw Error('Elegí cómo preferís pagar.');quote=buildQuote(catalog,body);}catch(e){throw new HttpError(400,e.message);}
  let coupons;
  if(couponCode(body.couponCode)){try{const state=couponState(raw),coupon=couponForOrder(state,body.couponCode);if(body.couponPreview&&['id','type','value'].some(key=>body.couponPreview[key]!==coupon[key]))throw Error('El descuento cambió. Aplicá de nuevo el código y revisá el total antes de enviar el pedido.');quote=discountQuote(quote,coupon);coupons=holdCoupon(state,coupon.id,body.requestId,body.intentMonth);}catch(error){throw new HttpError(400,error.message,'ORDER_NOT_SAVED');}}
  const reservation=reservationFor(catalog.products,quote),reserved=catalog.settings.reserveOrderStock===true&&reservation.effects.length>0;
  const row={id:body.requestId,reference:'DS-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase(),fingerprint:hash,status:'pending',reserveStock:catalog.settings.reserveOrderStock===true,reserved,quote,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
  row.message=buildMessage(quote,catalog.settings,row.reference);
  const next=structuredClone(previous?.data||{orders:[],version:'initial'});
  if(next.orders.length>=5000)throw new HttpError(503,'La lista mensual de pedidos necesita revisión del local. Contactanos por WhatsApp.','ORDER_NOT_SAVED');
  next.orders.push(row);next.version=randomUUID();
  const reservations={...raw.stockReservations,...(reserved?{[row.id]:{...reservation,month:body.intentMonth}}:{})};
  try{await commitStock({catalogStore:services.catalog,financeStore:services.finance,base,key:keyFor(body.intentMonth),previous,next,reservations,coupons,changed:reserved});await saveContact(services.finance,'customers',{name:quote.customer,phone:quote.phone,address:quote.deliveryAddress},{automatic:true}).catch(()=>{});return json(publicResult(row,catalog.settings),201);}
  catch(e){if(e.status!==409)throw e;}
 }
 throw new HttpError(409,'El stock se actualizó mientras preparabas el pedido. Volvé a intentar.');
}
async function rejectOrder(services,month,id){
 for(let attempt=0;attempt<8;attempt++){
  await recoverStock(services.catalog,services.finance);
  const base=await services.catalog.getWithMetadata('catalog',{type:'json'}),previous=await services.finance.getWithMetadata(keyFor(month),{type:'json'}),next=structuredClone(previous?.data||{orders:[]}),row=next.orders.find(o=>o.id===id);
  if(!row)throw new HttpError(404,'Pedido no encontrado.');
  if(row.status==='rejected')return row;
  if(row.status!=='pending')throw new HttpError(409,'El pedido ya se confirmó o tiene una confirmación pendiente.');
  row.status='rejected';row.updatedAt=new Date().toISOString();next.version=randomUUID();
  const reservations={...base?.data.stockReservations},held=!!reservations[id];delete reservations[id];
  let coupons;try{if(row.quote.discount)coupons=settleCoupon(couponState(base?.data),row.quote.discount,id);}catch(error){throw new HttpError(409,error.message);}
  try{await commitStock({catalogStore:services.catalog,financeStore:services.finance,base,key:keyFor(month),previous,next,reservations,coupons,changed:held});return row;}catch(e){if(e.status!==409)throw e;}
 }
 throw new HttpError(409,'Los pedidos cambiaron al mismo tiempo. Volvé a intentar.');
}
async function editOrder(services,month,body){
 if(!uuid(body.editId)||body.reviewed!==true||typeof body.revision!=='string')throw new HttpError(400,'Revisá los productos y el total antes de guardar el pedido.');
 const hash=createHash('sha256').update(JSON.stringify({items:body.items,notes:body.notes,revision:body.revision,catalogVersion:body.catalogVersion,discount:body.discount})).digest('hex');
 for(let attempt=0;attempt<8;attempt++){
  await recoverStock(services.catalog,services.finance);
  const base=await services.catalog.getWithMetadata('catalog',{type:'json'}),raw=base?.data||emptyCatalog(),previous=await services.finance.getWithMetadata(keyFor(month),{type:'json'}),next=structuredClone(previous?.data||{orders:[]}),row=next.orders.find(o=>o.id===body.id);
  if(!row)throw new HttpError(404,'Pedido no encontrado.');
  if(row.lastEdit?.id===body.editId){if(row.lastEdit.hash!==hash)throw new HttpError(409,'Ese intento ya guardó otros cambios. Actualizá el pedido antes de editarlo.');if(row.status!=='pending')throw new HttpError(409,'Los cambios de ese intento se guardaron, pero el pedido ya cambió de estado. Cerrá la edición y actualizá los pedidos.');return row;}
  if(row.status!=='pending'||row.confirmation||row.saleId)throw new HttpError(409,'Sólo se pueden editar pedidos pendientes, sin una venta ni confirmación en curso.');
  if(orderRevision(row)!==body.revision)throw new HttpError(409,'Este pedido cambió desde otro dispositivo. Tu edición sigue abierta; revisá la versión guardada antes de reemplazarla.');
  if(raw.version!==body.catalogVersion)throw new HttpError(409,'El catálogo cambió. Actualizá el catálogo para revisar disponibilidad y artículos nuevos sin perder las cantidades que editaste.');
  const reservations={...raw.stockReservations};delete reservations[row.id];
  const catalog=catalogView({...raw,stockReservations:reservations});
  let quote;try{quote=editedOrderQuote(row,body.items,catalog,body.notes,body.discount===undefined?row.quote.discount:body.discount);}catch(e){throw new HttpError(400,e.message);}
  const reservation=reservationFor(catalog.products,quote),reserved=(row.reserveStock??row.reserved)===true&&reservation.effects.length>0;
  if(reserved)reservations[row.id]={...reservation,month};
  const now=new Date().toISOString();
  row.history=[...(row.history||[]),{at:now,revision:orderRevision(row),quote:row.quote}].slice(-10);
  let coupons;
  if(row.quote.discount?.id&&row.quote.discount.source!=='manual'&&quote.discount?.id!==row.quote.discount.id)coupons=settleCoupon(couponState(raw),row.quote.discount,row.id);
  row.quote=quote;row.reserved=reserved;row.revision=randomUUID();row.revisionNumber=(row.revisionNumber||0)+1;row.updatedAt=now;row.lastEdit={id:body.editId,hash};
  row.message=buildMessage(quote,catalog.settings,row.reference);next.version=randomUUID();
  try{await commitStock({catalogStore:services.catalog,financeStore:services.finance,base,key:keyFor(month),previous,next,reservations,coupons,changed:!!raw.stockReservations?.[row.id]||reserved});return row;}catch(e){if(e.status!==409)throw e;}
 }
 throw new HttpError(409,'Los pedidos o el stock cambiaron al mismo tiempo. Volvé a guardar; tu edición se conserva.');
}
async function completeOrder(services,month,id,confirmation){
 for(let attempt=0;attempt<8;attempt++){
  await recoverStock(services.catalog,services.finance);
  const base=await services.catalog.getWithMetadata('catalog',{type:'json'}),previous=await services.finance.getWithMetadata(keyFor(month),{type:'json'}),next=structuredClone(previous?.data),row=next?.orders.find(order=>order.id===id);
  if(!row)throw new HttpError(404,'Pedido no encontrado.');if(row.status==='confirmed')return row;
  if(row.status!=='confirming')throw new HttpError(409,'El pedido cambió de estado antes de completar su venta.');
  let coupons;try{if(row.quote.discount)coupons=settleCoupon(couponState(base?.data),row.quote.discount,id,true);}catch(error){throw new HttpError(409,error.message);}
  row.status='confirmed';row.saleId=confirmation.saleId;row.saleDate=confirmation.date;row.updatedAt=new Date().toISOString();next.version=randomUUID();
  try{await commitStock({catalogStore:services.catalog,financeStore:services.finance,base,key:keyFor(month),previous,next,coupons});return row;}catch(error){if(error.status!==409)throw error;}
 }
 throw new HttpError(409,'La venta está registrada. Volvé a comprobar este pedido para completar su estado.');
}
function checkOrderRevision(row,body){
 if(body.revision===undefined&&!row.revision)return;
 if(body.revision!==orderRevision(row))throw new HttpError(409,'El pedido se editó desde que lo abriste. Revisá el nuevo detalle y total antes de confirmar el cobro.');
}
async function financeState(req,services,date){const url=new URL(req.url);url.pathname='/api/admin/finance';url.search='?year='+date.slice(0,4);const r=await financeApi(new Request(url,{headers:req.headers}),services.finance,services.catalog,services.fiscal);if(!r.ok)throw new HttpError(r.status,(await r.json()).error);return r.json();}
const sameSale=(entry,row)=>entry&&entry.kind==='sale'&&entry.amountCents===row.quote.totalCents&&entry.items?.length===row.quote.lines.length&&row.quote.lines.every(l=>entry.items.some(i=>i.productId===l.id&&(i.variantId||'')===(l.variantId||'')&&i.quantity===l.quantity&&i.priceCents===l.priceCents));
export async function webOrdersApi(req,services){requireAdmin(req);const params=new URL(req.url).searchParams,month=params.get('month')||inventoryToday().slice(0,7);if(!monthValid(month))throw new HttpError(400,'Elegí un mes válido.');await recoverStock(services.catalog,services.finance);if(req.method==='GET'){const data=await services.finance.get(keyFor(month),{type:'json'}),status=params.get('status')||'pending',query=(params.get('q')||'').toLowerCase(),offset=Math.max(0,Number(params.get('offset'))||0),rows=(data?.orders||[]).filter(o=>(status==='all'||o.status===status||status==='pending'&&o.status==='confirming')&&(!query||(o.reference+' '+o.quote.customer+' '+o.quote.phone).toLowerCase().includes(query))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));const state=await financeState(req,services,month+'-01');return json({orders:rows.slice(offset,offset+50),total:rows.length,nextOffset:offset+50<rows.length?offset+50:null,methods:paymentMethods(state.settings).filter(m=>m.active).map(m=>({id:m.id,name:m.name}))});}if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');const body=await bodyJSON(req,40000);if(!uuid(body.id))throw new HttpError(400,'Pedido inválido.');const data=await services.finance.get(keyFor(month),{type:'json'}),found=data?.orders.find(o=>o.id===body.id);if(!found)throw new HttpError(404,'Pedido no encontrado.');if(body.action==='edit'){const row=await editOrder(services,month,body);return json({order:row,message:'Pedido actualizado. Revisá el nuevo total con el cliente antes de confirmar el cobro.'});}
if(body.action==='receipt'){if(found.status!=='confirmed'||!found.saleDate||!found.saleId)throw new HttpError(409,'El pedido todavía no tiene una venta confirmada.');const state=await financeState(req,services,found.saleDate);if(found.confirmation?.generation!==state.generation)throw new HttpError(409,'Esta venta pertenece a una gestión anterior. Revisá el respaldo correspondiente.');const sale=state.entries.find(e=>e.id===found.saleId);if(!sameSale(sale,found)||sale.voided)throw new HttpError(409,'La venta asociada cambió o fue anulada. Abrí su comprobante desde Ventas y gastos.');return json({order:found,sale});}
if(body.action==='reject'){const row=await rejectOrder(services,month,body.id);return json({order:row,message:'Pedido rechazado. Se liberó cualquier stock reservado.'});}if(body.action!=='confirm'||body.paid!==true)throw new HttpError(400,'Confirmá que recibiste el pago antes de registrar la venta.');if(found.status==='confirmed')return json({order:found,message:'Este pedido ya estaba confirmado.'});if(found.status==='rejected')throw new HttpError(409,'Este pedido fue rechazado.');checkOrderRevision(found,body);const date=found.confirmation?.date||body.date||inventoryToday();if(!validDate(date)||date>inventoryToday())throw new HttpError(400,'Elegí la fecha real del cobro, sin fechas futuras.');const current=await financeState(req,services,date),method=found.confirmation?.method||String(body.method||'');if(!paymentMethods(current.settings).some(m=>m.id===method&&m.active))throw new HttpError(400,'Elegí el medio por el que efectivamente cobraste.');const row=await mutate(services.finance,month,next=>{const r=next.orders.find(o=>o.id===body.id);if(r.status==='confirmed')return r;if(r.status==='rejected')throw new HttpError(409,'El pedido fue rechazado.');checkOrderRevision(r,body);r.status='confirming';r.confirmation??={saleId:'web-'+r.id,date,method,generation:current.generation};r.updatedAt=new Date().toISOString();return r;});if(row.status==='confirmed')return json({order:row,message:'Pedido ya confirmado.'});const c=row.confirmation;if(c.generation!==current.generation)throw new HttpError(409,'Se vació la gestión durante esta confirmación. Revisá el pedido antes de seguir; no se generará otra venta.');let state=await financeState(req,services,c.date),sale=state.entries.find(e=>e.id===c.saleId);
 if(!sale){try{const catalog=await readCatalog(services.catalog);for(const line of row.quote.lines){const p=resolveProduct(catalog.products.find(p=>p.id===line.id&&p.active),line.variantId);if(!p||p.basis!==line.basis)throw new HttpError(400,'Revisá «'+line.name+'»: cambió su presentación o disponibilidad desde el pedido. Editá el detalle antes de registrar la venta.');}const url=new URL(req.url);url.pathname='/api/admin/finance';url.search='?year='+c.date.slice(0,4);const entry={id:c.saleId,kind:'sale',saleScope:'single',date:c.date,title:'Pedido '+row.reference,category:'Ventas',customer:row.quote.customer,customerPhone:row.quote.phone||'',customerAddress:row.quote.deliveryAddress||'',notes:'Pedido web '+row.reference+'. '+(row.quote.notes||''),items:row.quote.lines.map(l=>({productId:l.id,variantId:l.variantId,quantity:l.quantity})),...(row.quote.discount?{discount:row.quote.discount}:{}),payments:[{method:c.method,grossCents:row.quote.totalCents}]};const result=await financeApi(new Request(url,{method:'POST',headers:req.headers,body:JSON.stringify({action:'saveEntry',version:state.version,generation:state.generation,entry})}),services.finance,services.catalog,services.fiscal,row.reserved?row.id:undefined,row.quote.discount,orderSaleItems(row.quote));if(!result.ok)throw new HttpError(result.status,(await result.json()).error);state=await result.json();sale=state.entries.find(e=>e.id===c.saleId);}catch(error){if(error.status===400)await mutate(services.finance,month,next=>{const r=next.orders.find(o=>o.id===body.id);if(r?.status==='confirming'){r.status='pending';delete r.confirmation;}});else{const latest=await financeState(req,services,c.date).catch(()=>null);if(latest)sale=latest.entries.find(e=>e.id===c.saleId);}if(!sale)throw error;}}
 if(!sameSale(sale,row))throw new HttpError(409,'La venta asociada cambió. Revisala en Ventas antes de modificar el pedido.');const confirmed=await completeOrder(services,month,body.id,c);return json({order:confirmed,sale,message:'Pedido confirmado, venta registrada y stock actualizado.'});}
