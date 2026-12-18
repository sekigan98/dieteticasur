import {serviceOperationsPreview} from './service-operation-access.mjs';
import {defaultInquiryForm,inquiryStage} from '../inquiries.mjs';
import {randomUUID} from 'node:crypto';
import {activeBooking,readBookingSettings} from './booking-config.mjs';
import {captureBookingNotice,captureInquiryNotice} from './service-notice-plans.mjs';
import {addInquiryEvent} from './inquiry-history.mjs';
import {inquiryPreview} from './inquiry-config.mjs';
import {manualBookingSlot} from './booking-availability.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {attendanceAllows} from '../business-model.mjs';
import {hash} from './security.mjs';
import {audit} from './vault.mjs';
import {operationText} from './business-lifecycle.mjs';
import {serviceAccess,serviceActor,agendaModes,requireServiceRevision} from './service-catalog.mjs';
import {fiscalCustomer,saveFiscalCustomer} from './fiscal-customers.mjs';
import {fail,uuid} from './validation.mjs';

const caseStates=['open','waiting','closed','cancelled'];
const workStates=['none','pending','in_progress','completed','cancelled'];
const terminal=state=>['closed','cancelled'].includes(state);

async function serviceTerms(db,storeId,id,mode,settings,{followup=false,attendance}={}) {
  if(!uuid(id)) fail('Elegí un servicio.');
  const row=(await db.query('SELECT * FROM deltha_service_items WHERE store_id=$1 AND id=$2 AND active',[storeId,id])).rows[0];
  if(!row) fail('El servicio no está disponible en este negocio.',404);
  const {name,attendance:configured,modes,priceKind,priceCents,durationMinutes,inquiry}=row.data;
  if(!modes.includes(mode)&&!followup) fail('El servicio no ofrece esa modalidad.',409);
  const effectiveAttendance=configured==='inherit'?settings.preferences.attendance:configured;
  if(attendance&&(!attendanceAllows(effectiveAttendance,attendance)||!attendanceAllows(settings.preferences.attendance,attendance)))
    fail('La forma de atención elegida no está disponible para este servicio.',409);
  return {id,name,priceKind,priceCents,durationMinutes,attendance:effectiveAttendance,mode,...(mode==='inquiries'&&inquiry?{inquiry}:{})};
}

async function customerSnapshot(tx,storeId,id) {
  const {name,email,phone}=await fiscalCustomer(tx,storeId,id,{contacts:true});
  return {id,name,email,phone};
}

export async function createServiceCase(db,storeId,user,input) {
  const {requestId,serviceId,customerId}=input;
  const parentId=input.parentCaseId||null;
  if(!uuid(requestId)||!uuid(customerId)||!uuid(serviceId)||parentId&&!uuid(parentId)) fail('Elegí el cliente y el servicio para esta consulta.');
  const description=operationText(input.description,1500,'los detalles de la consulta',true);
  const attendance=input.attendance||null;
  const fingerprint=hash(stableJSON({serviceId,customerId,description,attendance,...(parentId?{parentId}:{})}));
  return db.transaction(async tx=>{
    const settings=await serviceAccess(tx,storeId,{resolve:true});
    const prior=(await tx.query('SELECT * FROM deltha_service_cases WHERE store_id=$1 AND request_id=$2',[storeId,requestId])).rows[0];
    if(prior) {
      if(prior.fingerprint!==fingerprint) fail('La consulta ya se guardó con otros datos.',409);
      return {record:prior};
    }
    if(!settings.enabled.includes('inquiries')) fail('La recepción de consultas está pausada o sin habilitación.',409);
    if(attendance&&!['onsite','remote'].includes(attendance)) fail('Elegí una forma de atención válida.');
    const parent=parentId&&serviceOperationsPreview()?await caseRecord(tx,storeId,parentId):null;
    if(parentId&&(!parent||parent.parent_case_id||parent.customer_id!==customerId||parent.archived_at||!['open','closed','waiting'].includes(parent.status)))
      fail('La consulta de origen no permite abrir un trabajo para este cliente.',409);
    const service=await serviceTerms(tx,storeId,serviceId,'inquiries',settings,{attendance});
    const client=await customerSnapshot(tx,storeId,customerId);
    const id=randomUUID(),data={description,attendance,service,client,...(inquiryPreview()||parent?{workflow:true}:{}),
      ...(parent?{subject:service.name+' · Trabajo vinculado',reviewed:true}:{}),
      ...((service.inquiry??defaultInquiryForm()).repair?{repair:{stage:'received',equipment:'',diagnosis:''}}:{})};
    const record=(await tx.query(
      'INSERT INTO deltha_service_cases(id,store_id,request_id,fingerprint,service_id,customer_id,data,actor_id,parent_case_id,customer_user_id,work_status) '+
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',
      [id,storeId,requestId,fingerprint,serviceId,customerId,JSON.stringify(data),user.id,parent?.id??null,parent?.customer_user_id??null,parent?'pending':'none'],
    )).rows[0];
    if(parent)await addInquiryEvent(tx,parent,user,{kind:'related_work',author:'business',data:{relatedId:id},message:'Se abrió un trabajo vinculado.'});
    else await captureInquiryNotice(tx,record,{kind:'created',eventId:id,notification:{title:'Nueva consulta',recipient:'business'}});
    await audit(tx,user.id,'services.inquiry_created',id,{storeId,serviceId,customerId,parentId});
    return {record};
  });
}

