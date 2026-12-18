import {serviceOperationsPreview} from './service-operation-access.mjs';
import {addInquiryEvent,inquiryRow} from './inquiry-history.mjs';
import {randomUUID} from 'node:crypto';
import {bookingMinute,minuteMs,zonedParts} from '../booking-time.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {access,requireAccess} from './access.mjs';
import {lockBusiness,serviceSettings} from './business-profile.mjs';
import {operationText} from './business-lifecycle.mjs';
import {bookingContact,notifyBooking,scopedBookingCustomer} from './booking-customers.mjs';
import {activeBooking,bookingModes,getPublicBookingContext,itemOffer,readBookingSettings} from './booking-config.mjs';
import {bookingSlots,dayRange,manualBookingSlot,offering,reserveExactSlot} from './booking-availability.mjs';
import {requireServiceRevision,serviceActor} from './service-catalog.mjs';
import {hash} from './security.mjs';
import {fail,uuid} from './validation.mjs';
import {audit} from './vault.mjs';

const holdMinutes=5;
const terminal=['completed','cancelled','absent'];
const transitions={
  pending:['confirmed','cancelled'],confirmed:['attending','cancelled','absent'],
  attending:['completed','cancelled'],completed:[],cancelled:[],absent:[],
};
const iso=value=>new Date(value).toISOString();
const due=row=>row.status==='pending'&&time(row.approval_expires_at)<=Date.now();
const time=value=>new Date(value).getTime();
const digest=value=>hash(stableJSON(value));
const reasonForExpiry='Venció el plazo de confirmación del negocio.';

export function bookingState(row) {
  return due(row)?'cancelled':row.status;
}

function contactPolicy(rules) {
  return {allowCancel:rules.allowCancel,allowReschedule:rules.allowReschedule,cancellationMinutes:rules.cancellationMinutes,
    confirmation:rules.confirmation,approvalMinutes:rules.approvalMinutes,policies:rules.policies};
}

function ownBooking(row){
  const invite=['confirmed','attending'].includes(row.status)?row.data.invite:null;
  return {id:row.id,revision:row.revision,mode:row.mode,status:bookingState(row),startsAt:row.starts_at,endsAt:row.ends_at,
    timezone:row.data.timezone,storeName:row.store_name||row.data.storeName,slug:row.store_slug,
    serviceId:row.service_id,serviceName:row.data.service.name,professional:row.data.professional,
    price:row.data.publicPrice,attendance:row.data.attendance,location:row.data.location,
    instructions:['confirmed','attending','completed'].includes(row.status)?row.data.instructions:'',
    invite,reason:due(row)?(row.data.source==='case_proposal'?'Venció el plazo para responder a la propuesta.':reasonForExpiry):row.data.closure?.reason||'',policy:row.data.policy,
    approvalExpiresAt:row.approval_expires_at,caseProposal:row.data.source==='case_proposal'};
}

function assertChangeAllowed(row,action) {
  const policy=row.data.policy||{},can=action==='cancel'?policy.allowCancel:policy.allowReschedule;
  if(!can||!['confirmed','pending'].includes(row.status)||due(row))
    fail('Esta cita requiere coordinar el cambio con el negocio.',409);
  if(time(row.starts_at)-Date.now()<policy.cancellationMinutes*minuteMs)
    fail('Terminó el plazo para cambiar esta cita en línea. Contactá al negocio.',409);
}

async function requirePublic(tx,slug){
  const context=await getPublicBookingContext(tx,slug);
  if(!context)fail('La agenda pública está pausada o ya no está disponible.',404);
  return context;
}

async function publicStoreLock(tx,slug) {
  const {rows:[stub]}=await tx.query('SELECT id FROM deltha_stores WHERE slug=$1',[slug]);
  if(!stub)fail('La agenda pública está pausada o ya no está disponible.',404);
  return lockBusiness(tx,stub.id);
}

