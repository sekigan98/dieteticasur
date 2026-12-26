import {applyManagement,managementActions,guardManagementMutation,attachDrawer} from '../management.mjs';
import {readDirectory} from './directory.mjs';
import {guardFiscalMutation} from './fiscal-api.mjs';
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
function upgraded(state){return {...state,settings:upgradePaymentSettings(state.settings)};}
function withGeneration(state,generation){return {...upgraded(state),generation};}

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
    if(command.action==='createAccount')checkCurrentSalePrices({...command.entry,credit:true},catalog.products);
    const directory=['purchase','createAccount'].includes(command.action)?await readDirectory(store):null;
    const contact=command.action==='purchase'?directory?.suppliers.find(c=>c.id===command.purchase?.supplierId):directory?.customers.find(c=>c.id===command.entry?.customerId);
    let managementState=current,sourceRecord,sourceKey;
    if(command.action==='collectAccount'&&command.sourceYear!==undefined&&Number(command.sourceYear)!==year){
     const sourceYear=Number(command.sourceYear);if(!Number.isInteger(sourceYear)||sourceYear<2020||sourceYear>year)throw Error('Año de origen del fiado inválido.');
     sourceKey=keyFor(sourceYear,generation);sourceRecord=await store.getWithMetadata(sourceKey,{type:'json'});if(!sourceRecord)throw Error('No se encuentra el año del fiado.');managementState={...current,accounts:sourceRecord.data.accounts||[]};
    }
    const result=applyManagement(managementState,command,catalog,new Date().toISOString(),contact);next=result.next;stockPlan=result;
    if(sourceRecord){extraTargets=[{key:sourceKey,previous:sourceRecord,next:{...sourceRecord.data,accounts:next.accounts,updatedAt:next.updatedAt,version:randomUUID()}}];next.accounts=current.accounts||[];}

    if(command.action==='createAccount'||command.action==='voidAccount'){
     const stockCommand=command.action==='createAccount'?{action:'saveEntry',entry:command.entry}:{action:'voidEntry',id:current.accounts.find(a=>a.id===command.id).saleId};
     stockPlan={...result,...applySaleStock({...catalog,stockReservations:baseCatalog?.data.stockReservations||{}},current,next,stockCommand)};
    }
   }else{
    next=applyFinanceCommand(current,command,new Date().toISOString(),catalog.products,trustedItems);
    const reservations={...baseCatalog?.data.stockReservations};
    if(reservationId){if(!reservations[reservationId])throw Error('No se encuentra la reserva de este pedido. Revisá su historial antes de registrar la venta.');if(command.action!=='saveEntry'||command.entry?.id!=='web-'+reservationId)throw Error('Confirmación de reserva inválida.');delete reservations[reservationId];}
    stockPlan=applySaleStock({...catalog,stockReservations:reservations},current,next,command);stockPlan.reservations=reservations;
    if(command.action==='saveEntry')attachDrawer(next,current,command.entry.id);
   }
  }catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,e.message);}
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
