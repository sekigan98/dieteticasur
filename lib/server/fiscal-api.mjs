import {loadRuntimeArcaConfig} from './fiscal-config.mjs';
import {dateRange,rangeYears} from '../date-period.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {buildFiscalDraft,anonymousConsumerFinal,invoiceLabel} from '../fiscal.mjs';
import {inventoryToday} from '../inventory.mjs';
import {fiscalBillingSummary} from '../fiscal-summary.mjs';
import {publicArcaConfig,createArcaClient} from './arca.mjs';
import {recoverStock} from './stock-transaction.mjs';
import {bodyJSON,requireAdmin,json,HttpError} from './security.mjs';
export const fiscalSaleKey=(environment,generation,year,id)=>'invoice/'+createHash('sha256').update([environment,generation,year,id].join('|')).digest('hex');
const ledgerKey=(environment,year)=>`ledger/${environment}/${year}`;
const fiscalEnvironments=['production','homologation'];
const validReference=value=>/^[a-zA-Z0-9_-]{1,80}$/.test(value);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function movementInvoices(services,config,params,year,generation) {
  const through=Number(params.get('through')||year);
  if(!Number.isInteger(through)||through<year||through>2100)throw new HttpError(400,'Elegí un período válido.');
  // El año de emisión puede ser posterior al de la venta.
  const lastIssueYear=Math.max(through,Number(inventoryToday().slice(0,4)));
  const years=rangeYears({from:`${year}-01-01`,to:`${lastIssueYear}-12-31`});
  const {fiscal:store,catalog}=services;
  const [ledgers,savedCatalog]=await Promise.all([
    Promise.all(years.flatMap(value=>fiscalEnvironments.map(env=>store.get(ledgerKey(env,value),{type:'json'})))),
    catalog.get('catalog',{type:'json'}),
  ]);
  const records=new Map();
  const inScope=invoice=>invoice.generation===generation&&invoice.year>=year&&invoice.year<=through;
  const add=(invoice,needsRecovery=false)=>records.set(invoice.key,{
    saleId:invoice.saleId,year:invoice.year,environment:invoice.environment,
    status:invoice.status,label:invoice.status==='authorized'?invoiceLabel(invoice):null,needsRecovery,...(invoice.message?{message:invoice.message}:{}),
  });
  for(const ledger of ledgers)for(const invoice of ledger?.records||[]){
    if(['authorized','pending','rejected'].includes(invoice.status)&&inScope(invoice))add(invoice);
  }
  const pending=savedCatalog?.fiscalPending;
  if(pending&&inScope(pending)){
    const invoice=await store.get(pending.key,{type:'json'});
    if(invoice&&['authorized','pending','rejected'].includes(invoice.status))add({...invoice,generation:invoice.generation||pending.generation,year:invoice.year||pending.year},true);
    else add({...pending,status:'pending'},true);
  }
  return json({environment:config.environment,records:[...records.values()]});
}
async function updateLedger(store,invoice) {
  const canonical=await store.get(invoice.key,{type:'json'});
  if(canonical)invoice={...invoice,...canonical,generation:canonical.generation||invoice.generation,year:canonical.year||invoice.year};
  const key=ledgerKey(invoice.environment,Number(invoice.date.slice(0,4)));
  for(let attempt=0;attempt<8;attempt++){
    const old=await store.getWithMetadata(key,{type:'json'}),records=old?.data?.records||[];
    const approved=records.find(record=>record.key===invoice.key&&record.status==='authorized');
    const indexed=approved&&invoice.status!=='authorized'?approved:invoice;
    const next={records:[...records.filter(r=>r.key!==invoice.key),indexed]};
    if(next.records.length>10000)throw new HttpError(409,'El registro fiscal anual alcanzó el límite.');
    const result=await store.setJSON(key,next,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});if(result.modified){if(indexed.status==='authorized'){await store.setJSON('has-invoices',{value:true});await store.setJSON(`protected/${indexed.generation}/${indexed.year}`,{value:true});}return;}
  }
  throw new HttpError(409,invoice.status==='authorized'?'La factura está autorizada; falta actualizar su listado. Reintentá la misma operación para recuperarla.':'El intento fiscal se guardó; falta actualizar su listado. Consultá la misma venta para recuperar su estado.');
}
async function releaseCatalog(catalogStore,key) {
  for(let attempt=0;attempt<8;attempt++){
    const old=await catalogStore.getWithMetadata('catalog',{type:'json'});if(old?.data.fiscalPending?.key!==key)return;
    const next={...old.data};delete next.fiscalPending;
    if((await catalogStore.setJSON('catalog',next,{onlyIfMatch:old.etag})).modified)return;
  }
  throw new HttpError(409,'La factura se guardó. Reintentá consultar la misma venta para liberar la operación pendiente.');
}
export function matchConsulted(draft,number,response) {
  if(!response||Number(response.CbteDesde)!==number||Number(response.CbteHasta)!==number||Math.round(Number(response.ImpTotal)*100)!==draft.totalCents||Number(response.DocTipo)!==draft.buyer.documentType||String(response.DocNro)!==String(Number(draft.buyer.document))||String(response.CbteFch)!==draft.date.replaceAll('-','')||!/^\d{14}$/.test(String(response.CodAutorizacion||'')))throw new HttpError(409,'El número reservado tiene datos diferentes en ARCA. La reserva se conserva para revisión; no se emitió otro número.');
  return {cae:String(response.CodAutorizacion),caeExpiresOn:String(response.FchVto),observations:[]};
}
/** Impide que una factura aprobada o en curso quede vinculada a una venta modificada. */
export async function guardFiscalMutation(store,command,generation,year) {
  if(!store)return;
  const id=command.entry?.id||command.id;
  if(id&&['saveEntry','voidEntry','restoreEntry'].includes(command.action))for(const environment of ['production','homologation']){
    const invoice=await store.get(fiscalSaleKey(environment,generation,year,id),{type:'json'});
    if(invoice&&['authorized','pending'].includes(invoice.status))throw new HttpError(409,'Esta venta tiene una factura autorizada o pendiente. Resolvé la emisión antes de modificarla; una factura autorizada requiere nota de crédito para su corrección.');
  }
  if(['resetAll','resetYear','restore'].includes(command.action)){
    if((await store.get(`protected/${generation}/${year}`,{type:'json'}))?.value)throw new HttpError(409,'Este año tiene ventas facturadas. El vaciado y reemplazo están bloqueados para conservar sus comprobantes.');
    // Resetear la gestión no debe borrar la relación entre ventas y comprobantes.
    for(const environment of ['production','homologation']){
      const ledger=await store.get(ledgerKey(environment,year),{type:'json'});
      if(ledger?.records?.some(i=>i.generation===generation&&i.status==='authorized'))throw new HttpError(409,'Este año tiene comprobantes fiscales. Conservá su gestión y exportá el respaldo; el vaciado o reemplazo no está habilitado para registros facturados.');
    }
    if(command.action==='resetAll'&&(await store.get('has-invoices',{type:'json'}))?.value)throw new HttpError(409,'Con la facturación habilitada, usá el vaciado por año para conservar y verificar cada registro fiscal.');
  }
}
export async function fiscalApi(req,services,options={}) {
  requireAdmin(req);const store=services.fiscal;if(!store)throw new HttpError(503,'El registro fiscal no está disponible.');
  const config=options.config||await loadRuntimeArcaConfig(store),client=options.client;
  const url=new URL(req.url),year=Number(url.searchParams.get('year'));
  if(!Number.isInteger(year)||year<2020||year>2100)throw new HttpError(400,'Elegí un año válido.');
  const publicConfig=publicArcaConfig(config);
  if(req.method==='GET') {
    const id=url.searchParams.get('saleId'),generation=url.searchParams.get('generation')||'legacy';
    if(id||url.searchParams.get('scope')==='movements'){
      if(!validReference(generation)||id&&!validReference(id))throw new HttpError(400,'Referencia de venta inválida.');
      if(!id)return movementInvoices(services,config,url.searchParams,year,generation);
      const requested=url.searchParams.get('environment');
      if(requested&&!fiscalEnvironments.includes(requested))throw new HttpError(400,'Elegí un ambiente válido para consultar la factura.');
      const environment=requested||config.environment;
      const key=fiscalSaleKey(environment,generation,year,id);
      const [catalog,active,production]=await Promise.all([
        services.catalog.get('catalog',{type:'json'}),
        store.get(key,{type:'json'}),
        !requested&&environment==='homologation'?store.get(fiscalSaleKey('production',generation,year,id),{type:'json'}):null,
      ]);
      const recoveringActive=catalog?.fiscalPending?.key===key;
      let invoice=!recoveringActive&&production?.status==='authorized'?production:active;
      if(invoice?.status==='rejected'){
        invoice={...invoice,generation:invoice.generation||generation,year:invoice.year||year};
        await updateLedger(store,invoice);
      }
      return json({config:publicConfig,invoice,needsRecovery:catalog?.fiscalPending?.key===(invoice?.key||key)});
    }
    if(url.searchParams.get('scope')==='summary'){
      let range;try{range=dateRange(url.searchParams.get('from')||`${year}-01-01`,url.searchParams.get('to')||`${year}-12-31`);}catch(error){throw new HttpError(400,error.message);}
      const [ledgers,catalog]=await Promise.all([
        Promise.all(rangeYears(range).map(value=>store.get(ledgerKey('production',value),{type:'json'}))),
        services.catalog.get('catalog',{type:'json'}),
      ]);
      const records=ledgers.flatMap(ledger=>ledger?.records||[]);
      if(catalog?.fiscalPending?.environment==='production'){
        const saved=await store.get(catalog.fiscalPending.key,{type:'json'});if(saved)records.push(saved);
      }
      try{return json({summary:fiscalBillingSummary(records,range)});}catch(error){throw new HttpError(409,error.message);}
    }
    const environment=url.searchParams.get('environment')||config.environment;
    if(!['production','homologation','all'].includes(environment))throw new HttpError(400,'Elegí un ambiente válido para consultar las facturas.');
    const status=url.searchParams.get('status')||'authorized';
    if(!['authorized','pending','rejected','all'].includes(status))throw new HttpError(400,'Elegí un estado fiscal válido.');
    let range;try{range=dateRange(url.searchParams.get('from')||`${year}-01-01`,url.searchParams.get('to')||`${year}-12-31`);}catch(error){throw new HttpError(400,error.message);}
    const environments=environment==='all'?['production','homologation']:[environment];
    const [ledgers,catalog]=await Promise.all([Promise.all(rangeYears(range).flatMap(y=>environments.map(env=>store.get(ledgerKey(env,y),{type:'json'})))),services.catalog.get('catalog',{type:'json'})]);
    const indexed=new Map(ledgers.flatMap(ledger=>ledger?.records||[]).map(invoice=>[invoice.key,invoice]));
    if(catalog?.fiscalPending&&environments.includes(catalog.fiscalPending.environment)){
      const active=await store.get(catalog.fiscalPending.key,{type:'json'});
      if(active)indexed.set(active.key,{...active,generation:active.generation||catalog.fiscalPending.generation,year:active.year||catalog.fiscalPending.year});
    }
    const invoices=[...indexed.values()].filter(invoice=>(status==='all'||invoice.status===status)&&invoice.date>=range.from&&invoice.date<=range.to).sort((a,b)=>b.date.localeCompare(a.date)||(b.authorizedAt||b.rejectedAt||b.attemptedAt||'').localeCompare(a.authorizedAt||a.rejectedAt||a.attemptedAt||'')||b.number-a.number);
    return json({config:publicConfig,invoices,pending:catalog?.fiscalPending?{saleId:catalog.fiscalPending.saleId,year:catalog.fiscalPending.year,environment:catalog.fiscalPending.environment}:null});
  }
  if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');
  const body=await bodyJSON(req,12000);const arca=client||createArcaClient({config,store});
  if(body.action==='checkConnection')return json(await arca.checkConnection());
  if(!['issue','consult'].includes(body.action))throw new HttpError(400,'Operación fiscal inválida.');
  const id=String(body.saleId||''),generation=String(body.generation||'legacy');
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||!/^[a-zA-Z0-9_-]{1,80}$/.test(generation))throw new HttpError(400,'Referencia de venta inválida.');
  const key=fiscalSaleKey(config.environment,generation,year,id);let serialKey=`serial/${config.environment}/${config.cuit}/${config.pointOfSale}/11`;const requestId=randomUUID();
  await recoverStock(services.catalog,services.finance);
  const catalog=await services.catalog.getWithMetadata('catalog',{type:'json'});
  if(!catalog)throw new HttpError(409,'Guardá primero el catálogo.');
  if(catalog.data.inventoryPending)throw new HttpError(409,'Hay una venta guardándose. Actualizá y volvé a facturar.');
  if(catalog.data.fiscalSettingsLock?.until>Date.now())throw new HttpError(409,'La configuración fiscal se está actualizando. Reintentá al terminar.');
  const locked=catalog.data.fiscalPending;
  if(locked&&locked.key!==key)throw new HttpError(409,'Hay otra factura pendiente. Volvé a esa venta y resolvé su emisión antes de continuar.');
  if(locked&&locked.busyUntil>Date.now())throw new HttpError(409,'La factura se está procesando. Esperá unos segundos y consultá la misma venta.');
  const nextCatalog={...catalog.data,fiscalPending:{key,saleId:id,year,generation,environment:config.environment,requestId,busyUntil:Date.now()+120000}};
  if(!(await services.catalog.setJSON('catalog',nextCatalog,{onlyIfMatch:catalog.etag})).modified)throw new HttpError(409,'Los datos cambiaron al iniciar la factura. Actualizá y reintentá.');
  try {
    if(!options.config&&(await loadRuntimeArcaConfig(store)).settingsVersion!==config.settingsVersion)throw new HttpError(409,'La configuración fiscal cambió al iniciar la factura. Actualizá y reintentá.');
    if(config.environment==='homologation'){
      const production=await store.get(fiscalSaleKey('production',generation,year,id),{type:'json'});
      if(production?.status==='authorized'){
        const journal=locked?.key===key?await store.get(serialKey,{type:'json'}):null;
        if(journal?.pending?.key!==key)return json({invoice:production,alreadyAuthorized:true});
      }
    }
    const existing=await store.get(key,{type:'json'});
    if(existing?.status==='authorized'){
      serialKey=`serial/${existing.environment}/${existing.issuer.cuit}/${existing.issuer.pointOfSale}/11`;
      // Recupera también una respuesta perdida después de guardar el CAE.
      await updateLedger(store,existing);
      const serial=await store.getWithMetadata(serialKey,{type:'json'});if(serial?.data.pending?.key===key)await store.setJSON(serialKey,{pending:null},{onlyIfMatch:serial.etag});
      return json({invoice:existing,alreadyAuthorized:true});
    }
    if(existing?.status==='rejected'){
      const rejected={...existing,generation:existing.generation||generation,year:existing.year||year};
      await updateLedger(store,rejected);
      const previousSerialKey=`serial/${existing.environment}/${existing.issuer.cuit}/${existing.issuer.pointOfSale}/11`;
      const previousSerial=await store.getWithMetadata(previousSerialKey,{type:'json'});
      if(previousSerial?.data.pending?.key===key)await store.setJSON(previousSerialKey,{pending:null},{onlyIfMatch:previousSerial.etag});
      if(body.action==='consult')return json({invoice:rejected});
    }
    if(!config.configured||!config.enabled&&body.action!=='consult')throw new HttpError(503,'Completá la configuración de ARCA y habilitá la emisión en el servidor.');
    let serial=await store.getWithMetadata(serialKey,{type:'json'}),pending=serial?.data.pending;
    if(pending&&pending.key!==key)throw new HttpError(409,'El punto de venta tiene otra factura pendiente. Resolvé esa emisión primero.');
    if(!pending&&existing?.status==='pending')throw new HttpError(409,'La factura conserva una numeración pendiente. Recuperá la configuración del emisor original antes de continuar; no se reservará otro número.','FISCAL_PENDING_CONTEXT');
    if(!pending){
      if(body.action==='consult')throw new HttpError(409,'Esta venta no tiene una factura pendiente para consultar. No se emitió ningún comprobante.');
      const meta=await services.finance.get('finance-active-generation',{type:'json'});if((meta?.generation||'legacy')!==generation)throw new HttpError(409,'La gestión cambió. Actualizá los datos antes de facturar.');
      const state=await services.finance.get(generation==='legacy'?`year-${year}`:`generation-${generation}/year-${year}`,{type:'json'}),entry=state?.entries?.find(e=>e.id===id);
      let draft;try{draft=buildFiscalDraft(entry,body.automatic===true?anonymousConsumerFinal():body.buyer,config);}catch(e){throw new HttpError(e.code==='BUYER_DATA_REQUIRED'?422:400,e.message,e.code);}
      const number=(await arca.lastNumber())+1;if(number>99999999)throw new HttpError(409,'El punto de venta agotó su numeración.');
      pending={key,number,draft,generation,year,environment:config.environment,issuerFingerprint:fingerprint({cuit:config.cuit,pointOfSale:config.pointOfSale}),createdAt:new Date().toISOString()};
      const saved=await store.setJSON(serialKey,{pending},serial?{onlyIfMatch:serial.etag}:{onlyIfNew:true});if(!saved.modified)throw new HttpError(409,'Otra emisión tomó la numeración. Consultá de nuevo esta venta.');
      serial=await store.getWithMetadata(serialKey,{type:'json'});
    }
    if(pending.issuerFingerprint!==fingerprint({cuit:config.cuit,pointOfSale:config.pointOfSale}))throw new HttpError(409,'Recuperá la configuración del emisor original para resolver esta factura pendiente.');
    const pendingInvoice={...pending.draft,key,generation,year,environment:config.environment,status:'pending',number:pending.number,attemptedAt:pending.createdAt};
    await store.setJSON(key,pendingInvoice);await updateLedger(store,pendingInvoice);
    let authorization;
    const recovered=await arca.consult(pending.number);
    if(recovered)authorization=matchConsulted(pending.draft,pending.number,recovered);
    else {
      if(body.action==='consult')return json({invoice:pendingInvoice,stillPending:true,message:'ARCA todavía no informó una autorización. Podés consultar nuevamente o reenviar el mismo comprobante con su número y datos originales.'});
      const result=await arca.authorize(pending.draft,pending.number);
      if(result.rejected){
        const found=await arca.consult(pending.number);
        if(found)authorization=matchConsulted(pending.draft,pending.number,found);
        else {
          // Conserva la reserva ante una respuesta ambigua de un intento anterior.
          if(existing?.status==='pending')throw new HttpError(409,'ARCA aún no confirma esta emisión. La reserva se conserva: '+result.message);
          const rejected={...pending.draft,key,generation,year,status:'rejected',number:pending.number,environment:config.environment,message:result.message,rejectedAt:new Date().toISOString()};
          await store.setJSON(key,rejected);await updateLedger(store,rejected);
          const current=await store.getWithMetadata(serialKey,{type:'json'});if(current?.data.pending?.key===key)await store.setJSON(serialKey,{pending:null},{onlyIfMatch:current.etag});
          throw new HttpError(400,result.message);
        }
      } else authorization=result;
    }
    const invoice={...pending.draft,...authorization,key,generation,year,environment:config.environment,status:'authorized',number:pending.number,authorizedAt:new Date().toISOString()};
    await store.setJSON(key,invoice);await updateLedger(store,invoice);
    const current=await store.getWithMetadata(serialKey,{type:'json'});if(current?.data.pending?.key===key){if(!(await store.setJSON(serialKey,{pending:null},{onlyIfMatch:current.etag})).modified)throw new HttpError(409,'La factura está autorizada. Reintentá consultarla para completar el registro.');}
    return json({invoice});
  } finally {
    // La reserva duradera es la autoridad incluso si se perdió la respuesta de una escritura.
    const journal=await store.getWithMetadata(serialKey,{type:'json'});
    if(journal?.data.pending?.key!==key)await releaseCatalog(services.catalog,key);
    else {
      const old=await services.catalog.getWithMetadata('catalog',{type:'json'});if(old?.data.fiscalPending?.requestId===requestId)await services.catalog.setJSON('catalog',{...old.data,fiscalPending:{...old.data.fiscalPending,busyUntil:0}},{onlyIfMatch:old.etag});
    }
  }
}