export async function publicSlots(db,slug,input){
  const context=await requirePublic(db,slug);
  if(input.choicesOnly){
    const selected=await offering(db,context,input);
    return {professionals:selected.professionals,terms:selected.view};
  }
  return bookingSlots(db,context,input);
}

function selection(input){
  const {serviceId,mode,attendance}=input,startsAt=bookingMinute(input.startsAt),professionalId=input.professionalId||null;
  if(!uuid(serviceId)||!bookingModes.includes(mode)||!['onsite','remote'].includes(attendance)||!startsAt||
    professionalId&&!uuid(professionalId))fail('Revisá el servicio, el horario y la atención elegida.');
  return {serviceId,mode,attendance,professionalId,startsAt};
}

export async function holdBooking(db,user,input){
  if(!uuid(input.requestId))fail('Volvé a elegir el horario.');
  const wanted=selection(input),fingerprint=digest({wanted,version:input.version});
  return db.transaction(async tx=>{
    const store=await publicStoreLock(tx,input.slug);
    const {rows:[prior]}=await tx.query('SELECT * FROM deltha_booking_holds WHERE store_id=$1 AND user_id=$2 AND request_id=$3',
      [store.id,user.id,input.requestId]);
    if(prior){
      if(prior.fingerprint!==fingerprint)fail('Ese intento tiene otro horario. Volvé a elegir.',409);
      if(prior.booking_id||!prior.released_at&&time(prior.expires_at)>Date.now())
        return {id:prior.id,expiresAt:prior.expires_at,bookingId:prior.booking_id};
      fail('El horario temporal venció. Volvé a elegir.',409,{code:'HOLD_EXPIRED'});
    }
    const context=await requirePublic(tx,input.slug);
    const next=await reserveExactSlot(tx,context,wanted,{exceptHolder:user.id});
    if(input.version!==next.offer.view.version)fail('Cambiaron las condiciones del servicio. Revisalas y elegí otra vez.',409,{code:'BOOKING_TERMS_CHANGED'});
    await tx.query('UPDATE deltha_booking_holds SET released_at=now() WHERE store_id=$1 AND user_id=$2 AND booking_id IS NULL AND released_at IS NULL AND expires_at>now()',[store.id,user.id]);
    const id=randomUUID(),expiresAt=iso(Math.min(Date.now()+holdMinutes*minuteMs,time(next.occupiedFrom)));
    const data={wanted,version:input.version};
    await tx.query(
      'INSERT INTO deltha_booking_holds(id,store_id,user_id,request_id,fingerprint,professional_id,resource_id,occupied_from,occupied_until,expires_at,data) '+
      'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [id,store.id,user.id,input.requestId,fingerprint,next.professional?.id||null,next.resource?.id||null,next.occupiedFrom,next.occupiedUntil,expiresAt,JSON.stringify(data)],
    );
    return {id,expiresAt,bookingId:null,professional:next.professional?.name||null};
  });
}

async function writeBooking(tx,store,actor,slot,draft){
  const values=[randomUUID(),store.id,draft.requestId,draft.fingerprint,draft.serviceId,draft.customerId,
    null,slot.professional?.id||null,slot.resource?.id||null,draft.mode,slot.startsAt,slot.endsAt,
    JSON.stringify(draft.data),actor.id,draft.status,draft.accountId,slot.occupiedFrom,slot.occupiedUntil,draft.deadline];
  const {rows:[row]}=await tx.query(
    'INSERT INTO deltha_service_bookings(id,store_id,request_id,fingerprint,service_id,customer_id,case_id,professional_id,resource_id,mode,'+
    'starts_at,ends_at,data,actor_id,status,booking_user_id,occupied_from,occupied_until,approval_expires_at) '+
    'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *',values,
  );
  await audit(tx,actor.id,'bookings.created',row.id,{storeId:store.id,mode:row.mode,status:row.status,source:'client'});
  return row;
}