const caseSelect=`
 SELECT c.*,q.status AS quote_status,q.number AS quote_number,q.valid_until AS quote_valid_until,q.sale_id,
  p.name AS assigned_name,
  CASE WHEN s.id IS NULL THEN NULL WHEN s.data->>'status'='void' THEN 'void'
   WHEN a.sale_id IS NOT NULL AND a.collected_cents=a.total_cents THEN 'paid'
   WHEN a.collected_cents>0 THEN 'partial' WHEN a.sale_id IS NOT NULL THEN 'outstanding'
   WHEN s.data->>'status'='paid' THEN 'paid' ELSE NULL END AS payment_status
 FROM deltha_service_cases c
 LEFT JOIN deltha_service_professionals p ON p.id=c.assigned_professional_id AND p.store_id=c.store_id
 LEFT JOIN deltha_quotes q ON q.id=c.quote_id AND q.store_id=c.store_id
 LEFT JOIN deltha_sales s ON s.id=q.sale_id AND s.store_id=c.store_id
 LEFT JOIN deltha_sale_accounts a ON a.sale_id=s.id AND a.store_id=c.store_id
`;

const casePhaseSql=`CASE
 WHEN c.status IN ('closed','cancelled') THEN c.status
 WHEN c.work_status='in_progress' THEN 'working'
 WHEN c.status='waiting' THEN 'waiting'
 WHEN q.status IN ('offered','accepted','rejected') THEN q.status
 WHEN q.status='converted' THEN 'accepted'
 WHEN c.customer_user_id IS NULL OR c.data->>'reviewed'='true' THEN 'review'
 ELSE 'new' END`;

