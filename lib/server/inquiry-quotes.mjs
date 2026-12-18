import {today} from '../shop.mjs';
import {addInquiryEvent,inquiryReplay,inquiryRow,ownInquiryRow} from './inquiry-history.mjs';
import {lockBusiness} from './business-profile.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {hash} from './security.mjs';
import {fail,uuid} from './validation.mjs';
import {serviceOperationsPreview} from './service-operation-access.mjs';
import {limitedText} from './commercial-records.mjs';

export async function quoteCaseLink(db,storeId,id){
  return (await db.query(
    'SELECT v.*,c.customer_id,c.customer_user_id,c.quote_id AS current_quote,c.status AS case_status,c.work_status,c.archived_at '+
    'FROM deltha_service_case_quotes v JOIN deltha_service_cases c ON c.store_id=v.store_id AND c.id=v.case_id WHERE v.store_id=$1 AND v.quote_id=$2',
    [storeId,id],
  )).rows[0]||null;
}

export async function latestCaseQuote(db,storeId,caseId){
  return (await db.query(
    'SELECT v.version,v.quote_id,q.status FROM deltha_service_case_quotes v JOIN deltha_quotes q ON q.store_id=v.store_id AND q.id=v.quote_id '+
    'WHERE v.store_id=$1 AND v.case_id=$2 ORDER BY v.version DESC LIMIT 1',[storeId,caseId],
  )).rows[0]||null;
}

export async function prepareCaseDraft(tx,storeId,caseId,input={}){
  const row=await inquiryRow(tx,storeId,caseId);
  if(!['open','waiting'].includes(row.status)||row.archived_at)fail('La consulta ya está cerrada.',409);
  const inProgress=row.work_status==='in_progress'||row.data.agreement;
  const operations=serviceOperationsPreview();
  if(inProgress&&!operations)fail('El trabajo tiene condiciones acordadas. Conservá el presupuesto asociado.',409);
  const current=row.quote_id?(await tx.query('SELECT status,data FROM deltha_quotes WHERE store_id=$1 AND id=$2',[storeId,row.quote_id])).rows[0]:null;
  const amendment=operations&&(inProgress||current?.status==='accepted'||current?.data.amendment)?{
    reason:limitedText(input.amendmentReason,240,'el motivo del cambio',{required:true}),
    original:row.data.agreement?.quoteId??current?.data.amendment?.original??row.quote_id??null,
  }:null;
  let latest=await latestCaseQuote(tx,storeId,row.id);
  if(latest?.status==='draft')fail('Ya hay un borrador para esta consulta. Editalo desde la lista.',409);
  if(row.quote_id){
    if(current?.status==='converted')fail('Esta consulta ya tiene una venta vinculada.',409);
    if(!latest&&current){
      await tx.query('INSERT INTO deltha_service_case_quotes(store_id,case_id,quote_id,version) VALUES($1,$2,$3,1)',
        [storeId,row.id,row.quote_id]);
      latest={version:1,quote_id:row.quote_id};
    }
  }
  return {row,version:(latest?.version||0)+1,amendment};
}

export async function linkCaseDraft(tx,storeId,user,{row,version},quote){
  await tx.query('INSERT INTO deltha_service_case_quotes(store_id,case_id,quote_id,version) VALUES($1,$2,$3,$4)',
    [storeId,row.id,quote.id,version]);
  await tx.query("UPDATE deltha_service_cases SET quote_id=coalesce(quote_id,$1),revision=revision+1,updated_at=now() WHERE id=$2 AND store_id=$3",
    [quote.id,row.id,storeId]);
  await addInquiryEvent(tx,row,user,{kind:'quote_draft',author:'business',message:'Se preparó la versión '+version+' del presupuesto.'});
}

export async function prepareCaseShare(tx,storeId,link,row,input){
  if(link.retired_at||!['open','waiting'].includes(link.case_status)||link.archived_at)
    fail('La versión no se puede compartir desde esta consulta.',409);
  if(link.work_status==='in_progress'&&(!serviceOperationsPreview()||!row.data.amendment))
    fail('Indicá el motivo del cambio sobre el trabajo en curso.',409);
  const latest=await latestCaseQuote(tx,storeId,link.case_id);
  if(latest?.quote_id!==row.id)fail('Compartí la versión más reciente de la consulta.',409);
  if(link.current_quote&&link.current_quote!==row.id){
    const {rows:[old]}=await tx.query('SELECT status FROM deltha_quotes WHERE store_id=$1 AND id=$2',[storeId,link.current_quote]);
    if(old?.status==='converted')fail('La consulta ya tiene una venta.',409);
    if(input.replaceQuoteId!==link.current_quote||input.confirmReplace!==true)
      fail('Confirmá qué presupuesto reemplazará esta versión. La nueva propuesta necesita su propia aceptación.',409,{code:'QUOTE_REPLACE',quoteId:link.current_quote});
    await tx.query('UPDATE deltha_service_case_quotes SET retired_at=now() WHERE store_id=$1 AND case_id=$2 AND quote_id=$3',
      [storeId,link.case_id,link.current_quote]);
  }
  await tx.query('UPDATE deltha_service_case_quotes SET shared_at=now() WHERE store_id=$1 AND quote_id=$2',[storeId,row.id]);
}

