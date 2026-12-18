import {createHash,randomUUID} from 'node:crypto';
import QRCode from 'qrcode';
import {today} from '../shop.mjs';
import {audit} from './vault.mjs';
import {fail,uuid} from './validation.mjs';
import {fiscalDraft} from '../fiscal.mjs';
import {adjustmentDraft,advancedInvoice,canTryFiscalExtensions,creditUsed,remainingCredit} from '../fiscal-advanced.mjs';
import {arcaFor,fiscalEnvironment,fiscalProfile,validateCredentials} from './fiscal.mjs';
import {fiscalCustomer} from './fiscal-customers.mjs';
import {access} from './access.mjs';
import {voidSaleTransaction} from './commerce.mjs';

export function publicDocument(row){
 if(!row)return null;
 return {id:row.id,saleId:row.sale_id,kind:row.kind,environment:row.environment,type:row.type,
  number:row.number,pointOfSale:row.point_of_sale,status:row.status,draft:row.draft,result:row.result,error:row.last_error};
}
export async function fiscalDocuments(db,storeId,saleId){
 const rows=(await db.query(
  'SELECT * FROM deltha_fiscal_documents WHERE store_id=$1 AND sale_id=$2 ORDER BY created_at,id',
  [storeId,saleId],
 )).rows;
 return rows.map(publicDocument);
}
export async function fiscalDocument(db,storeId,id){
 if(!uuid(id))fail('Comprobante inválido.');
 const row=(await db.query('SELECT * FROM deltha_fiscal_documents WHERE store_id=$1 AND id=$2',[storeId,id])).rows[0];
 if(!row)fail('Comprobante no encontrado.',404);
 return row;
}
async function findOriginal(db,storeId,saleId,environment){
 const row=(await db.query(
  "SELECT * FROM deltha_fiscal_documents WHERE store_id=$1 AND sale_id=$2 AND environment=$3 AND kind='invoice' AND status='authorized'",
  [storeId,saleId,environment],
 )).rows[0];
 if(!row)fail('Primero debe existir una factura autorizada en este ambiente.');
 return row;
}
async function linkedCredits(db,original){
 return (await db.query(
  "SELECT draft FROM deltha_fiscal_documents WHERE store_id=$1 AND environment=$2 AND sale_id=$3 AND kind='credit' AND "+
  "(origin_document_id=$4 OR origin_document_id IS NULL) AND status IN ('pending','authorized')",
  [original.store_id,original.environment,original.sale_id,original.id],
 )).rows;
}
export async function adjustmentAvailability(db,storeId,id){
 const row=await fiscalDocument(db,storeId,id);
 if(row.kind!=='invoice'||row.status!=='authorized')fail('Elegí una factura autorizada.');
 const used=creditUsed(row,await linkedCredits(db,row));
 return {remaining:remainingCredit(row,used),extensions:canTryFiscalExtensions(row.environment)};
}

function requestFingerprint(input){
 return createHash('sha256').update(JSON.stringify({
  kind:input.kind,originId:input.originId,saleId:input.saleId,complete:input.complete===true,
  reason:input.reason,eventDate:input.eventDate,parts:input.parts,
 })).digest('hex');
}
async function existingDocument(tx,storeId,environment,input){
 if(input.documentId){
  const row=await fiscalDocument(tx,storeId,input.documentId);
  if(row.environment!==environment||input.saleId&&row.sale_id!==input.saleId)fail('Comprobante no encontrado.',404);
  return row;
 }
 if(input.requestId){
  const row=(await tx.query(
   'SELECT * FROM deltha_fiscal_documents WHERE store_id=$1 AND environment=$2 AND request_id=$3',
   [storeId,environment,input.requestId],
  )).rows[0];
  if(row&&row.request_fingerprint!==requestFingerprint(input))fail('Esta solicitud ya está asociada a otro ajuste. Abrí una solicitud nueva.',409);
  return row||null;
 }
 return (await tx.query(
  'SELECT * FROM deltha_fiscal_documents WHERE store_id=$1 AND environment=$2 AND sale_id=$3 AND kind=$4 AND request_id IS NULL',
  [storeId,environment,input.saleId,input.kind||'invoice'],
 )).rows[0]||null;
}