export async function confirmBooking(db,user,input){
  if(!uuid(input.holdId)||!uuid(input.requestId)||input.acceptPolicies!==true)
    fail('Revisá los datos y aceptá las condiciones de la cita.');
  const contact=bookingContact(input),fingerprint=digest({holdId:input.holdId,contact});
  return db.transaction(async tx=>{
    const store=await publicStoreLock(tx,input.slug);
    const {rows:[hold]}=await tx.query('SELECT * FROM deltha_booking_holds WHERE store_id=$1 AND user_id=$2 AND id=$3',[store.id,user.id,input.holdId]);
    if(!hold)fail('Horario temporal no encontrado.',404);
    if(hold.booking_id){
      const row=await clientBookingRow(tx,user.id,hold.booking_id,store.id);
      if(row.fingerprint!==fingerprint)fail('La reserva ya quedó guardada con otros datos.',409);
      return {booking:ownBooking(row),replay:true};
    }
    if(hold.released_at||time(hold.expires_at)<=Date.now())fail('El horario temporal venció. Volvé a elegir.',409,{code:'HOLD_EXPIRED'});
    const context=await requirePublic(tx,input.slug);
    const wanted=hold.data.wanted,{rules}=context.configuration;
    const slot=await reserveExactSlot(tx,context,{...wanted,professionalId:hold.professional_id},{exceptHold:hold.id,exceptHolder:user.id});
    if((slot.professional?.id||null)!==hold.professional_id||(slot.resource?.id||null)!==hold.resource_id||hold.data.version!==slot.offer.view.version)
      fail('Cambiaron las condiciones del servicio. Volvé a revisar el horario.',409,{code:'BOOKING_TERMS_CHANGED'});
    if((await tx.query('SELECT id FROM deltha_service_bookings WHERE store_id=$1 AND request_id=$2',[store.id,input.requestId])).rows.length)
      fail('Ese intento ya se usó para otra reserva.',409);
    const customer=await scopedBookingCustomer(tx,store.id,user,contact);
    const status=rules.confirmation==='approval'?'pending':'confirmed';
    const deadline=status==='pending'?iso(Math.min(time(slot.startsAt),Date.now()+rules.approvalMinutes*minuteMs)):null;
    const item=slot.offer.row;
    const data={source:'client',client:customer,storeName:store.data.name,service:{id:item.id,name:item.data.name,
      priceKind:item.data.priceKind,priceCents:item.data.priceCents,durationMinutes:item.data.durationMinutes,mode:wanted.mode},
      publicPrice:slot.offer.view.price,terms:slot.terms,timezone:slot.timezone,attendance:wanted.attendance,policy:contactPolicy(rules),
      professional:slot.professional?.name||null,resource:slot.resource?.name||null,
      location:wanted.attendance==='onsite'?(rules.location||store.data.address||''):'',instructions:rules.instructions,
    };
    const row=await writeBooking(tx,store,user,slot,{...wanted,requestId:input.requestId,fingerprint,customerId:customer.id,
      status,accountId:user.id,deadline,data});
    await tx.query('UPDATE deltha_booking_holds SET booking_id=$1 WHERE store_id=$2 AND id=$3',[row.id,store.id,hold.id]);
    await notifyBooking(tx,row,'created',user.email);
    return {booking:ownBooking({...row,store_slug:store.slug})};
  });
}

async function clientBookingRow(db,userId,id,storeId=null){
  if(!uuid(id))fail('Cita no encontrada.',404);
  const {rows:[row]}=await db.query(
    "SELECT b.*,s.slug AS store_slug,s.data->>'name' AS store_name FROM deltha_service_bookings b JOIN deltha_stores s ON s.id=b.store_id "+
    'WHERE b.booking_user_id=$1 AND b.id=$2 AND ($3::uuid IS NULL OR b.store_id=$3)',[userId,id,storeId],
  );
  if(!row)fail('Cita no encontrada.',404);
  return row;
}

