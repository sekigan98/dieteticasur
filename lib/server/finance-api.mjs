import {withAccountDetails} from '../account-settlement.mjs';
import {applyAccountStock} from '../account-stock.mjs';
import {applyManagement,managementActions,guardManagementMutation,attachDrawer} from '../management.mjs';
import {readDirectory,saveContact,contactPhone} from './directory.mjs';
import {guardFiscalMutation,fiscalSaleKey} from './fiscal-api.mjs';
import {recoverStock,commitStock} from './stock-transaction.mjs';
import {applySaleStock} from '../stock.mjs';
import {upgradePaymentSettings} from '../payments.mjs';
import { catalogView,emptyCatalog } from './store.mjs';
import { randomUUID,createHash } from 'node:crypto';
import {sameValue,stableJSON,financeTarget} from '../concurrent-edits.mjs';
import {normalizeSaleItems,saleItemsTotal} from '../sales.mjs';
import {saleDiscountForSubtotal} from '../coupons.mjs';
import {resolveProduct} from '../product-options.mjs';
import { emptyFinance,applyFinanceCommand } from '../finance.mjs';
import { requireAdmin,bodyJSON,HttpError,json } from './security.mjs';
const ACTIVE_KEY='finance-active-generation';
const generationOf=meta=>meta?.data?.generation||'legacy';
const keyFor=(year,generation)=>generation==='legacy'?`year-${year}`:`generation-${generation}/year-${year}`;
function blank(year,meta){const state=emptyFinance(year);if(meta?.data?.settingsTemplate)state.settings={...meta.data.settingsTemplate,openingCents:0};return state;}
function upgraded(state){return withAccountDetails({...state,settings:upgradePaymentSettings(state.settings)});}
function withGeneration(state,generation){const view=upgraded(state);return {...view,entries:view.entries.filter(entry=>!entry.credit),generation};}

function checkCurrentSalePrices(entry,products){
  for(const item of entry.items){
    if(item?.manual||!item?.basis)continue;
    const option=resolveProduct(products.find(product=>product.id===item.productId&&product.active),item.variantId);
    if(option&&option.basis!==item.basis)throw new HttpError(409,`Cambió la forma de venta de ${option.name}. Quitalo y volvé a agregarlo para revisar su cantidad.`,'SALE_UNIT_CHANGED');
  }
  const items=normalizeSaleItems(entry.items,products);
  const subtotal=saleItemsTotal(items),quoted=saleItemsTotal(entry.items);
  if(!Number.isSafeInteger(quoted)||items.every((item,index)=>item.totalCents===entry.items[index].totalCents))return;
  const paid=entry.credit?entry.amountCents:(entry.payments||[]).reduce((sum,row)=>sum+row.grossCents,0);
  const discount=saleDiscountForSubtotal(entry.discount,quoted);
  if(quoted-(discount?.amountCents||0)===paid)throw new HttpError(409,'Cambió el precio de un producto mientras preparabas la venta. Revisá el total actualizado antes de confirmar.','SALE_PRICE_CHANGED',{items,totalCents:subtotal});
}