async function prepareDraft(tx,storeId,sale,p,environment,kind,input){
 const extensions=canTryFiscalExtensions(environment);
 if(kind==='invoice'){
  if(input.options&&!extensions)fail('Las opciones avanzadas de esta versión están disponibles en Pruebas.',409);
  const customer=input.customerId?await fiscalCustomer(tx,storeId,input.customerId):null;
  const receiver=customer||input.buyer||sale.fiscalBuyer;
  if(sale.serviceOperation){
   if(environment!=='homologation')fail('Las facturas de este cierre se emiten desde Pruebas de ARCA.',409);
   const {concept,period}=sale.serviceOperation;
   const service=period?{...period,due:[period.due,today()].sort().at(-1)}:undefined;
   return {...advancedInvoice(sale,receiver,p,{concept,service,itemConcepts:sale.items.map(item=>item.concept),
    condition:sale.status==='credit'?'Crédito':'Contado'}),...(customer?{customerId:customer.id}:{})};
  }
  const draft=input.options?advancedInvoice(sale,receiver,p,input.options)
   :fiscalDraft(sale,receiver,p,'invoice',null,{extended:extensions});
  return {...draft,...(customer?{customerId:customer.id}:{})};
 }
 const original=await findOriginal(tx,storeId,sale.id,environment);
 if(input.originId&&input.originId!==original.id)fail('La factura asociada no pertenece a esta venta y ambiente.',404);
 if(!extensions&&(kind==='debit'||input.parts!==undefined||input.requestId&&input.complete!==true)){
  fail('Las notas parciales y las notas de débito están disponibles en Pruebas.',409);
 }
 const used=creditUsed(original,await linkedCredits(tx,original));
 const legacyInput={...input,complete:true};
 const note=adjustmentDraft(original,used,p,kind,input.requestId?input:legacyInput);
 if(!extensions&&note.totalCents!==original.draft.totalCents)fail('El ajuste de facturas parcialmente acreditadas está disponible en Pruebas.',409);
 return note;
}
export async function previewInvoice(db,storeId,input){
 const environment=fiscalEnvironment(input.environment);
 if(!uuid(input.saleId))fail('Venta inválida.');
 const issuer=await fiscalProfile(db,storeId,environment);
 if(!issuer)fail('Guardá primero los datos del emisor en este ambiente.');
 const sale=(await db.query('SELECT data FROM deltha_sales WHERE store_id=$1 AND id=$2',[storeId,input.saleId])).rows[0]?.data;
 if(!sale)fail('Venta no encontrada.',404);
 try{
  const draft=await prepareDraft(db,storeId,sale,issuer,environment,'invoice',input);
  return {document:{status:'draft',environment,type:draft.type,kind:'invoice',pointOfSale:issuer.pointOfSale,draft}};
 }catch(error){if(error.status)throw error;fail(error.message);}
}