export async function myBookings(db,user,params){
  const id=params.get('id'),after=params.get('after');
  if(id)return {booking:ownBooking(await clientBookingRow(db,user.id,id))};
  if(after&&!uuid(after))fail('Revisá la página de turnos.');
  const {rows}=await db.query(
    "SELECT b.*,s.slug AS store_slug,s.data->>'name' AS store_name FROM deltha_service_bookings b JOIN deltha_stores s ON s.id=b.store_id "+
    "WHERE b.booking_user_id=$1 AND ($2::uuid IS NULL OR (b.starts_at,b.id)<(SELECT starts_at,id FROM deltha_service_bookings WHERE id=$2 AND booking_user_id=$1)) "+
    'ORDER BY b.starts_at DESC,b.id DESC LIMIT 41',[user.id,after||null],
  );
  return {bookings:rows.slice(0,40).map(ownBooking),next:rows.length>40?rows[39].id:null};
}

export async function myBookingSlots(db,user,input){
  const old=await clientBookingRow(db,user.id,input.id);
  assertChangeAllowed(old,'reschedule');
  const context=await requirePublic(db,old.store_slug);
  return bookingSlots(db,context,{...input,serviceId:old.service_id,mode:old.mode,attendance:old.data.attendance},
    {original:old,exceptHolder:user.id});
}

function validPrivateInvite(input){
  const value=operationText(input??'',500,'el enlace de reunión');
  if(!value)return '';
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password)throw Error();
  }catch{fail('Ingresá un enlace HTTPS válido para la reunión.');}
  return value;
}

function validateTransition(row,next,actor) {
  if(due(row))fail('Venció el plazo de confirmación de esta solicitud.',409);
  const steps=transitions[row.status];
  const legacyComplete=!row.booking_user_id&&!row.data.terms&&row.status==='confirmed'&&next==='completed';
  if(!steps?.includes(next)&&!legacyComplete)fail('La cita no admite ese cambio de estado.',409);
  const proposal=row.data.source==='case_proposal'&&row.status==='pending';
  if(actor==='client'&&next!=='cancelled'&&!(proposal&&next==='confirmed'))fail('Esta acción está a cargo del negocio.',403);
  if(actor==='owner'&&proposal&&next==='confirmed')fail('La propuesta debe confirmarla el cliente.',403);
  if(next==='confirmed'&&time(row.starts_at)<=Date.now())fail('El horario ya pasó.',409);
  if(['attending','completed'].includes(next)&&time(row.starts_at)>Date.now())fail('La cita todavía no empezó.',409);
  if(next==='absent'&&time(row.ends_at)>Date.now())fail('Podés marcar la ausencia después del horario acordado.',409);
}

async function shiftAppointment(tx,store,row,actor,input){
  if(!['confirmed','pending'].includes(row.status)||due(row)||time(row.starts_at)<=Date.now())
    fail('Solo podés reprogramar citas futuras pendientes o confirmadas.',409);
  const startsAt=bookingMinute(input.startsAt);
  if(!startsAt)fail('Elegí un nuevo horario.');
  if(actor==='client'){
    assertChangeAllowed(row,'reschedule');
    const context=await requirePublic(tx,store.slug);
    const terms=row.data.terms;
    const offer=await offering(tx,context,{serviceId:row.service_id,mode:row.mode,attendance:row.data.attendance,professionalId:input.professionalId});
    return reserveExactSlot(tx,context,{startsAt},{exceptBooking:row.id,scheduled:{offer,terms},exceptHolder:row.booking_user_id});
  }
  await requireAccess(tx,store.id);
  const keys=await serviceSettings(tx,store.id);
  if(!keys.enabled.includes(row.mode))fail('Activá la modalidad antes de buscar otro horario.',409);
  const {rows:[service]}=await tx.query('SELECT * FROM deltha_service_items WHERE store_id=$1 AND id=$2 AND active',[store.id,row.service_id]);
  if(!service)fail('El servicio está archivado. Conservá la cita original o cancelala con aviso.',409);
  const pId=input.professionalId===undefined?row.professional_id:input.professionalId||null;
  if(pId&&!keys.enabled.includes('team'))fail('El negocio tiene pausada la asignación a profesionales.',409);
  const professional=pId?await serviceActor(tx,store.id,'professional',pId):null;
  const rId=service.data.booking?.resourceId||row.resource_id;
  const resource=rId?await serviceActor(tx,store.id,'resource',rId):null;
  const endsAt=iso(time(startsAt)+(time(row.ends_at)-time(row.starts_at)));
  return manualBookingSlot(tx,store.id,service,professional,resource,startsAt,endsAt,{exceptBooking:row.id,terms:row.data.terms});
}