export async function listServiceCases(db,storeId,params) {
  const status=params.get('status')||'active',cursor=params.get('after')||null,q=(params.get('q')||'').trim();
  const term=/^CONS-[a-f0-9]{1,12}$/i.test(q)?q.slice(5):q;
  const from=params.get('from')||null,to=params.get('to')||null,responsible=params.get('responsible')||null;
  const createdFrom=params.get('createdFrom')||null,createdTo=params.get('createdTo')||null;
  const date=value=>value===null||/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  if(!['active','closed','all','archived','new','review','waiting','offered','accepted','rejected','working','cancelled'].includes(status)||
    cursor&&!uuid(cursor)||q.length>100||!date(from)||!date(to)||!date(createdFrom)||!date(createdTo)||from&&to&&from>to||
    createdFrom&&createdTo&&createdFrom>createdTo||responsible&&responsible!=='unassigned'&&!uuid(responsible))
    fail('Revisá los filtros de consultas.');
  const rows=(await db.query(caseSelect+`
    WHERE c.store_id=$1 AND (
      $2='archived' AND c.archived_at IS NOT NULL OR c.archived_at IS NULL AND
      ($2='all' OR $2='active' AND (c.status IN ('open','waiting') OR c.work_status IN ('pending','in_progress')) OR $2=${casePhaseSql}))
     AND ($4='' OR position(lower($4) in lower(concat(c.data->'client'->>'name',' ',c.data->'service'->>'name',' ',c.data->>'subject',' ',c.data->'client'->>'email',' ',replace(c.id::text,'-',''))))>0)
     AND ($5::date IS NULL OR (c.updated_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date >= $5)
     AND ($6::date IS NULL OR (c.updated_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date <= $6)
     AND ($7::text IS NULL OR $7='unassigned' AND c.assigned_professional_id IS NULL OR c.assigned_professional_id::text=$7)
     AND ($8::date IS NULL OR (c.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date >= $8)
     AND ($9::date IS NULL OR (c.created_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date <= $9)
     AND ($3::uuid IS NULL OR (c.updated_at,c.id)<(SELECT updated_at,id FROM deltha_service_cases WHERE store_id=$1 AND id=$3))
    ORDER BY c.updated_at DESC,c.id DESC LIMIT 31`,[storeId,status,cursor,term,from,to,responsible,createdFrom,createdTo],
  )).rows;
  return {records:rows.slice(0,30).map(row=>({...row,stage:inquiryStage(row)})),next:rows.length>30?rows[29].id:null};
}

async function caseRecord(db,storeId,id) {
  if(!uuid(id)) fail('Elegí una consulta.');
  const row=(await db.query(caseSelect+'WHERE c.store_id=$1 AND c.id=$2',[storeId,id])).rows[0];
  if(!row) fail('Consulta no encontrada.',404);
  return row;
}

export async function serviceCaseDetails(db,storeId,id) {
  const record=await caseRecord(db,storeId,id);
  const [events,bookings,versions,related]=await Promise.all([
    db.query('SELECT id,actor_id,data,created_at,visibility,kind FROM deltha_service_case_events WHERE store_id=$1 AND case_id=$2 ORDER BY created_at DESC,id DESC LIMIT 50',[storeId,id]),
    db.query('SELECT id,mode,status,starts_at,ends_at,approval_expires_at FROM deltha_service_bookings WHERE store_id=$1 AND case_id=$2 ORDER BY starts_at DESC,id DESC LIMIT 30',[storeId,id]),
    db.query('SELECT v.version,v.shared_at,v.retired_at,q.id,q.number,q.status,q.valid_until FROM deltha_service_case_quotes v JOIN deltha_quotes q ON q.store_id=v.store_id AND q.id=v.quote_id WHERE v.store_id=$1 AND v.case_id=$2 ORDER BY v.version DESC',[storeId,id]),
    serviceOperationsPreview()?db.query(`SELECT id,status,data->'service'->>'name' AS name, id=$3::uuid AS parent FROM deltha_service_cases
      WHERE store_id=$1 AND (parent_case_id=$2 OR id=$3) ORDER BY created_at,id LIMIT 51`,[storeId,id,record.parent_case_id]):{rows:[]},
  ]);
  return {record:{...record,stage:inquiryStage(record)},events:events.rows,bookings:bookings.rows,versions:versions.rows,related:related.rows};
}

export async function availableCaseQuotes(db,storeId,id) {
  const record=await caseRecord(db,storeId,id);
  const {rows}=await db.query(
    "SELECT q.id,q.number,q.status,q.valid_until,q.data->>'totalCents' AS amount FROM deltha_quotes q WHERE q.store_id=$1 AND q.data->'client'->>'id'=$2 "+
    'AND NOT EXISTS(SELECT 1 FROM deltha_service_cases c WHERE c.store_id=q.store_id AND c.quote_id=q.id AND c.id<>$3) '+
    'AND NOT EXISTS(SELECT 1 FROM deltha_service_case_quotes v WHERE v.store_id=q.store_id AND v.quote_id=q.id AND v.case_id<>$3) ORDER BY q.number DESC LIMIT 41',
    [storeId,record.customer_id,id],
  );
  return {quotes:rows.slice(0,40),more:rows.length>40};
}

