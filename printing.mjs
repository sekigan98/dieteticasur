import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {requireAdmin,bodyJSON,json,HttpError,rateLimit} from './security.mjs';
import {recoverStock} from './stock-transaction.mjs';
import {fiscalSaleKey} from './fiscal-api.mjs';
import {fiscalQRData,invoiceLabel} from '../fiscal.mjs';
import {receiptData} from '../receipt.mjs';
import {money} from '../catalog.mjs';
const key='sur-printing-v1',hash=v=>createHash('sha256').update(v).digest('hex');
const blank=()=>({stations:[],jobs:[],auto:false,stationId:''});
async function mutate(store,fn){for(let retry=0;retry<12;retry++){const old=await store.getWithMetadata(key,{type:'json'}),next=structuredClone(old?.data||blank()),result=await fn(next);const saved=await store.setJSON(key,next,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});if(saved.modified)return result;}throw new HttpError(409,'La cola de impresión está ocupada. Volvé a intentar.');}
function expire(data){const now=Date.now();for(const j of data.jobs){if(j.status==='pending'&&j.expiresAt<now)j.status='expired';if(j.status==='claimed'&&j.leaseUntil<now)j.status='uncertain';}data.jobs=data.jobs.filter(j=>j.createdAt>now-7*86400000).slice(-500);}
const publicStation=s=>({id:s.id,name:s.name,format:s.format,connected:s.lastSeen>Date.now()-35000,paired:!!s.keyHash,revoked:s.revoked===true,lastSeen:s.lastSeen||null});
const publicJob=j=>({id:j.id,saleId:j.saleId,status:j.status,createdAt:j.createdAt,kind:j.kind,reference:j.reference});
export async function printDocument(entry,catalog,invoice){
 const blocks=[{text:'DIETÉTICA SUR',bold:true,center:true}];
 if(invoice){
  if(invoice.status!=='authorized'||invoice.environment!=='production'||!/^\d{14}$/.test(invoice.cae||''))throw new HttpError(400,'Solo se imprime una factura fiscal autorizada en Producción.');
  const QRCode=(await import('qrcode')).default;
  blocks.push({text:'FACTURA C · '+invoiceLabel(invoice),bold:true,center:true},{text:invoice.issuer.name},{text:'CUIT '+invoice.issuer.cuit},{text:'Responsable Monotributo'},{text:invoice.issuer.address},{text:'Ingresos Brutos: '+invoice.issuer.iibb},{text:'Inicio de actividades: '+invoice.issuer.startedOn},{divider:true},{text:'Fecha: '+invoice.date.split('-').reverse().join('/')},{text:'Cliente: '+invoice.buyer.name},{text:invoice.buyer.documentType===99?'Consumidor final':'Documento: '+invoice.buyer.document});
  for(const line of invoice.lines)blocks.push({text:line.name},{text:line.quantity+' · '+money(line.totalCents)});
  const url='https://www.arca.gob.ar/fe/qr/?p='+Buffer.from(JSON.stringify(fiscalQRData(invoice))).toString('base64');
  blocks.push({divider:true},{text:'TOTAL '+money(invoice.totalCents),bold:true},{text:'CAE: '+invoice.cae},{text:'Vencimiento CAE: '+invoice.caeExpiresOn},{qr:await QRCode.toDataURL(url,{width:200,margin:1}),center:true});
 }else{
  const r=receiptData(entry,catalog.settings);blocks.push({text:r.heading,center:true},{text:'NO VÁLIDO COMO FACTURA',bold:true,center:true},{text:r.address},{text:'Fecha: '+r.date},{text:'Referencia: '+r.reference},{text:'Cliente: '+r.customer},{divider:true});
  for(const line of r.lines)blocks.push({text:line.name},{text:line.quantity+' · '+money(line.totalCents)});
  blocks.push({divider:true},{text:'TOTAL '+money(r.totalCents),bold:true});for(const p of r.payments)blocks.push({text:p.method+': '+money(p.amountCents)});if(entry.credit)blocks.push({text:'FIADO · PENDIENTE DE COBRO',bold:true});
 }
 blocks.push({text:'Gracias por elegirnos.',center:true});return{blocks};
}
export async function printingApi(req,services){
 requireAdmin(req);if(req.method==='GET'){const data=await services.security.get(key,{type:'json'})||blank();expire(data);return json({auto:data.auto,stationId:data.stationId,stations:data.stations.map(publicStation),jobs:data.jobs.slice(-50).reverse().map(publicJob)});}
 if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');const body=await bodyJSON(req,8000);
 if(body.action==='station'){
  const code=randomBytes(8).toString('hex');const station={id:randomUUID(),name:String(body.name||'PC del local').trim().slice(0,60),format:body.format==='80'?'80':'58',codeHash:hash(code),codeExpires:Date.now()+600000,createdAt:Date.now()};
  await mutate(services.security,data=>{if(data.stations.filter(s=>!s.revoked).length>=5)throw new HttpError(400,'Desvinculá una PC antes de agregar otra.');data.stations.push(station);});return json({station:publicStation(station),code,expiresIn:600});
 }
 if(body.action==='settings')return json(await mutate(services.security,data=>{const chosen=data.stations.find(s=>s.id===body.stationId&&!s.revoked&&s.keyHash);if(body.auto&&!chosen)throw new HttpError(400,'Elegí una PC vinculada.');data.auto=body.auto===true;data.stationId=chosen?.id||'';return{auto:data.auto,stationId:data.stationId};}));
 if(body.action==='revoke')return json(await mutate(services.security,data=>{const s=data.stations.find(s=>s.id===body.id);if(!s)throw new HttpError(404,'PC no encontrada.');s.revoked=true;delete s.keyHash;delete s.codeHash;if(data.stationId===s.id){data.auto=false;data.stationId='';}for(const j of data.jobs)if(j.stationId===s.id&&j.status==='pending')j.status='cancelled';return{ok:true};}));
 if(body.action==='test'){
  const document={blocks:[{text:'DIETÉTICA SUR',bold:true,center:true},{text:'PRUEBA DE IMPRESIÓN',bold:true},{text:'Sin validez fiscal · no registra ventas'},{divider:true},{text:'Producto de prueba · 1 unidad'},{text:'Total de prueba: $ 1.250,00',bold:true},{text:'Verificá que salió el papel.'}]};
  return json(await addJob(services.security,{stationId:body.stationId,document,kind:'test',dedup:randomUUID(),reference:'Prueba'}));
 }
 if(body.action==='reprint')return json(await mutate(services.security,data=>{expire(data);const old=data.jobs.find(j=>j.id===body.id);if(!old)throw new HttpError(404,'Trabajo no encontrado.');if(body.confirmation!=='REIMPRIMIR')throw new HttpError(400,'Verificá la salida del papel antes de reimprimir.');if(['pending','claimed'].includes(old.status))throw new HttpError(409,'El trabajo sigue pendiente en la PC. Esperá su resultado.');const s=data.stations.find(s=>s.id===old.stationId&&!s.revoked&&s.keyHash);if(!s)throw new HttpError(400,'La PC fue desvinculada.');const row={...old,id:randomUUID(),dedup:randomUUID(),reference:old.reference+' · reimpresión',status:'pending',createdAt:Date.now(),expiresAt:Date.now()+86400000};delete row.lease;delete row.leaseUntil;data.jobs.push(row);return{queued:true};}));
 if(body.action!=='enqueue')throw new HttpError(400,'Acción de impresión inválida.');
 const config=await services.security.get(key,{type:'json'})||blank();if(!config.auto)return json({queued:false,disabled:true});
 const year=Number(body.year),generation=String(body.generation||'legacy'),saleId=String(body.saleId||'');if(!Number.isInteger(year)||year<2020||year>2100||!/^[a-zA-Z0-9_-]{1,80}$/.test(generation)||!/^[a-zA-Z0-9_-]{1,80}$/.test(saleId))throw new HttpError(400,'Referencia de venta inválida.');
 await recoverStock(services.catalog,services.finance);const meta=await services.finance.get('finance-active-generation',{type:'json'});if((meta?.generation||'legacy')!==generation)throw new HttpError(409,'La gestión cambió. Actualizá antes de imprimir.');
 const state=await services.finance.get(generation==='legacy'?`year-${year}`:`generation-${generation}/year-${year}`,{type:'json'}),entry=state?.entries.find(e=>e.id===saleId);
 if(!entry||entry.voided)throw new HttpError(404,'Venta no encontrada o anulada.');
 const invoice=await services.fiscal?.get(fiscalSaleKey('production',generation,year,saleId),{type:'json'}),kind=body.kind==='invoice'?'invoice':'receipt';
 if(kind==='receipt'&&invoice?.status==='authorized')return json({queued:false,alreadyInvoiced:true});
 if(kind==='invoice'&&invoice?.status!=='authorized')throw new HttpError(400,'La factura todavía no está autorizada.');
 const catalog=await services.catalog.get('catalog',{type:'json'});const document=await printDocument(entry,catalog||{},kind==='invoice'?invoice:null);
 return json(await addJob(services.security,{stationId:config.stationId,document,kind,dedup:[generation,year,saleId,kind].join('/'),saleId,reference:kind==='invoice'?invoiceLabel(invoice):receiptData(entry,catalog?.settings).reference}));
}
async function addJob(store,input){return mutate(store,data=>{expire(data);const duplicate=data.jobs.find(j=>j.dedup===input.dedup);if(duplicate)return{queued:true,alreadyQueued:true,job:publicJob(duplicate)};const station=data.stations.find(s=>s.id===input.stationId&&!s.revoked&&s.keyHash);if(!station)throw new HttpError(400,'La PC no está vinculada.');const job={...input,id:randomUUID(),format:station.format,status:'pending',createdAt:Date.now(),expiresAt:Date.now()+86400000};data.jobs.push(job);return{queued:true,job:publicJob(job),connected:publicStation(station).connected};});}
export async function receiptStationApi(req,services,path,ip){
 if(req.method!=='POST')throw new HttpError(405,'Método no permitido.');const body=await bodyJSON(req,4000);
 if(path==='pair'){
  await rateLimit(services.security,'printer-pair',ip,25,3600000);const code=String(body.code||'').replace(/[\s-]/g,'').toLowerCase();if(!/^[a-f0-9]{16}$/.test(code))throw new HttpError(404,'Código no encontrado.');
  const token=randomBytes(32).toString('hex');return json(await mutate(services.security,data=>{const s=data.stations.find(s=>!s.revoked&&s.codeHash===hash(code)&&s.codeExpires>Date.now());if(!s)throw new HttpError(404,'Código vencido o utilizado.');s.keyHash=hash(token);s.lastSeen=Date.now();delete s.codeHash;return{id:s.id,key:token,name:'Dietética Sur · '+s.name,format:s.format};}));
 }
 const token=req.headers.get('authorization')?.replace(/^Bearer /,'')||'';if(!/^[a-f0-9]{64}$/.test(token))throw new HttpError(401,'Vinculación inválida.');
 return json(await mutate(services.security,data=>{
  const digest=hash(token),s=data.stations.find(s=>!s.revoked&&s.keyHash&&timingSafeEqual(Buffer.from(s.keyHash),Buffer.from(digest)));if(!s)throw new HttpError(401,'Vinculación desactivada.');s.lastSeen=Date.now();expire(data);
  if(path==='poll'){const job=data.jobs.find(j=>j.stationId===s.id&&j.status==='pending');if(!job)return{job:null};job.status='claimed';job.lease=randomBytes(24).toString('hex');job.leaseUntil=Date.now()+120000;return{job:{id:job.id,lease:job.lease,format:job.format,document:job.document}};}
  if(path==='finish'){const job=data.jobs.find(j=>j.id===body.id&&j.stationId===s.id&&j.lease===body.lease);if(!job)throw new HttpError(404,'Trabajo no encontrado.');if(!['spooled','uncertain','failed'].includes(body.status))throw new HttpError(400,'Estado inválido.');if(!['claimed','uncertain',body.status].includes(job.status))throw new HttpError(409,'El resultado ya está registrado.');job.status=body.status;job.finishedAt=Date.now();return{ok:true};}
  throw new HttpError(404,'Ruta no encontrada.');
 }));
}