function compactDate(value){return value?.replaceAll('-','')||'';}
function structure(value,key){const items=value?.[key];return Array.isArray(items)?items:items?[items]:[];}
function recoveredResult(value,draft,number){
 if(!value)return null;
 const cents=n=>Math.round(Number(n)*100);
 const buyer=draft.buyer,service=draft.service;
 const sameBase=Number(value.CbteDesde)===number&&Number(value.DocTipo)===buyer.documentType
  &&String(value.DocNro)===buyer.document&&value.CbteFch===compactDate(draft.date)
  &&(value.CbteHasta===undefined||Number(value.CbteHasta)===number)
  &&(value.CbteTipo===undefined||Number(value.CbteTipo)===draft.type)
  &&(value.PtoVta===undefined||Number(value.PtoVta)===draft.issuer.pointOfSale)
  &&(value.Resultado===undefined||value.Resultado==='A')
  &&cents(value.ImpTotal)===draft.totalCents&&cents(value.ImpNeto)===draft.netCents&&cents(value.ImpIVA)===draft.vatCents
  &&cents(value.ImpOpEx)===draft.exemptCents&&cents(value.ImpTotConc)===draft.untaxedCents
  &&cents(value.ImpTrib??0)===(draft.tributeCents||0)
  &&(value.MonId===undefined||value.MonId===(draft.currency||'PES'))
  &&(value.MonCotiz===undefined||Number(value.MonCotiz)===(draft.exchangeRate||1))
  &&(value.CondicionIVAReceptorId===undefined||Number(value.CondicionIVAReceptorId)===buyer.vatCondition)
  &&(value.Concepto===undefined&&!service||Number(value.Concepto)===(draft.concept||1));
 const sameService=!service||value.FchServDesde===compactDate(service.from)
  &&value.FchServHasta===compactDate(service.to)&&value.FchVtoPago===compactDate(service.due);
 const associated=structure(value.CbtesAsoc,'CbteAsoc'),vat=structure(value.Iva,'AlicIva'),tributes=structure(value.Tributos,'Tributo');
 const sameLink=!draft.adjustment||associated.length===1&&Number(associated[0].Tipo)===draft.original.type
  &&Number(associated[0].PtoVta)===draft.original.pointOfSale&&Number(associated[0].Nro)===draft.original.number;
 const sameVat=!value.Iva||vat.length===draft.vat.length&&draft.vat.every(tax=>vat.some(item=>
  Number(item.Id)===tax.id&&cents(item.BaseImp)===tax.baseCents&&cents(item.Importe)===tax.amountCents));
 const keys=items=>items.map(item=>item.join(':')).sort().join(';');
 const sameTributes=keys(tributes.map(tax=>[Number(tax.Id),cents(tax.BaseImp),cents(tax.Importe),Math.round(Number(tax.Alic)*100)]))
  ===keys((draft.tributes||[]).map(tax=>[tax.id,tax.baseCents,tax.amountCents,tax.rateBps]));
 if(!sameBase||!sameService||!sameLink||!sameVat||!sameTributes||!/^\d{14}$/.test(value.CodAutorizacion||'')||value.EmisionTipo!=='CAE'){
  fail('Ese número ya corresponde a otro comprobante o su respuesta no coincide. La emisión queda bloqueada para revisión.',409);
 }
 return {cae:value.CodAutorizacion,caeExpiresOn:value.FchVto,observations:[]};
}
async function documentResult(row,result){
 if(!/^\d{14}$/.test(result.cae||'')||!/^\d{8}$/.test(result.caeExpiresOn||'')){
  fail('La respuesta de ARCA está incompleta. Consultá la misma solicitud.',502);
 }
 const draft=row.draft;
 const payload={ver:1,fecha:draft.date,cuit:Number(draft.issuer.cuit),ptoVta:row.point_of_sale,tipoCmp:row.type,nroCmp:row.number,
  importe:draft.totalCents/100,moneda:draft.currency||'PES',ctz:draft.exchangeRate||1,
  ...(draft.buyer.documentType!==99?{tipoDocRec:draft.buyer.documentType,nroDocRec:Number(draft.buyer.document)}:{}),
  tipoCodAut:'E',codAut:Number(result.cae)};
 const qrUrl='https://www.arca.gob.ar/fe/qr/?'+new URLSearchParams({p:Buffer.from(JSON.stringify(payload)).toString('base64')});
 return {...result,qrUrl,qrDataUrl:await QRCode.toDataURL(qrUrl,{margin:4,width:220})};
}