export async function updateServiceCase(db,storeId,user,input) {
  return db.transaction(async tx=>{
    await serviceAccess(tx,storeId,{resolve:true});
    const row=await caseRecord(tx,storeId,input.id);
    requireServiceRevision(input,row);
    if(row.customer_user_id||row.data.workflow||row.data.repair||row.archived_at)fail('Usá las acciones del seguimiento de esta consulta.',409);
    const status=input.status??row.status,workStatus=input.workStatus??row.work_status,quoteId=input.quoteId??row.quote_id;
    if(serviceOperationsPreview()&&(status==='closed'&&status!==row.status||workStatus==='completed'&&workStatus!==row.work_status))
      fail('Usá Cerrar trabajo para registrar el resultado de la atención.',409);
    if(!caseStates.includes(status)||!workStates.includes(workStatus)||
      row.status==='cancelled'&&status!==row.status||['completed','cancelled'].includes(row.work_status)&&workStatus!==row.work_status)
      fail('Revisá el estado de la consulta o del trabajo.');
    const note=operationText(input.note??'',900,'la nota de seguimiento');
    if(status==='cancelled'&&status!==row.status&&(!note||input.confirm!==true)) fail('Confirmá la cancelación e indicá el motivo.');
    if(quoteId!==row.quote_id) {
      if(row.quote_id||!uuid(quoteId)||(await availableCaseQuotesById(tx,storeId,row.customer_id,input.id,quoteId))===false)
        fail('El presupuesto no está disponible para este cliente y consulta.',409);
    }
    if(status===row.status&&workStatus===row.work_status&&quoteId===row.quote_id&&!note) return {record:row};
    await tx.query(
      'UPDATE deltha_service_cases SET status=$1,work_status=$2,quote_id=$3,revision=revision+1,updated_at=now() WHERE store_id=$4 AND id=$5',
      [status,workStatus,quoteId,storeId,row.id],
    );
    const event={note,before:{status:row.status,workStatus:row.work_status,quoteId:row.quote_id},after:{status,workStatus,quoteId}};
    await tx.query('INSERT INTO deltha_service_case_events(id,store_id,case_id,actor_id,data) VALUES($1,$2,$3,$4,$5)',
      [randomUUID(),storeId,row.id,user.id,JSON.stringify(event)]);
    await audit(tx,user.id,'services.inquiry_updated',row.id,{storeId,before:event.before,after:event.after});
    return {record:await caseRecord(tx,storeId,row.id)};
  });
}

async function availableCaseQuotesById(tx,storeId,customerId,caseId,quoteId) {
  return !!(await tx.query(
    "SELECT id FROM deltha_quotes q WHERE store_id=$1 AND id=$2 AND q.data->'client'->>'id'=$3 AND NOT EXISTS("+
    'SELECT 1 FROM deltha_service_cases c WHERE c.store_id=$1 AND c.quote_id=q.id AND c.id<>$4)',
    [storeId,quoteId,customerId,caseId],
  )).rows.length;
}

function isoInstant(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::00(?:\.000)?)?Z$/.test(value)||!Number.isFinite(Date.parse(value)))
    fail('Elegí un día y horario válidos.');
  const result=new Date(value).toISOString();
  if(result.slice(0,16)!==value.slice(0,16)) fail('Elegí un día válido.');
  return result;
}