export async function caseQuoteEvent(tx,storeId,user,link,quote,event,{requestId=null,fingerprint=null,customer=false}={}){
  const row=await inquiryRow(tx,storeId,link.case_id);
  const title={offered:'Hay un presupuesto para tu consulta',accepted:'Presupuesto aceptado',rejected:'Presupuesto rechazado',
    cancelled:'Presupuesto cancelado',resent:'Recordatorio del presupuesto solicitado',converted:'El negocio registró la venta acordada'}[event];
  const updates=event==='offered';
  let appointmentData=updates?{...row.data,reviewed:true}:row.data;
  if(event==='accepted'&&quote.data.amendment&&row.data.agreement){
    appointmentData={...appointmentData,agreement:{quoteId:quote.id,totalCents:quote.data.totalCents,
      authorizedOn:quote.data.acceptedOn,firstQuoteId:row.data.agreement.firstQuoteId??row.data.agreement.quoteId}};
  }
  await tx.query(
    "UPDATE deltha_service_cases SET quote_id=CASE WHEN $1 THEN $2 ELSE quote_id END,status=CASE WHEN $1 AND status='waiting' THEN 'open' ELSE status END,"+
    'data=$3,revision=revision+1,updated_at=now() WHERE store_id=$4 AND id=$5',
    [updates,quote.id,JSON.stringify(appointmentData),storeId,row.id],
  );
  const shared=(event==='offered'||link.shared_at)&&!!row.customer_user_id;
  await addInquiryEvent(tx,row,user,{kind:'quote_'+event,author:customer?'customer':'business',visibility:shared?'shared':'private',
    message:title+' · versión '+link.version+(updates&&quote.data.amendment?' · Motivo del cambio: '+quote.data.amendment.reason:''),
    requestId,fingerprint,
    notification:shared&&event!=='converted'?{title,recipient:customer?'business':'customer'}:null,
    data:{quoteId:quote.id,version:link.version,status:quote.status}});
}

export async function clientQuoteRow(tx,user,caseId,quoteId){
  if(!uuid(quoteId))fail('Presupuesto no encontrado.',404);
  const row=await ownInquiryRow(tx,user,caseId);
  const link=await quoteCaseLink(tx,row.store_id,quoteId);
  if(!link||link.case_id!==row.id||!link.shared_at)fail('Presupuesto no encontrado.',404);
  return {row,link};
}

export async function answerCaseQuote(db,user,input,applyQuoteState){
  const {caseId,id,requestId,action,revision}=input;
  if(!uuid(requestId)||!['accept','reject'].includes(action)||input.confirm!==true||!Number.isSafeInteger(revision))
    fail('Confirmá la decisión del presupuesto.');
  const actorCase=await ownInquiryRow(db,user,caseId);
  const fingerprint=hash(stableJSON({caseId,id,requestId,action,revision}));
  return db.transaction(async tx=>{
    await lockBusiness(tx,actorCase.store_id);
    const {row,link}=await clientQuoteRow(tx,user,caseId,id);
    const {rows:[quote]}=await tx.query('SELECT * FROM deltha_quotes WHERE store_id=$1 AND id=$2 FOR UPDATE',[row.store_id,id]);
    if(await inquiryReplay(tx,row,user,requestId,fingerprint))return {id:quote.id,status:quote.status,version:link.version,reused:true};
    if(link.retired_at||row.quote_id!==id||row.archived_at||!['open','waiting'].includes(row.status))
      fail('Este presupuesto ya no admite una respuesta. Revisá la última versión.',409);
    if(quote.revision!==revision||quote.status!=='offered')fail('El presupuesto cambió. Volvé a consultar el detalle.',409);
    const changed=await applyQuoteState(tx,row.store_id,user,quote,action);
    await caseQuoteEvent(tx,row.store_id,user,link,changed,changed.status,{customer:true,requestId,fingerprint});
    return {id:quote.id,status:changed.status,version:link.version,reused:false};
  });
}

export async function resendCaseQuote(db,storeId,user,input){
  if(!uuid(input.requestId)||!uuid(input.id))fail('Revisá el reenvío del presupuesto.');
  const fingerprint=hash(stableJSON({id:input.id,action:'resend'}));
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);
    const link=await quoteCaseLink(tx,storeId,input.id);
    if(!link?.shared_at||!link.customer_user_id)fail('El presupuesto todavía no se compartió con una cuenta cliente.',404);
    const inquiry=await inquiryRow(tx,storeId,link.case_id);
    if(await inquiryReplay(tx,inquiry,user,input.requestId,fingerprint))return {reused:true};
    const {rows:[quote]}=await tx.query('SELECT * FROM deltha_quotes WHERE store_id=$1 AND id=$2',[storeId,input.id]);
    if(link.retired_at||inquiry.quote_id!==quote.id||!['offered','accepted'].includes(quote.status)||quote.valid_until<today())
      fail('Solo podés reenviar el presupuesto vigente de la consulta.',409);
    await caseQuoteEvent(tx,storeId,user,link,quote,'resent',{requestId:input.requestId,fingerprint});
    return {reused:false,mailQueued:!!(process.env.RESEND_API_KEY&&process.env.MAIL_FROM)};
  });
}
