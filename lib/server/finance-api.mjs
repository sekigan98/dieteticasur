import {guardFiscalMutation} from './fiscal-api.mjs';
import {recoverStock,commitStock} from './stock-transaction.mjs';
import {applySaleStock} from '../stock.mjs';
import {upgradePaymentSettings} from '../payments.mjs';
import { catalogView,emptyCatalog } from './store.mjs';
import { randomUUID,createHash } from 'node:crypto';
import {sameValue,stableJSON,financeTarget} from '../concurrent-edits.mjs';
import {normalizeSaleItems,saleItemsTotal} from '../sales.mjs';
import { emptyFinance,applyFinanceCommand } from '../finance.mjs';
import { requireAdmin,bodyJSON,HttpError,json } from './security.mjs';
const ACTIVE_KEY='finance-active-generation';
const generationOf=meta=>meta?.data?.generation||'legacy';
const keyFor=(year,generation)=>generation==='legacy'?`year-${year}`:`generation-${generation}/year-${year}`;
function blank(year,meta){const state=emptyFinance(year);if(meta?.data?.settingsTemplate)state.settings={...meta.data.settingsTemplate,openingCents:0};return state;}
function upgraded(state){return {...state,settings:upgradePaymentSettings(state.settings)};}
function withGeneration(state,generation){return {...upgraded(state),generation};}
export async function financeApi(req,store,catalogStore,fiscalStore,reservationId,trustedDiscount){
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
  if(command.action==='saveEntry'&&!existing&&command.entry?.discount&&!trustedDiscount)throw new HttpError(400,'Los códigos se aplican desde un pedido de la tienda.');
  if(trustedDiscount&&!sameValue(command.entry?.discount,trustedDiscount))throw new HttpError(400,'El descuento no coincide con el pedido guardado.');
  const targetValue=financeTarget(current,command),scoped=Object.hasOwn(command,'baseValue')&&targetValue!==undefined&&sameValue(targetValue,command.baseValue);
  const independentEntry=targeted&&(hasBase||command.action==='saveEntry'&&!existing);
  if(current.version!==command.version&&!((independentEntry||scoped)&&(command.resetMarker||'legacy')===(current.resetMarker||'legacy')))throw new HttpError(409,'Cambió el mismo registro o configuración que estás guardando. Tu formulario se conserva; revisá ese dato antes de volver a guardar.');
  const fiscalPending=baseCatalog?.data.fiscalPending;
  if(fiscalPending&&((command.entry?.id||command.id)===fiscalPending.saleId||['resetAll','resetYear','restore'].includes(command.action)))throw new HttpError(409,'Esta venta tiene una emisión fiscal pendiente. Resolvé su facturación antes de editarla, anularla o vaciar la gestión.');
  await guardFiscalMutation(fiscalStore,command,generation,year);
  if(command.action==='resetAll'){
    if(command.confirmation!=='BORRAR TODA LA GESTION')throw new HttpError(400,'Escribí BORRAR TODA LA GESTION para confirmar.');
    // Un cambio atómico de generación vacía todos los años sin un borrado parcial.
    // Las generaciones anteriores quedan como recuperación interna, fuera de la gestión activa.
    const nextGeneration=randomUUID(),nextMeta={generation:nextGeneration,previousGeneration:generation,resetAt:new Date().toISOString(),settingsTemplate:{...current.settings,openingCents:0}};
    await commitStock({catalogStore,financeStore:store,base:baseCatalog,key:ACTIVE_KEY,previous:meta,next:nextMeta});
    const next=emptyFinance(year);next.settings={...current.settings,openingCents:0};return json(withGeneration(next,nextGeneration));
  }
  let next,stockPlan;try{const catalog=catalogView(baseCatalog?.data||emptyCatalog());if(command.action==='saveEntry'&&!existing&&command.entry?.kind==='sale'&&!trustedDiscount&&command.entry.items?.length){const items=normalizeSaleItems(command.entry.items,catalog.products),total=saleItemsTotal(items),quoted=command.entry.items.reduce((sum,row)=>sum+row.totalCents,0),paid=(command.entry.payments||[]).reduce((sum,row)=>sum+row.grossCents,0);if(total!==paid&&quoted===paid)throw new HttpError(409,'Cambió el precio de un producto mientras preparabas la venta. Revisá el total actualizado antes de confirmar.','SALE_PRICE_CHANGED',{items,totalCents:total});}next=applyFinanceCommand(current,command,new Date().toISOString(),catalog.products);const reservations={...baseCatalog?.data.stockReservations};if(reservationId){if(!reservations[reservationId])throw Error('No se encuentra la reserva de este pedido. Revisá su historial antes de registrar la venta.');if(command.action!=='saveEntry'||command.entry?.id!=='web-'+reservationId)throw Error('Confirmación de reserva inválida.');delete reservations[reservationId];}stockPlan=applySaleStock({...catalog,stockPools:baseCatalog?.data.stockPools||{},stockReservations:reservations},current,next,command);stockPlan.reservations=reservations;}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,e.message);}
  // Volver a comprobar el registro activo antes y después de escribir protege las pestañas antiguas.
  if(generationOf(await store.getWithMetadata(ACTIVE_KEY,{type:'json'}))!==generation)throw new HttpError(409,'Se vació la gestión mientras editabas. Actualizá los datos.');
  if(['resetYear','restore'].includes(command.action)){next.resetMarker=randomUUID();next.appliedOperations=[];}
  if(op)next.appliedOperations=[...(next.appliedOperations||[]).slice(-999),{id:op,digest}];
  try{await commitStock({catalogStore,financeStore:store,base:baseCatalog,key,previous,next,pools:stockPlan.pools,changed:stockPlan.changed,reservations:stockPlan.reservations});}
  catch(error){if(error.code==='STOCK_BUSY'&&attempt<7)continue;throw error;}
  if(generationOf(await store.getWithMetadata(ACTIVE_KEY,{type:'json'}))!==generation)throw new HttpError(409,'Se vació la gestión mientras guardabas. El cambio no quedó en el registro activo; actualizá y repetí la carga.');
  return json(withGeneration(await store.get(key,{type:'json'})||next,generation));
  }
  throw new HttpError(409,'Hay varias operaciones en curso. Volvé a guardar; tu venta se conserva.','FINANCE_BUSY');
}
