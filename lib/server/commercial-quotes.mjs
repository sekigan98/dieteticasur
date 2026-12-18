import {caseQuoteEvent,linkCaseDraft,prepareCaseDraft,prepareCaseShare,quoteCaseLink} from './inquiry-quotes.mjs';
import {serviceOperationsPreview} from './service-operation-access.mjs';
import {sharedBusinessTools} from './business-profile.mjs';
import {randomUUID} from 'node:crypto';
import {lineTotal,today} from '../shop.mjs';
import {calculateManualItems} from '../manual-sales.mjs';
import {allocateDiscount} from '../discounts.mjs';
import {calculateSale} from './commerce.mjs';
import {activeReservations} from './reservations.mjs';
import {attachDrawer} from './drawers.mjs';
import {requireAccess} from './access.mjs';
import {audit} from './vault.mjs';
import {uuid,validDate,fail} from './validation.mjs';
import {fiscalCustomer} from './fiscal-customers.mjs';
import {fiscalProfile} from './fiscal.mjs';
import {anonymousBuyer} from '../fiscal.mjs';
import {brandingFor,commercialDoc,limitedText,lockCommercialStore,nextRecordNumber,numberedRecord,requestFingerprint} from './commercial-records.mjs';

async function quoteClient(db,storeId,input){
 if(input.customerId){
  const customer=await fiscalCustomer(db,storeId,input.customerId,{contacts:true});
  const {id,name,address,documentType,document,vatCondition,email,phone}=customer;
  return {id,name,address,documentType,document,vatCondition,email,phone};
 }
 const c=input.customer||{};
 const email=limitedText(c.email,254,'el correo del cliente'),phone=limitedText(c.phone,32,'el teléfono del cliente');
 if(email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||phone&&!/^[+\d ()-]+$/.test(phone))fail('Revisá el correo y el teléfono del cliente.');
 return {name:limitedText(c.name,120,'el nombre del cliente',{required:true}),
  address:limitedText(c.address,200,'el domicilio del cliente'),email,phone};
}
export async function composeQuote(db,storeId,shop,input){
 if(!validDate(input.validUntil)||input.validUntil<today())fail('Elegí una fecha de vigencia a partir de hoy.');
 if(!Array.isArray(input.lines)||!input.lines.length||input.lines.length>100||input.lines.some(line=>!line||typeof line!=='object'))fail('Agregá entre 1 y 100 renglones.');
 const profile=await fiscalProfile(db,storeId,'production'),vat=profile?.vatStatus||null;
 const products=new Map(shop.products.map(product=>[product.id,product])),seen=new Set();
 const isManual=line=>line.productId==null||line.productId==='';
 const manual=input.lines.filter(isManual);
 for(const line of manual)limitedText(line.description,160,'el concepto del renglón',{required:true});
 let manualItems=[];
 try{if(manual.length)manualItems=calculateManualItems(manual,vat).items;}catch(error){fail(error.message);}
 let manualIndex=0;
 if(manual.some(line=>line.concept!==undefined&&![1,2].includes(line.concept)))fail('Elegí si el concepto corresponde a un producto o servicio.');
 const rows=input.lines.map(line=>{
  if(isManual(line))return {...manualItems[manualIndex++],...(line.concept?{concept:line.concept}:{})};
  const p=products.get(line.productId),quantity=line.quantity;
  if(!uuid(line.productId)||!p?.active||seen.has(p.id)||!Number.isSafeInteger(quantity)||quantity<1||quantity>(p.basis==='weight'?100000:10000)){
   fail('Revisá los productos, sus unidades y las cantidades. Usá cada producto una sola vez.');
  }
  seen.add(p.id);
  const totalCents=lineTotal(p,quantity);
  if(!Number.isSafeInteger(totalCents)||totalCents<1||totalCents>1e10)fail('Revisá el precio de '+p.name+'.');
  return {productId:p.id,name:p.name,basis:p.basis,baseGrams:p.baseGrams,priceCents:p.priceCents,vatId:p.vatId??null,quantity,totalCents};
 });
 const subtotalCents=rows.reduce((sum,line)=>sum+line.totalCents,0);
 if(!Number.isSafeInteger(subtotalCents)||subtotalCents>1e10)fail('El total del presupuesto está fuera de rango.');
 const discount=input.discount||{kind:'fixed',value:0};
 if(!['fixed','percent'].includes(discount.kind)||!Number.isSafeInteger(discount.value)||discount.value<0
   ||discount.kind==='percent'&&discount.value>10000)fail('Revisá el descuento.');
 const discountCents=discount.kind==='percent'?Math.round(subtotalCents*discount.value/10000):discount.value;
 let items=rows;
 try{if(discountCents)items=allocateDiscount(rows,discountCents,rows.map((_,index)=>index));}catch(error){fail(error.message);}
 return {branding:brandingFor(shop,profile),client:await quoteClient(db,storeId,input),items,subtotalCents,discountCents,discount,
  totalCents:subtotalCents-discountCents,observations:limitedText(input.observations,500,'las observaciones')};
}
export async function insertQuote(tx,storeId,user,{requestId,fingerprint,data,validUntil}){
 const id=randomUUID(),number=await nextRecordNumber(tx,storeId,'quote');
 const saved=(await tx.query(
  'INSERT INTO deltha_quotes(id,store_id,number,request_id,fingerprint,valid_until,data) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
  [id,storeId,number,requestId,fingerprint,validUntil,JSON.stringify(data)],
 )).rows[0];
 await audit(tx,user.id,'quote.created',id,{storeId,number});
 return saved;
}
export async function listQuotes(db,storeId,params){
 const status=params.get('status')||'all',q=(params.get('q')||'').trim(),cursor=params.get('before')||null,caseId=params.get('caseId')||null;
 if(!['all','draft','offered','accepted','converted','cancelled','rejected','expired'].includes(status)||q.length>100||caseId&&!uuid(caseId)
   ||cursor&&!/^[1-9]\d{0,8}$/.test(cursor))fail('Revisá los filtros de presupuestos.');
 const rows=(await db.query(
  "SELECT q.*,v.case_id,v.version AS case_version,v.shared_at,v.retired_at,c.customer_user_id,c.quote_id AS current_quote FROM deltha_quotes q "+
  "LEFT JOIN deltha_service_case_quotes v ON v.store_id=q.store_id AND v.quote_id=q.id "+
  "LEFT JOIN deltha_service_cases c ON c.store_id=v.store_id AND c.id=v.case_id "+
  "WHERE q.store_id=$1 AND ($2='all' OR ($2='expired' AND q.status IN ('draft','offered','accepted') AND q.valid_until<$4) OR (q.status=$2 AND ($2 IN ('converted','cancelled','rejected') OR q.valid_until >=$4))) "+
  "AND ($3='' OR position(lower($3) in lower(concat(q.number::text,' ',q.data->'client'->>'name'))) > 0) "+
  "AND ($5::int IS NULL OR q.number<$5) AND ($6::uuid IS NULL OR c.id=$6 OR q.id=(SELECT quote_id FROM deltha_service_cases WHERE store_id=$1 AND id=$6)) "+
  'ORDER BY q.number DESC LIMIT 51',[storeId,status,q,today(),cursor,caseId],
 )).rows;
 return {quotes:rows.slice(0,50).map(row=>({...commercialDoc(row),...(row.case_id?{
    caseId:row.case_id,caseVersion:row.case_version,sharedAt:row.shared_at,retiredAt:row.retired_at,currentQuoteId:row.current_quote,
    clientDecides:!!row.customer_user_id,
  }:{})})),next:rows.length>50?rows[49].number:null};
}
export async function saveQuote(db,storeId,user,input){
 if(input.id&&!uuid(input.id)||!input.id&&!uuid(input.requestId)||input.caseId&&!uuid(input.caseId))
  fail('Falta identificar el presupuesto.');
 const fingerprint=requestFingerprint(input);
 return db.transaction(async tx=>{
  const shop=await lockCommercialStore(tx,storeId);
  if(!input.id){
   const prior=(await tx.query('SELECT * FROM deltha_quotes WHERE store_id=$1 AND request_id=$2',[storeId,input.requestId])).rows[0];
   if(prior){
    if(prior.fingerprint!==fingerprint)fail('Ese presupuesto ya se guardó con otros datos.',409);
    return commercialDoc(prior);
   }
  }
  await requireAccess(tx,storeId);
  const row=input.id?await numberedRecord(tx,storeId,'quote',input.id,{lock:true}):null;
  if(row&&(row.status!=='draft'||row.revision!==input.revision))fail('El borrador cambió o ya fue emitido. Actualizá la lista.',409);
  if(Array.isArray(input.lines)&&input.lines.some(line=>line?.productId)&&!(await sharedBusinessTools(tx,storeId,shop.businessType)).retail)
   fail('La venta de productos está pausada. Usá conceptos libres para este presupuesto.',409);
  const link=row?await quoteCaseLink(tx,storeId,row.id):null;
  if(row&&input.caseId&&link?.case_id!==input.caseId)fail('El presupuesto no pertenece a esta consulta.',404);
  if(link&&(link.archived_at||!['open','waiting'].includes(link.case_status)))fail('La consulta ya está cerrada.',409);
  const draft=!row&&input.caseId?await prepareCaseDraft(tx,storeId,input.caseId,input):null;
  const customerId=link?.customer_id??draft?.row.customer_id;
  if(customerId&&input.customerId&&input.customerId!==customerId)fail('El presupuesto pertenece al cliente de la consulta.',409);
  const data=await composeQuote(tx,storeId,shop,customerId?{...input,customerId}:input);
  const amendment=draft?.amendment??row?.data.amendment;
  if(amendment)data.amendment={...amendment,reason:limitedText(input.amendmentReason??amendment.reason,240,'el motivo del cambio',{required:true})};
  if(!row){
   const inserted=await insertQuote(tx,storeId,user,{requestId:input.requestId,fingerprint,data,validUntil:input.validUntil});
   if(draft)await linkCaseDraft(tx,storeId,user,draft,inserted);
   return commercialDoc(inserted);
  }
  const saved=(await tx.query(
   'UPDATE deltha_quotes SET data=$1,valid_until=$2,revision=revision+1,updated_at=now() WHERE id=$3 AND store_id=$4 RETURNING *',
   [JSON.stringify(data),input.validUntil,row.id,storeId],
  )).rows[0];
  await audit(tx,user.id,'quote.updated',row.id,{storeId});
  return commercialDoc(saved);
 });
}
const quoteActions={offer:{from:['draft'],to:'offered',date:'issuedOn'},
 accept:{from:['offered'],to:'accepted',date:'acceptedOn'},reject:{from:['offered'],to:'rejected',date:'rejectedOn'},
 cancel:{from:['draft','offered','accepted'],to:'cancelled',date:'cancelledOn'}};