export async function financeApi(req,store,catalogStore,fiscalStore,reservationId,trustedDiscount,trustedItems=null){
  requireAdmin(req);const year=Number(new URL(req.url).searchParams.get('year'));
  if(!Number.isInteger(year)||year<2020||year>2100)throw new HttpError(400,'Elegí un año entre 2020 y 2100.');
  const command=req.method==='GET'?null:req.method==='POST'?await bodyJSON(req,2500000):null;
  if(command?.allowStockShortfall!==undefined&&typeof command.allowStockShortfall!=='boolean')throw new HttpError(400,'La opción de stock de esta venta es inválida.');
  if(!['GET','POST'].includes(req.method))throw new HttpError(405,'Método no permitido.');
  const suppliedOperation=command?.operationId;
  if(suppliedOperation!==undefined&&(typeof suppliedOperation!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(suppliedOperation)))throw new HttpError(400,'Identificador de operación inválido.');
  const op=suppliedOperation??(command?randomUUID():undefined);
  const digest=op?createHash('sha256').update(stableJSON({...command,version:undefined,operationId:undefined,baseEntry:undefined,resetMarker:undefined})).digest('hex'):null;
  for(let attempt=0;attempt<8;attempt++){
  await recoverStock(catalogStore,store);const baseCatalog=await catalogStore.getWithMetadata('catalog',{type:'json'});
  const meta=await store.getWithMetadata(ACTIVE_KEY,{type:'json'}),generation=generationOf(meta),key=keyFor(year,generation);
  const previous=await store.getWithMetadata(key,{type:'json'}),current=upgraded(previous?.data||blank(year,meta));
  if(req.method==='GET')return json(withGeneration(current,generation));
  if((command.generation!==undefined&&command.generation!==generation)||(command.generation===undefined&&generation!=='legacy'))throw new HttpError(409,'La gestión se vació desde otro dispositivo. Actualizá la página antes de guardar.');
  if(command.resetMarker!==undefined&&command.resetMarker!==(current.resetMarker||'legacy'))throw new HttpError(409,'Este año se vació o restauró desde que abriste la venta. El borrador se conserva; revisá la gestión antes de registrarlo.','FINANCE_RESET');
  const applied=op&&current.appliedOperations?.find(row=>row.id===op);
  if(applied){if(applied.digest!==digest)throw new HttpError(409,'La operación ya se utilizó con otros datos.','OPERATION_MISMATCH');return json(withGeneration(current,generation));}
  const targeted=['saveEntry','voidEntry','restoreEntry'].includes(command.action),hasBase=Object.hasOwn(command,'baseEntry');
  const existing=current.entries.find(row=>row.id===(command.entry?.id||command.id))||null;
  if(targeted&&hasBase&&!sameValue(existing,command.baseEntry))throw new HttpError(409,'Este movimiento fue modificado en otro dispositivo. Tu formulario se conserva; revisá esa venta antes de reemplazarla.','ENTRY_CONFLICT',{currentEntry:existing});
  if(command.action==='saveEntry'&&command.entry?.credit===true)throw new HttpError(400,'Los fiados se registran desde su sección, no desde una venta.');
  const requestedDiscount=command.entry?.discount;
  const priorCoupon=existing?.discount?.id&&existing.discount.source!=='manual'?existing.discount:null;
  if(command.action==='saveEntry'&&requestedDiscount&&requestedDiscount.source!=='manual'&&!trustedDiscount&&!['id','code','type','value'].every(key=>priorCoupon&&priorCoupon[key]===requestedDiscount[key]))throw new HttpError(400,'Los códigos se aplican desde un pedido de la tienda.');
  if(trustedDiscount&&!sameValue(command.entry?.discount,trustedDiscount))throw new HttpError(400,'El descuento no coincide con el pedido guardado.');
  const targetValue=financeTarget(current,command),scoped=Object.hasOwn(command,'baseValue')&&targetValue!==undefined&&sameValue(targetValue,command.baseValue);
  const managed=managementActions.includes(command.action),independentEntry=targeted&&(hasBase||command.action==='saveEntry'&&!existing);
  if(current.version!==command.version&&!((independentEntry||scoped||managed&&suppliedOperation)&&(command.resetMarker||'legacy')===(current.resetMarker||'legacy')))throw new HttpError(409,'Cambió el mismo registro o configuración que estás guardando. Tu formulario se conserva; revisá ese dato antes de volver a guardar.');
  const fiscalPending=baseCatalog?.data.fiscalPending;
  if(fiscalPending&&((command.entry?.id||command.id)===fiscalPending.saleId||['resetAll','resetYear','restore'].includes(command.action)))throw new HttpError(409,'Esta venta tiene una emisión fiscal pendiente. Resolvé su facturación antes de editarla, anularla o vaciar la gestión.');
  try{guardManagementMutation(current,command);}catch(e){throw new HttpError(400,e.message);}
  await guardFiscalMutation(fiscalStore,command.action==='voidAccount'?{action:'voidEntry',id:current.accounts?.find(a=>a.id===command.id)?.saleId}:command,generation,year);
  if(command.action==='resetAll'){
    if(command.confirmation!=='BORRAR TODA LA GESTION')throw new HttpError(400,'Escribí BORRAR TODA LA GESTION para confirmar.');
    for(let sourceYear=2020;sourceYear<=2100;sourceYear++){if(sourceYear===year)continue;const source=await store.get(keyFor(sourceYear,generation),{type:'json'});if(source){try{guardManagementMutation(source,command);}catch(e){throw new HttpError(400,e.message);}}}
    // Un cambio atómico de generación vacía todos los años sin un borrado parcial.
    // Las generaciones anteriores quedan como recuperación interna, fuera de la gestión activa.
    const nextGeneration=randomUUID(),nextMeta={generation:nextGeneration,previousGeneration:generation,resetAt:new Date().toISOString(),settingsTemplate:{...current.settings,openingCents:0}};
    await commitStock({catalogStore,financeStore:store,base:baseCatalog,key:ACTIVE_KEY,previous:meta,next:nextMeta});
    const next=emptyFinance(year);next.settings={...current.settings,openingCents:0};return json(withGeneration(next,nextGeneration));
  }
  let next,stockPlan,extraTargets;try{
   const catalog={...catalogView(baseCatalog?.data||emptyCatalog()),stockPools:baseCatalog?.data.stockPools||{},purchaseCosts:baseCatalog?.data.purchaseCosts||{}};
   if(command.action==='saveEntry'&&!existing&&command.entry?.kind==='sale'&&!trustedItems&&!trustedDiscount&&Array.isArray(command.entry.items)&&command.entry.items.length)checkCurrentSalePrices(command.entry,catalog.products);
   if(managed){
    if(command.action==='createAccount'){if(!Array.isArray(command.entry?.items)||!command.entry.items.length)throw Error('Agregá los productos que quedan fiados.');checkCurrentSalePrices({...command.entry,credit:true},catalog.products);}
    const directory=['purchase','createAccount'].includes(command.action)?await readDirectory(store):null;
    let contact=command.action==='purchase'?directory?.suppliers.find(c=>c.id===command.purchase?.supplierId):directory?.customers.find(c=>c.id===command.entry?.customerId);
    if(command.action==='createAccount'&&!contact){
     if(command.entry.customerId)throw Error('El cliente seleccionado ya no está disponible.');
     const fields={name:command.entry.customer,phone:command.entry.customerPhone,address:command.entry.customerAddress},phone=contactPhone(fields.phone);
     const existing=directory.customers.find(c=>phone?contactPhone(c.phone)===phone:c.name.toLocaleLowerCase('es')===String(fields.name||'').trim().toLocaleLowerCase('es'));
     contact=await saveContact(store,'customers',{...fields,...(existing?{id:existing.id}:{})},{automatic:true});
    }
    let managementState=current,sourceRecord,sourceKey;
    if(['collectAccount','migrateAccount'].includes(command.action)&&command.sourceYear!==undefined&&Number(command.sourceYear)!==year){
     const sourceYear=Number(command.sourceYear);if(!Number.isInteger(sourceYear)||sourceYear<2020||sourceYear>year)throw Error('Año de origen del fiado inválido.');
     sourceKey=keyFor(sourceYear,generation);sourceRecord=await store.getWithMetadata(sourceKey,{type:'json'});if(!sourceRecord)throw Error('No se encuentra el año del fiado.');managementState={...current,accounts:withAccountDetails(sourceRecord.data).accounts};
    }
    const context={};
    if(['collectAccount','migrateAccount'].includes(command.action)){
     managementState=structuredClone(managementState);const account=managementState.accounts?.find(a=>a.id===command.id);
     if(!account)throw Error('No se encuentra el fiado.');
     if(command.date<account.date)throw Error('La fecha del cobro no puede ser anterior al fiado.');
     const years=new Map([[year,current]]);if(sourceRecord)years.set(Number(command.sourceYear),sourceRecord.data);
     for(const receipt of command.action==='migrateAccount'&&(account.flow==='deferred'||account.legacyBilled)?[]:account.receipts){
      const receiptYear=receipt.year||Number(receipt.date.slice(0,4));let source=years.get(receiptYear);
      if(!source){source=await store.get(keyFor(receiptYear,generation),{type:'json'});years.set(receiptYear,source);}
      const entry=source?.entries.find(e=>e.id===receipt.entryId&&!e.voided&&e.sourceType==='account'&&e.linkId===account.id);
      if(!entry||entry.amountCents!==receipt.amountCents)throw Error('Falta un abono del historial. Restaurá sus movimientos antes de completar el cobro.');
      receipt.payments=structuredClone(entry.payments);receipt.year=receiptYear;
     }
     const prior=account.receipts.reduce((n,r)=>n+r.amountCents,0);
     if(prior+command.amountCents===account.totalCents&&account.receipts.some(r=>r.date>command.date))throw Error('El cierre del fiado no puede ser anterior al último abono.');
     if(account.originSaleId){for(const environment of ['production','homologation']){
      const invoice=await fiscalStore?.get(fiscalSaleKey(environment,generation,Number(command.sourceYear||year),account.originSaleId),{type:'json'});
      if(invoice?.status==='pending')throw new HttpError(409,'El fiado tiene una factura anterior pendiente. Resolvela antes de continuar su cobro.');
      if(environment==='production'&&invoice?.status==='authorized')context.legacyBilled=true;
     }}
    }
    const result=applyManagement(managementState,command,catalog,new Date().toISOString(),contact,context);next=result.next;stockPlan=result;
    if(sourceRecord){extraTargets=[{key:sourceKey,previous:sourceRecord,next:{...sourceRecord.data,accounts:next.accounts,updatedAt:next.updatedAt,version:randomUUID()}}];next.accounts=current.accounts||[];}

    if(command.action==='createAccount'||command.action==='voidAccount')stockPlan={...result,...applyAccountStock({...catalog,stockReservations:baseCatalog?.data.stockReservations||{}},current,next,command)};
   }else{
    next=applyFinanceCommand(current,command,new Date().toISOString(),catalog.products,trustedItems);
    const reservations={...baseCatalog?.data.stockReservations};
    if(reservationId){if(!reservations[reservationId])throw Error('No se encuentra la reserva de este pedido. Revisá su historial antes de registrar la venta.');if(command.action!=='saveEntry'||command.entry?.id!=='web-'+reservationId)throw Error('Confirmación de reserva inválida.');delete reservations[reservationId];}
    stockPlan=applySaleStock({...catalog,stockReservations:reservations},current,next,command,{allowShortfall:command.allowStockShortfall===true&&!reservationId&&!trustedItems&&!trustedDiscount});stockPlan.reservations=reservations;
    if(command.action==='saveEntry')attachDrawer(next,current,command.entry.id);
   }
  }catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,e.message,/stock insuficiente|no hay suficiente stock de lotes/i.test(e.message)?'INSUFFICIENT_STOCK':undefined);}
  // Volver a comprobar el registro activo antes y después de escribir protege las pestañas antiguas.
  if(generationOf(await store.getWithMetadata(ACTIVE_KEY,{type:'json'}))!==generation)throw new HttpError(409,'Se vació la gestión mientras editabas. Actualizá los datos.');
  if(['resetYear','restore'].includes(command.action)){next.resetMarker=randomUUID();next.appliedOperations=[];}
  if(op)next.appliedOperations=[...(next.appliedOperations||[]).slice(-999),{id:op,digest}];
  try{await commitStock({catalogStore,financeStore:store,base:baseCatalog,key,previous,next,pools:stockPlan.pools,changed:stockPlan.changed,reservations:stockPlan.reservations,catalogPatch:stockPlan.catalogPatch,extraTargets});}
  catch(error){if(error.code==='STOCK_BUSY'&&attempt<7)continue;throw error;}
  if(generationOf(await store.getWithMetadata(ACTIVE_KEY,{type:'json'}))!==generation)throw new HttpError(409,'Se vació la gestión mientras guardabas. El cambio no quedó en el registro activo; actualizá y repetí la carga.');
  return json(withGeneration(await store.get(key,{type:'json'})||next,generation));
  }
  throw new HttpError(409,'Hay varias operaciones en curso. Volvé a guardar; tu venta se conserva.','FINANCE_BUSY');
}