async function claimDocument(db,user,storeId,p,environment,input,role,leaseToken){
 return db.transaction(async tx=>{
  await tx.query('SELECT id FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId]);
  let row=await existingDocument(tx,storeId,environment,input);
  const kind=row?.kind||input.kind||'invoice',saleId=row?.sale_id||input.saleId;
  if(kind!=='invoice'&&role!=='owner')fail('Solo el titular del comercio puede emitir notas de crédito o de débito.',403);
  if(row?.status==='authorized')return {...row,complete:true};
  if(input.documentId&&row?.status!=='pending')fail('Esta solicitud fue rechazada. Revisá los datos para generar una nueva.',409);
  if(input.requestId&&row?.status==='rejected')return {...row,complete:true};
  const active=(await tx.query(
   'SELECT revision,enabled FROM deltha_fiscal_profiles WHERE store_id=$1 AND environment=$2 FOR UPDATE',[storeId,environment],
  )).rows[0];
  if(!active?.enabled||active.revision!==p.revision)fail('La configuración de ARCA cambió. Volvé a abrir la factura antes de continuar.',409);
  const sale=(await tx.query('SELECT data FROM deltha_sales WHERE id=$1 AND store_id=$2',[saleId,storeId])).rows[0]?.data;
  if(!sale)fail('Venta no encontrada.',404);
  if(kind==='invoice'&&sale.status==='void')fail('La venta fue anulada.',409);
  if(row?.lease_until&&new Date(row.lease_until)>new Date())fail('La emisión ya está en curso. Consultá el mismo comprobante en unos instantes.',409);
  const onlyConsult=kind!=='credit'&&!(await access(tx,storeId)).writable;
  if(row?.status!=='pending'&&onlyConsult)fail('Renová tu plan antes de emitir nuevos comprobantes.',402);
  let draft=row?.draft;
  if(row?.status!=='pending'){
   try{draft=await prepareDraft(tx,storeId,{...sale,id:saleId},p,environment,kind,input);}
   catch(error){if(error.status)throw error;fail(error.message);}
  }
  if(draft.issuer.cuit!==p.cuit||draft.issuer.pointOfSale!==p.pointOfSale
   ||row&&(row.cuit!==p.cuit||row.point_of_sale!==p.pointOfSale))fail('El emisor cambió. Revisá la operación pendiente.',409);
  const streamKeys=[environment,p.cuit,p.pointOfSale,draft.type];
  await tx.query('INSERT INTO deltha_fiscal_streams(environment,cuit,point_of_sale,type) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',streamKeys);
  const stream=(await tx.query(
   'SELECT active_document FROM deltha_fiscal_streams WHERE environment=$1 AND cuit=$2 AND point_of_sale=$3 AND type=$4 FOR UPDATE',
   streamKeys,
  )).rows[0];
  if(stream.active_document&&stream.active_document!==row?.id){
   fail('Hay otro comprobante pendiente de ese tipo. Resolvelo antes de emitir uno nuevo.',409);
  }
  if(!row){
   row=(await tx.query(
    "INSERT INTO deltha_fiscal_documents(id,store_id,sale_id,kind,environment,cuit,point_of_sale,type,status,draft,lease_until,lease_token,request_id,request_fingerprint,origin_document_id) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,now()+interval '2 minutes',$10,$11,$12,$13) RETURNING *",
    [randomUUID(),storeId,saleId,kind,environment,p.cuit,p.pointOfSale,draft.type,JSON.stringify(draft),leaseToken,
     input.requestId||null,input.requestId?requestFingerprint(input):null,draft.original?.id||null],
   )).rows[0];
  }else{
   row=(await tx.query(
    "UPDATE deltha_fiscal_documents SET status='pending',draft=$1,type=$2,number=$3,lease_until=now()+interval '2 minutes',"+
    'lease_token=$5,last_error=NULL,updated_at=now(),origin_document_id=coalesce(origin_document_id,$6) WHERE id=$4 RETURNING *',
    [JSON.stringify(draft),draft.type,row.status==='pending'?row.number:null,row.id,leaseToken,draft.original?.id||null],
   )).rows[0];
  }
  await tx.query('UPDATE deltha_fiscal_streams SET active_document=$5 WHERE environment=$1 AND cuit=$2 AND point_of_sale=$3 AND type=$4',[...streamKeys,row.id]);
  await audit(tx,user?.id,'fiscal.requested',row.id,{kind,environment,originId:row.origin_document_id});
  return {...row,onlyConsult};
 });
}

export async function issueFiscal(db,user,storeId,input,clientFactory=arcaFor,{role='owner',consultOnly=false}={}){
 const environment=fiscalEnvironment(input.environment),kind=input.kind||'invoice';
 if(!['credit','debit','invoice'].includes(kind)||input.documentId&&!uuid(input.documentId)
   ||!input.documentId&&!uuid(input.saleId)||input.originId&&!uuid(input.originId)
   ||input.requestId&&(!uuid(input.requestId)||kind==='invoice')||kind==='debit'&&!input.requestId&&!input.documentId
   ||input.requestId&&!input.originId)fail('Revisá el comprobante y la venta asociada.');
 const p=await fiscalProfile(db,storeId,environment);
 if(!p?.enabled||!p.configured)fail('Habilitá la conexión con ARCA desde Facturación.');
 if(!validateCredentials(p))fail('Completá las credenciales de ARCA.');
 const leaseToken=randomUUID();
 const claimed=await claimDocument(db,user,storeId,p,environment,input,role,leaseToken);
 if(claimed.complete)return publicDocument(claimed);
 const readOnly=consultOnly||claimed.onlyConsult;
 const client=clientFactory(db,p);
 async function ownLease(){
  const live=await db.query("SELECT id FROM deltha_fiscal_documents WHERE id=$1 AND lease_token=$2 AND status='pending' AND lease_until>now()",[claimed.id,leaseToken]);
  if(!live.rows.length)fail('La consulta fue retomada por otro intento. Actualizá el mismo comprobante para ver su resultado.',409);
 }
 try{
  await ownLease();
  if(!claimed.number){
   if(readOnly)fail('Renová tu plan para completar esta emisión pendiente.',402);
   const last=await client.lastNumber(claimed.type);
   if(last>=99999999)fail('Se agotó la numeración del punto de venta.',409);
   claimed.number=last+1;
   const changed=await db.query("UPDATE deltha_fiscal_documents SET number=$1 WHERE id=$2 AND lease_token=$3 AND status='pending' RETURNING id",[claimed.number,claimed.id,leaseToken]);
   if(!changed.rows.length)fail('La consulta fue retomada. Actualizá el mismo comprobante.',409);
  }
  const consult=async()=>recoveredResult(await client.consult(claimed.number,claimed.type),claimed.draft,claimed.number);
  let result=await consult();
  if(!result){
   if(readOnly)fail('La consulta aún no encontró un comprobante autorizado. Renová tu plan para completar la emisión.',402);
   if(await client.lastNumber(claimed.type)!==claimed.number-1)fail('La numeración cambió fuera de Deltha. Revisá la operación pendiente antes de emitir.',409);
   await ownLease();
   result=await client.authorize(claimed.draft,claimed.number);
  }
  if(result.rejected){
   result=await consult()||result;
   if(result.rejected){
    if(await client.lastNumber(claimed.type)>=claimed.number)fail('No se pudo determinar el resultado de la autorización. Consultá el mismo comprobante.',502);
    await db.transaction(async tx=>{
     const changed=await tx.query(
      "UPDATE deltha_fiscal_documents SET status='rejected',last_error=$1,lease_until=NULL,lease_token=NULL,number=NULL,updated_at=now() WHERE id=$2 AND lease_token=$3 AND status='pending' RETURNING id",
      [String(result.message).slice(0,700),claimed.id,leaseToken],
     );
     if(!changed.rows.length)fail('La consulta fue retomada. Actualizá el mismo comprobante.',409);
     await tx.query('UPDATE deltha_fiscal_streams SET active_document=NULL WHERE active_document=$1',[claimed.id]);
     await audit(tx,user?.id,'fiscal.rejected',claimed.id,{number:claimed.number,type:claimed.type});
    });
    return publicDocument({...claimed,number:null,status:'rejected',last_error:result.message});
   }
  }
  const final=await documentResult(claimed,result);
  await db.transaction(async tx=>{
   await tx.query('SELECT id FROM deltha_stores WHERE id=$1 FOR UPDATE',[storeId]);
   const updated=await tx.query(
    "UPDATE deltha_fiscal_documents SET status='authorized',result=$1,lease_until=NULL,lease_token=NULL,last_error=NULL,updated_at=now() WHERE id=$2 AND lease_token=$3 AND status='pending' RETURNING id",
    [JSON.stringify(final),claimed.id,leaseToken],
   );
   if(!updated.rows.length)fail('La consulta fue retomada. Actualizá el mismo comprobante.',409);
   // Preserve the operational decision attached to total credits already pending before the update.
   if(claimed.kind==='credit'&&environment==='production'&&!claimed.draft.adjustment){
    await voidSaleTransaction(tx,storeId,claimed.sale_id,{fiscalCredit:true,actorId:user?.id});
   }
   await tx.query('UPDATE deltha_fiscal_streams SET active_document=NULL WHERE active_document=$1',[claimed.id]);
   await audit(tx,user?.id,'fiscal.authorized',claimed.id,{kind:claimed.kind,environment,type:claimed.type,number:claimed.number,cae:result.cae});
  });
  return publicDocument({...claimed,status:'authorized',result:final,last_error:null});
 }catch(error){
  await db.query("UPDATE deltha_fiscal_documents SET lease_until=NULL,last_error=$1,updated_at=now() WHERE id=$2 AND lease_token=$3 AND status='pending'",
   [String(error.message).slice(0,700),claimed.id,leaseToken]);
  throw error;
 }
}