export async function applyQuoteState(tx,storeId,user,row,action){
 const step=quoteActions[action];
 if(!step.from.includes(row.status))fail('El estado del presupuesto ya cambió.',409);
 if(action!=='cancel'){
  await requireAccess(tx,storeId);
  if(row.valid_until<today())fail('El presupuesto venció. Prepará uno actualizado.',409);
 }
 const data={...row.data,[step.date]:today(),...(action==='accept'||action==='reject'?{decisionAt:new Date().toISOString()}:{} )};
 const {rows:[updated]}=await tx.query(
  'UPDATE deltha_quotes SET status=$1,data=$2,revision=revision+1,updated_at=now() WHERE id=$3 AND store_id=$4 RETURNING *',
  [step.to,JSON.stringify(data),row.id,storeId],
 );
 await audit(tx,user.id,'quote.'+step.to,row.id,{storeId});
 return updated;
}
export async function transitionQuote(db,storeId,user,input){
 const action=input.action;
 if(!['offer','accept','cancel'].includes(action)||!Number.isSafeInteger(input.revision))fail('Revisá la acción del presupuesto.');
 return db.transaction(async tx=>{
  await lockCommercialStore(tx,storeId);
  const row=await numberedRecord(tx,storeId,'quote',input.id,{lock:true});
  const link=await quoteCaseLink(tx,storeId,row.id);
  if(link?.customer_user_id&&action==='accept')fail('La aceptación queda a cargo del cliente desde su cuenta.',403);
  if(row.data.amendment&&action==='accept'&&input.confirmCustomerApproval!==true)
   fail('Confirmá que el cliente aceptó esta revisión del presupuesto.',409);
  const next=quoteActions[action].to;
  if(row.status===next)return commercialDoc(row);
  if(link?.retired_at)fail('Esta versión ya fue reemplazada y queda en el historial.',409);
  if(row.revision!==input.revision)fail('El presupuesto cambió. Actualizá la lista.',409);
  if(link&&action==='offer'&&row.status==='draft')await prepareCaseShare(tx,storeId,link,row,input);
  if(link&&action==='cancel'&&row.status==='accepted'&&link.work_status==='in_progress')
   fail('El trabajo ya está en curso. Conservá las condiciones acordadas.',409);
  const updated=await applyQuoteState(tx,storeId,user,row,action);
  if(link)await caseQuoteEvent(tx,storeId,user,link,updated,updated.status);
  return commercialDoc(updated);
 });
}
export async function convertQuote(db,storeId,user,input){
 if(!['paid','credit'].includes(input.mode)||!Number.isSafeInteger(input.revision))fail('Elegí cómo registrar la venta.');
 const pay={mode:input.mode,payment:input.payment,payments:input.payments,dueOn:input.dueOn};
 const fingerprint=requestFingerprint(pay);
 const credit=input.mode==='credit';
 return db.transaction(async tx=>{
  const shop=await lockCommercialStore(tx,storeId);
  const row=await numberedRecord(tx,storeId,'quote',input.id,{lock:true});
  if(row.sale_id){
   if(row.conversion_fingerprint!==fingerprint)fail('El presupuesto ya tiene una venta con otras condiciones.',409);
   const saved=(await tx.query('SELECT data FROM deltha_sales WHERE id=$1 AND store_id=$2',[row.sale_id,storeId])).rows[0];
   return {quote:commercialDoc(row),sale:saved.data,reused:true};
  }
  await requireAccess(tx,storeId);
  const link=await quoteCaseLink(tx,storeId,row.id);
  if(serviceOperationsPreview()&&(link||(await tx.query('SELECT id FROM deltha_service_cases WHERE store_id=$1 AND quote_id=$2',[storeId,row.id])).rows[0]))
   fail('Para registrar el cobro de este presupuesto, abrí la consulta y usá Cerrar trabajo.',409);
  if(link&&(link.retired_at||link.current_quote!==row.id))fail('El presupuesto fue reemplazado. Usá la versión vigente.',409);
  if(row.revision!==input.revision||row.status!=='accepted'||row.valid_until<today())fail('Confirmá que el presupuesto sigue vigente y está aceptado.',409);
  if(credit){
   if(!row.data.client.id)fail('Para abrir una cuenta corriente elegí un cliente habitual al preparar el presupuesto.');
   await fiscalCustomer(tx,storeId,row.data.client.id);
   if(!validDate(input.dueOn)||input.dueOn<today()||input.payment||input.payments)fail('Elegí un vencimiento y registrá cada cobro desde la cuenta.');
  }
  const items=row.data.items.filter(item=>!item.manual),additionalItems=row.data.items.filter(item=>item.manual);
  const productMap=new Map(shop.products.map(p=>[p.id,p]));
  for(const item of items){
   const current=productMap.get(item.productId);
   if(!current?.active||current.priceCents!==item.priceCents||current.basis!==item.basis
    ||current.baseGrams!==item.baseGrams||(current.vatId??null)!==item.vatId)fail('Cambió el catálogo de '+item.name+'. Prepará un nuevo presupuesto antes de cobrar.',409);
  }
  const issuer=await fiscalProfile(tx,storeId,'production');
  if(issuer?.vatStatus==='responsable'&&row.data.items.some(item=>item.vatId==null))fail('Hay ítems sin IVA. Prepará un presupuesto con los datos fiscales actuales.',409);
  const {catalog,sale}=calculateSale(shop,{items,customer:row.data.client.name,notes:row.data.observations,payment:input.payment,
   payments:input.payments,expectedTotalCents:row.data.totalCents},{
   quotedItems:items,priced:items.length?{items}:null,additionalItems,
   reservations:items.length?await activeReservations(tx,storeId):[],onAccount:credit,
  });
  const saleItems=new Map(sale.items.map(item=>[item.productId,item]));
  sale.items=row.data.items.map(item=>saleItems.get(item.productId));
  sale.quoteId=row.id;
  if(row.data.client.id){
   const {id,name,address,document,documentType,vatCondition}=row.data.client;
   sale.fiscalBuyer={name,address,document,documentType,vatCondition};
   sale.customerId=id;
  }else sale.fiscalBuyer={...anonymousBuyer(),name:row.data.client.name,address:row.data.client.address||'NR'};
  if(items.length)await tx.query('UPDATE deltha_stores SET data=$1,revision=revision+1 WHERE id=$2',[JSON.stringify(catalog),storeId]);
  await tx.query('INSERT INTO deltha_sales(id,store_id,request_id,fingerprint,data) VALUES($1,$2,$3,$4,$5)',[
   sale.id,storeId,randomUUID(),requestFingerprint({quote:row.id,fingerprint}),JSON.stringify(sale),
  ]);
  if(credit)await tx.query(
   'INSERT INTO deltha_sale_accounts(sale_id,store_id,customer_id,due_on,total_cents) VALUES($1,$2,$3,$4,$5)',
   [sale.id,storeId,row.data.client.id,input.dueOn,sale.totalCents],
  );
  await attachDrawer(tx,storeId,sale.id,user);
  const converted=(await tx.query(
   "UPDATE deltha_quotes SET status='converted',sale_id=$1,conversion_fingerprint=$2,revision=revision+1,updated_at=now() WHERE id=$3 AND store_id=$4 RETURNING *",
   [sale.id,fingerprint,row.id,storeId],
  )).rows[0];
  await audit(tx,user.id,'quote.converted',row.id,{storeId,saleId:sale.id,credit});
  if(link)await caseQuoteEvent(tx,storeId,user,link,converted,'converted');
  return {quote:commercialDoc(converted),sale,reused:false};
 });
}
