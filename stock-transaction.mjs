import {randomUUID} from 'node:crypto';
import {emptyCatalog} from './store.mjs';
import {HttpError} from './security.mjs';
const tag=data=>data?.version||data?.generation;
/** Registro duradero: si el proceso se corta, otra lectura termina la escritura pendiente antes de ofrecer stock. */
export async function recoverStock(catalogStore,financeStore){
 for(let attempt=0;attempt<6;attempt++){
  const record=await catalogStore.getWithMetadata('catalog',{type:'json'}),pending=record?.data?.inventoryPending;
  if(!pending)return;
  if(!financeStore)throw new HttpError(503,'Hay una actualización de stock pendiente. Volvé a intentar.');
  const target=await financeStore.getWithMetadata(pending.key,{type:'json'});let committed=tag(target?.data)===tag(pending.next);
  if(pending.extraTargets?.length){
   const targets=[...pending.extraTargets,{key:pending.key,next:pending.next,expectedEtag:pending.expectedEtag}],read=await Promise.all(targets.map(t=>financeStore.getWithMetadata(t.key,{type:'json'})));
   const applied=targets.some((t,i)=>tag(read[i]?.data)===tag(t.next)),conflict=targets.some((t,i)=>tag(read[i]?.data)!==tag(t.next)&&(read[i]?.etag||null)!==t.expectedEtag);
   if(conflict&&applied)throw new HttpError(503,'La operación entre años necesita recuperar su registro pendiente. Conservá la venta y reintentá la consulta.');
   if(conflict){
    const rollback={...record.data,...pending.previousCatalogPatch,stockPools:pending.previousPools,stockVersion:pending.previousStockVersion,stockReservations:pending.previousReservations||{},...(Object.hasOwn(pending,'previousCoupons')?{coupons:pending.previousCoupons}:{})};delete rollback.inventoryPending;
    if((await catalogStore.setJSON('catalog',rollback,{onlyIfMatch:record.etag})).modified)throw new HttpError(409,'La gestión cambió durante el cobro. No se aplicó la operación.');continue;
   }
   for(let i=0;i<targets.length;i++){const t=targets[i];if(tag(read[i]?.data)===tag(t.next))continue;const result=await financeStore.setJSON(t.key,t.next,read[i]?{onlyIfMatch:read[i].etag}:{onlyIfNew:true});if(!result.modified)throw new HttpError(503,'El cobro quedó pendiente de recuperación. Consultá la misma operación antes de volver a cargarlo.');}
   committed=true;
  }
  if(!committed){
   if((target?.etag||null)!==pending.expectedEtag){
    const rollback={...record.data,...pending.previousCatalogPatch,...(Object.hasOwn(pending,'previousCoupons')?{coupons:pending.previousCoupons}:{}),stockPools:pending.previousPools,stockVersion:pending.previousStockVersion,stockReservations:pending.previousReservations||{}};delete rollback.inventoryPending;
    const result=await catalogStore.setJSON('catalog',rollback,{onlyIfMatch:record.etag});if(!result.modified)continue;
    throw new HttpError(409,'La gestión cambió durante el registro. El stock no se descontó; actualizá los datos.');
   }
   const result=await financeStore.setJSON(pending.key,pending.next,target?{onlyIfMatch:target.etag}:{onlyIfNew:true});
   if(!result.modified)continue;
   committed=true;
  }
  if(committed){const clean={...record.data};delete clean.inventoryPending;const result=await catalogStore.setJSON('catalog',clean,{onlyIfMatch:record.etag});if(result.modified)return;}
 }
 throw new HttpError(409,'Hay otra actualización en curso. Actualizá antes de guardar.');
}
export async function commitStock({catalogStore,financeStore,base,key,previous,next,pools,changed,reservations,coupons,catalogPatch,extraTargets}){
 const raw=base?.data||emptyCatalog();if(raw.inventoryPending)throw new HttpError(409,'Hay un movimiento pendiente. Reintentá guardar.','STOCK_BUSY');
 const previousCatalogPatch=catalogPatch?Object.fromEntries(Object.keys(catalogPatch).map(field=>[field,raw[field]??null])):{};
 const staged={...raw,...catalogPatch,...(coupons!==undefined?{coupons}:{}),...(reservations!==undefined?{stockReservations:reservations}:{}),...(changed||raw.stockPools!==undefined?{stockPools:pools??raw.stockPools??{}}:{}),...(changed?{stockVersion:randomUUID()}:{}),inventoryPending:{id:randomUUID(),key,expectedEtag:previous?.etag||null,next,...(extraTargets?.length?{extraTargets:extraTargets.map(t=>({key:t.key,next:t.next,expectedEtag:t.previous?.etag||null}))}:{}),previousCatalogPatch,previousCoupons:raw.coupons||null,previousReservations:raw.stockReservations||{},previousPools:raw.stockPools||{},previousStockVersion:raw.stockVersion||'initial'}};
 const prepared=await catalogStore.setJSON('catalog',staged,base?{onlyIfMatch:base.etag}:{onlyIfNew:true});
 if(!prepared.modified)throw new HttpError(409,'El catálogo o stock cambió al mismo tiempo. Reintentá guardar.','STOCK_BUSY');
 try{await recoverStock(catalogStore,financeStore);}catch(error){
  // Nunca devolver una reserva por un fallo de red: otro proceso puede estar confirmando la misma escritura.
  // La intención duradera se termina antes de aceptar la siguiente operación; la versión evita repetirla.
  try{const target=await financeStore.getWithMetadata(key,{type:'json'});
   if(tag(target?.data)===tag(next)){await recoverStock(catalogStore,financeStore);}
   else if((target?.etag||null)!==(previous?.etag||null)){await recoverStock(catalogStore,financeStore);throw error;}
   else throw new HttpError(503,'No se pudo confirmar el resultado. Hay una operación pendiente; actualizá los datos antes de volver a cargarla.');
  }catch(resultError){if(resultError instanceof HttpError)throw resultError;throw new HttpError(503,'Hay una operación pendiente de confirmar. Actualizá los datos antes de volver a cargarla.');}
 }

 const saved=await financeStore.get(key,{type:'json'}),operation=next.appliedOperations?.at(-1);
 const uniqueOperation=operation&&!previous?.data?.appliedOperations?.some(row=>row.id===operation.id);
 if(tag(saved)!==tag(next)&&!(uniqueOperation&&saved?.appliedOperations?.some(row=>row.id===operation.id&&row.digest===operation.digest)))throw new HttpError(409,'La gestión se actualizó desde otro dispositivo. Revisá los movimientos guardados.');
}