export async function scheduleServiceBooking(db,storeId,user,input) {
  const {requestId,mode,attendance}=input,caseId=input.caseId||null;
  const professionalId=input.professionalId||null,resourceId=input.resourceId||null;
  if(!uuid(requestId)||!agendaModes.includes(mode)||!['onsite','remote'].includes(attendance)||caseId&&mode!=='meetings')
    fail('Elegí el tipo de cita y la forma de atención.');
  const startsAt=isoInstant(input.startsAt),endsAt=isoInstant(input.endsAt);
  if(endsAt<=startsAt||Date.parse(endsAt)-Date.parse(startsAt)>7*86400000) fail('Revisá el comienzo y la duración.');
  const note=operationText(input.note??'',700,'la nota de la cita');
  let walkIn;
  if(input.walkIn!==undefined){
    if(!input.walkIn||caseId||input.customerId)fail('Elegí un cliente existente o ingresá sus datos.');
    const name=operationText(input.walkIn.name??'',100,'el nombre del cliente');
    const phone=operationText(input.walkIn.phone??'',32,'el teléfono del cliente');
    if(!name)fail('Ingresá el nombre del cliente presencial.');
    walkIn={name,phone};
  }
  const fingerprint=hash(stableJSON({mode,attendance,caseId,serviceId:input.serviceId,customerId:input.customerId,
    professionalId,resourceId,startsAt,endsAt,note,...(walkIn?{walkIn}:{})}));
  return db.transaction(async tx=>{
    const settings=await serviceAccess(tx,storeId,{resolve:true});
    const prior=(await tx.query('SELECT * FROM deltha_service_bookings WHERE store_id=$1 AND request_id=$2',[storeId,requestId])).rows[0];
    if(prior) {
      if(prior.fingerprint!==fingerprint) fail('La cita ya se guardó con otros datos.',409);
      return {booking:prior};
    }
    if(!settings.enabled.includes(mode)) fail('Esta modalidad de agenda está pausada o sin habilitación.',409);
    if(Date.parse(startsAt)<Date.now()-60000) fail('Elegí un horario futuro.');
    const origin=caseId?await caseRecord(tx,storeId,caseId):null;
    if(origin&&(terminal(origin.status)||origin.archived_at)) fail('Reabrí la consulta antes de coordinar una reunión.',409);
    if(caseId&&(await tx.query(
      "SELECT id FROM deltha_service_bookings WHERE store_id=$1 AND case_id=$2 AND "+activeBooking,[storeId,caseId],
    )).rows.length) fail('Esta consulta ya tiene una reunión confirmada.',409);
    const serviceId=origin?.service_id||input.serviceId;
    let customerId=origin?.customer_id||input.customerId;
    const service=await serviceTerms(tx,storeId,serviceId,mode,settings,{followup:!!origin,attendance});
    if(professionalId&&!settings.enabled.includes('team')) fail('Activá Trabajo en equipo antes de asignar profesionales.',409);
    const professional=professionalId?await serviceActor(tx,storeId,'professional',professionalId):null;
    const resource=resourceId?await serviceActor(tx,storeId,'resource',resourceId):null;
    const serviceRow=(await tx.query('SELECT * FROM deltha_service_items WHERE store_id=$1 AND id=$2',[storeId,serviceId])).rows[0];
    const slot=await manualBookingSlot(tx,storeId,serviceRow,professional,resource,startsAt,endsAt);
    if(walkIn){
      const {customer}=await saveFiscalCustomer(tx,storeId,user,{...walkIn,contactOnly:true},{allowContact:true,runInTransaction:tx});
      customerId=customer.id;
    }
    const client=await customerSnapshot(tx,storeId,customerId);
    const proposal=!!origin?.customer_user_id;
    const id=randomUUID(),data={source:proposal?'case_proposal':'manual',attendance,note,service,client,
      professional:slot.professional?.name||null,resource:slot.resource?.name||null,terms:slot.terms,timezone:slot.timezone};
    let deadline=null;
    if(proposal){
      if(Date.parse(startsAt)<=Date.now())fail('Elegí un horario futuro para la propuesta.',409);
      const {rules}=await readBookingSettings(tx,storeId);
      const store=(await tx.query('SELECT data FROM deltha_stores WHERE id=$1',[storeId])).rows[0].data;
      deadline=new Date(Math.min(Date.parse(startsAt),Date.now()+rules.approvalMinutes*60000)).toISOString();
      Object.assign(data,{storeName:store.name,location:attendance==='onsite'?(rules.location||store.address||''):'',
        instructions:rules.instructions,publicPrice:'Según lo acordado con el negocio',
        policy:{allowCancel:rules.allowCancel,allowReschedule:false,cancellationMinutes:rules.cancellationMinutes,approvalMinutes:rules.approvalMinutes,
          policies:rules.policies,confirmation:'approval'}});
    }
    const booking=(await tx.query(
      'INSERT INTO deltha_service_bookings(id,store_id,request_id,fingerprint,service_id,customer_id,case_id,professional_id,resource_id,mode,starts_at,ends_at,data,actor_id,occupied_from,occupied_until,status,booking_user_id,approval_expires_at) '+
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *',
      [id,storeId,requestId,fingerprint,serviceId,customerId,caseId,slot.professional?.id||null,slot.resource?.id||null,mode,startsAt,endsAt,JSON.stringify(data),user.id,
        slot.occupiedFrom,slot.occupiedUntil,proposal?'pending':'confirmed',origin?.customer_user_id||null,deadline],
    )).rows[0];
    const handled=await captureBookingNotice(tx,booking,'created');
    if(proposal){
      await tx.query('UPDATE deltha_service_cases SET revision=revision+1,updated_at=now() WHERE id=$1 AND store_id=$2',[origin.id,storeId]);
      await addInquiryEvent(tx,origin,user,{kind:'meeting_proposed',visibility:'shared',author:'business',
        message:'El negocio propuso un horario de reunión.',notification:handled?null:{title:'Tenés una propuesta de reunión',recipient:'customer'}});
    }
    await audit(tx,user.id,'services.booking_created',id,{storeId,caseId,serviceId,customerId,startsAt,endsAt});
    return {booking};
  });
}