export async function changeBooking(db,user,input,{storeId=null}={}){
  const {id,action,requestId}=input,actor=storeId?'owner':'client';
  if(!uuid(id)||!uuid(requestId)||!['status','reschedule','instructions'].includes(action)||input.confirm!==true)
    fail('Confirmá la acción para actualizar la cita.');
  if(actor==='client'&&action==='instructions')fail('Esta acción está a cargo del negocio.',403);
  const reason=operationText(input.reason??'',400,'el motivo',actor==='owner'&&(input.status==='cancelled'||action==='reschedule'));
  const note=action==='instructions'?operationText(input.instructions??'',1200,'las instrucciones'):null;
  const invite=action==='instructions'?validPrivateInvite(input.invite):null;
  const stored=storeId|| (await clientBookingRow(db,user.id,id)).store_id;
  const fingerprint=digest({id,action,status:input.status,startsAt:input.startsAt,professionalId:input.professionalId,reason,note,invite});
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,stored);
    const prior=(await tx.query('SELECT fingerprint FROM deltha_booking_events WHERE store_id=$1 AND actor_id=$2 AND request_id=$3',[stored,user.id,requestId])).rows[0];
    const row=actor==='client'?await clientBookingRow(tx,user.id,id,stored):(await tx.query('SELECT * FROM deltha_service_bookings WHERE store_id=$1 AND id=$2',[stored,id])).rows[0];
    if(!row)fail('Cita no encontrada.',404);
    if(prior){
      if(prior.fingerprint!==fingerprint)fail('Ese intento ya se usó para otro cambio.',409);
      return {booking:actor==='client'?ownBooking(row):row,replay:true};
    }
    requireServiceRevision(input,row);
    if(actor==='owner'&&serviceOperationsPreview()&&action==='status'&&input.status==='completed')
      fail('Usá Cerrar atención para registrar el resultado del turno.',409);
    let status=row.status,deadline=row.approval_expires_at;
    const data={...row.data};
    let slot={startsAt:row.starts_at,endsAt:row.ends_at,occupiedFrom:row.occupied_from,occupiedUntil:row.occupied_until,
      professional:row.professional_id?{id:row.professional_id}:null,resource:row.resource_id?{id:row.resource_id}:null};
    if(action==='reschedule'){
      if(row.data.source==='case_proposal'&&row.status==='confirmed')
        fail('Coordiná la cancelación de la reunión y enviá otra propuesta para que el cliente pueda confirmarla.',409);
      slot=await shiftAppointment(tx,store,row,actor,input);
      data.professional=slot.professional?.name||null;data.resource=slot.resource?.name||null;
      data.timezone=slot.timezone;data.terms=slot.terms;
      if(status==='pending')deadline=iso(Math.min(time(slot.startsAt),time(deadline)));
    }
    if(action==='status'){
      status=input.status;
      validateTransition(row,status,actor);
      if(actor==='client'&&status==='cancelled'&&!(row.data.source==='case_proposal'&&row.status==='pending'))assertChangeAllowed(row,'cancel');
      if(status==='confirmed')await requireAccess(tx,stored);
      if(terminal.includes(status))data.closure={reason,at:iso(Date.now()),actor};
      if(status!=='pending')deadline=null;
    }
    if(action==='instructions'){
      if(terminal.includes(bookingState(row)))fail('La cita ya está cerrada.',409);
      if(invite&&data.attendance!=='remote')fail('El enlace privado se usa en citas remotas.');
      data.instructions=note;data.invite=invite;
    }
    const {rows:[saved]}=await tx.query(
      'UPDATE deltha_service_bookings SET status=$1,data=$2,starts_at=$3,ends_at=$4,occupied_from=$5,occupied_until=$6,'+
      'professional_id=$7,resource_id=$8,approval_expires_at=$9,revision=revision+1,updated_at=now() WHERE store_id=$10 AND id=$11 RETURNING *',
      [status,JSON.stringify(data),slot.startsAt,slot.endsAt,slot.occupiedFrom,slot.occupiedUntil,slot.professional?.id||null,slot.resource?.id||null,deadline,stored,id],
    );
    const details={reason,before:{status:row.status,startsAt:row.starts_at,endsAt:row.ends_at,professionalId:row.professional_id,resourceId:row.resource_id},
      after:{status,startsAt:saved.starts_at,endsAt:saved.ends_at,professionalId:saved.professional_id,resourceId:saved.resource_id}};
    await tx.query('INSERT INTO deltha_booking_events(id,store_id,booking_id,actor_id,request_id,fingerprint,action,data) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [randomUUID(),stored,id,user.id,requestId,fingerprint,action,JSON.stringify(details)]);
    await audit(tx,user.id,'bookings.'+action,id,{storeId:stored,status,previous:row.status});
    if(saved.case_id&&saved.data.source==='case_proposal'&&action!=='instructions'){
      const inquiry=await inquiryRow(tx,stored,saved.case_id);
      const message=action==='reschedule'?'Se actualizó el horario propuesto.':
        status==='confirmed'?'La reunión quedó confirmada.':status==='cancelled'?'La reunión fue cancelada.':
        status==='completed'?'La reunión terminó.':status==='absent'?'Se registró una ausencia.':'La atención comenzó.';
      await tx.query('UPDATE deltha_service_cases SET revision=revision+1,updated_at=now() WHERE id=$1 AND store_id=$2',[inquiry.id,stored]);
      await addInquiryEvent(tx,inquiry,user,{kind:'meeting_updated',visibility:'shared',author:actor==='owner'?'business':'customer',message});
    }
    if(action!=='instructions'||['confirmed','attending'].includes(saved.status)){
      const email=saved.booking_user_id?(await tx.query('SELECT email FROM deltha_users WHERE id=$1 AND verified',[saved.booking_user_id])).rows[0]?.email:null;
      await notifyBooking(tx,saved,action==='status'?saved.status:action,email);
    }
    return {booking:actor==='client'?ownBooking({...saved,store_slug:store.slug}):saved};
  });
}

export async function agendaRange(db,storeId,params) {
  const {rules}=await readBookingSettings(db,storeId),zone=rules.timezone;
  const from=params.get('from')||zonedParts(Date.now(),zone).date,to=params.get('to')||from;
  const [a,b]=dayRange(from,to,zone),professional=params.get('professional')||null,after=params.get('after')||null;
  if(professional&&professional!=='owner'&&!uuid(professional)||after&&!uuid(after))fail('Revisá los filtros de agenda.');
  const {rows}=await db.query(
    'SELECT * FROM deltha_service_bookings WHERE store_id=$1 AND starts_at<$3 AND ends_at>$2 '+
    "AND ($4::text IS NULL OR $4='owner' AND professional_id IS NULL OR professional_id::text=$4) "+
    'AND ($5::uuid IS NULL OR (starts_at,id)>(SELECT starts_at,id FROM deltha_service_bookings WHERE store_id=$1 AND id=$5)) '+
    'ORDER BY starts_at,id LIMIT 101',[storeId,a,b,professional,after],
  );
  return {bookings:rows.slice(0,100).map(row=>({...row,status:bookingState(row),expired:due(row)})),
    next:rows.length>100?rows[99].id:null,timezone:zone};
}
