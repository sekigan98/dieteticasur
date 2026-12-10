import {guardFiscalMutation} from './fiscal-api.mjs';
import {recoverStock,commitStock} from './stock-transaction.mjs';
import {applySaleStock} from '../stock.mjs';
import {upgradePaymentSettings} from '../payments.mjs';
import { catalogView,emptyCatalog } from './store.mjs';
import { randomUUID } from 'node:crypto';
import { emptyFinance,applyFinanceCommand } from '../finance.mjs';
import { requireAdmin,bodyJSON,HttpError,json } from './security.mjs';
const ACTIVE_KEY='finance-active-generation';
const generationOf=meta=>meta?.data?.generation||'legacy';
const keyFor=(year,generation)=>generation==='legacy'?`year-${year}`:`generation-${generation}/year-${year}`;
function blank(year,meta){const state=emptyFinance(year);if(meta?.data?.settingsTemplate)state.settings={...meta.data.settingsTemplate,openingCents:0};return state;}
function upgraded(state){return {...state,settings:upgradePaymentSettings(state.settings)};}
function withGeneration(state,generation){return {...upgraded(state),generation};}
export async function financeApi(req,store,catalogStore,fiscalStore,reservationId){
  requireAdmin(req);const year=Number(new URL(req.url).searchParams.get('year'));
  if(!Number.isInteger(year)||year<2020||year>2100)throw new HttpError(400,'Elegí un año entre 2020 y 2100.');
  await recoverStock(catalogStore,store);const baseCatalog=await catalogStore.getWithMetadata('catalog',{type:'json'});
  const meta=await store.getWithMetadata(ACTIVE_KEY,{type:'json'}),generation=generationOf(meta),key=keyFor(year,generation);
  if(req.method==='GET')return json(withGeneration(await store.get(key,{type:'json'})||blank(year,meta),generation));
  if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');
  const command=await bodyJSON(req,2500000);
  const fiscalPending=baseCatalog?.data.fiscalPending;
  if(fiscalPending&&((command.entry?.id||command.id)===fiscalPending.saleId||['resetAll','resetYear','restore'].includes(command.action)))throw new HttpError(409,'Esta venta tiene una emisión fiscal pendiente. Resolvé su facturación antes de editarla, anularla o vaciar la gestión.');
  await guardFiscalMutation(fiscalStore,command,generation,year);
  if((command.generation!==undefined&&command.generation!==generation)||(command.generation===undefined&&generation!=='legacy'))throw new HttpError(409,'La gestión se vació desde otro dispositivo. Actualizá la página antes de guardar.');
  const previous=await store.getWithMetadata(key,{type:'json'}),current=upgraded(previous?.data||blank(year,meta));
  if(current.version!==command.version)throw new HttpError(409,'Otra persona guardó movimientos. Actualizá los datos antes de continuar; tu formulario sigue abierto.');
  if(command.action==='resetAll'){
    if(command.confirmation!=='BORRAR TODA LA GESTION')throw new HttpError(400,'Escribí BORRAR TODA LA GESTION para confirmar.');
    // Un cambio atómico de generación vacía todos los años sin un borrado parcial.
    // Las generaciones anteriores quedan como recuperación interna, fuera de la gestión activa.
    const nextGeneration=randomUUID(),nextMeta={generation:nextGeneration,previousGeneration:generation,resetAt:new Date().toISOString(),settingsTemplate:{...current.settings,openingCents:0}};
    await commitStock({catalogStore,financeStore:store,base:baseCatalog,key:ACTIVE_KEY,previous:meta,next:nextMeta});
    const next=emptyFinance(year);next.settings={...current.settings,openingCents:0};return json(withGeneration(next,nextGeneration));
  }
  let next,stockPlan;try{const catalog=catalogView(baseCatalog?.data||emptyCatalog());next=applyFinanceCommand(current,command,new Date().toISOString(),catalog.products);const reservations={...baseCatalog?.data.stockReservations};if(reservationId){if(!reservations[reservationId])throw Error('No se encuentra la reserva de este pedido. Revisá su historial antes de registrar la venta.');if(command.action!=='saveEntry'||command.entry?.id!=='web-'+reservationId)throw Error('Confirmación de reserva inválida.');delete reservations[reservationId];}stockPlan=applySaleStock({...catalog,stockPools:baseCatalog?.data.stockPools||{},stockReservations:reservations},current,next,command);stockPlan.reservations=reservations;}catch(e){throw new HttpError(400,e.message);}
  // Volver a comprobar el registro activo antes y después de escribir protege las pestañas antiguas.
  if(generationOf(await store.getWithMetadata(ACTIVE_KEY,{type:'json'}))!==generation)throw new HttpError(409,'Se vació la gestión mientras editabas. Actualizá los datos.');
  await commitStock({catalogStore,financeStore:store,base:baseCatalog,key,previous,next,pools:stockPlan.pools,changed:stockPlan.changed,reservations:stockPlan.reservations});
  if(generationOf(await store.getWithMetadata(ACTIVE_KEY,{type:'json'}))!==generation)throw new HttpError(409,'Se vació la gestión mientras guardabas. El cambio no quedó en el registro activo; actualizá y repetí la carga.');
  return json(withGeneration(next,generation));
}