export async function listServiceBookings(db,storeId,params) {
  const history=params.get('view')==='history',after=params.get('after')||null;
  if(after&&!uuid(after)) fail('Revisá los filtros de agenda.');
  const direction=history?'DESC':'ASC',compare=history?'<':'>';
  const {rows}=await db.query(
    "SELECT * FROM deltha_service_bookings WHERE store_id=$1 AND "+activeBooking+"=$2 "+
    'AND ($3::uuid IS NULL OR (starts_at,id)'+compare+'(SELECT starts_at,id FROM deltha_service_bookings WHERE store_id=$1 AND id=$3)) '+
    'ORDER BY starts_at '+direction+',id '+direction+' LIMIT 41',[storeId,!history,after],
  );
  return {bookings:rows.slice(0,40),next:rows.length>40?rows[39].id:null};
}

export async function resolveServiceBooking(db,storeId,user,input) {
  const {id,status}=input;
  if(!uuid(id)||!['cancelled','completed'].includes(status)||input.confirm!==true) fail('Confirmá cómo querés cerrar la cita.');
  const reason=operationText(input.reason??'',400,'el motivo de cancelación',status==='cancelled');
  return db.transaction(async tx=>{
    await serviceAccess(tx,storeId,{resolve:true});
    const row=(await tx.query('SELECT * FROM deltha_service_bookings WHERE store_id=$1 AND id=$2',[storeId,id])).rows[0];
    if(row?.booking_user_id)fail('Usá la agenda para gestionar una cita solicitada en línea.',409);
    if(row?.status===status&&row.data.closure?.reason===reason) return {booking:row};
    requireServiceRevision(input,row);
    if(status==='completed'&&serviceOperationsPreview())fail('Usá Cerrar atención para registrar el resultado del turno.',409);
    if(row.status!=='confirmed') fail('La cita ya está cerrada.',409);
    if(status==='completed'&&new Date(row.starts_at)>new Date()) fail('La cita todavía no empezó.',409);
    const data={...row.data,closure:{reason,actorId:user.id,at:new Date().toISOString()}};
    const booking=(await tx.query(
      'UPDATE deltha_service_bookings SET status=$1,data=$2,revision=revision+1,updated_at=now() WHERE store_id=$3 AND id=$4 RETURNING *',
      [status,JSON.stringify(data),storeId,id],
    )).rows[0];
    await captureBookingNotice(tx,booking,status);
    await audit(tx,user.id,'services.booking_'+status,id,{storeId,reason});
    return {booking};
  });
}
