import {validatedInquiryForm} from './inquiry-config.mjs';
import {activeBooking,bookingFields} from './booking-config.mjs';
import {randomUUID} from 'node:crypto';
import {serviceModes,priceOptions,attendanceOptions} from '../business-model.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {lockBusiness,serviceSettings} from './business-profile.mjs';
import {operationText} from './business-lifecycle.mjs';
import {requireAccess} from './access.mjs';
import {audit} from './vault.mjs';
import {fail,uuid} from './validation.mjs';

export const serviceModeIds=serviceModes.map(({id})=>id);
export const agendaModes=['appointments','meetings'];
const catalogTables={professional:'deltha_service_professionals',resource:'deltha_service_resources'};
const includesActive=(settings,key)=>settings.enabled.includes(key);

export async function serviceAccess(tx,storeId,{mode,resolve=false}={}) {
  await lockBusiness(tx,storeId);
  await requireAccess(tx,storeId);
  const settings=await serviceSettings(tx,storeId);
  if(!settings.registered||!resolve&&(!settings.preview||!settings.granted.length))
    fail('Servicios requiere una habilitación de Deltha para este negocio.',403);
  if(mode&&!includesActive(settings,mode)) fail('La función está pausada o todavía no está habilitada.',409);
  return settings;
}

export function requireServiceRevision(input,row) {
  if(!row||input.revision!==row.revision) fail('El registro cambió. Actualizá antes de guardar.',409,{code:'SERVICE_REVISION'});
}

function allowedModes(value,label) {
  if(!Array.isArray(value)||value.some(mode=>!serviceModeIds.includes(mode))||new Set(value).size!==value.length) fail('Revisá '+label+'.');
  return serviceModeIds.filter(mode=>value.includes(mode));
}

export function serviceItemView(row) {
  return {id:row.id,active:row.active,revision:row.revision,...row.data};
}

export async function listServiceItems(db,storeId,params) {
  const after=params.get('after')||null,q=(params.get('q')||'').trim();
  if(after&&!uuid(after)||q.length>100) fail('Revisá los filtros de servicios.');
  const rows=(await db.query(
    "SELECT * FROM deltha_service_items WHERE store_id=$1 AND ($3=false OR active) "+
    "AND ($4='' OR position(lower($4) in lower(data->>'name'))>0) "+
    'AND ($2::uuid IS NULL OR (created_at,id)<(SELECT created_at,id FROM deltha_service_items WHERE store_id=$1 AND id=$2)) '+
    'ORDER BY created_at DESC,id DESC LIMIT 41',[storeId,after,params.get('active')==='1',q],
  )).rows;
  return {items:rows.slice(0,40).map(serviceItemView),next:rows.length>40?rows[39].id:null};
}

async function bookingDefinition(tx,storeId,input){
  const {prepMinutes,cleanupMinutes,professionalIds,resourceId,image}={...bookingFields(),...input};
  if(!Number.isSafeInteger(prepMinutes)||!Number.isSafeInteger(cleanupMinutes)||prepMinutes<0||cleanupMinutes<0||
    prepMinutes>720||cleanupMinutes>720||!Array.isArray(professionalIds)||professionalIds.some(id=>!uuid(id))||
    new Set(professionalIds).size!==professionalIds.length||resourceId!==null&&!uuid(resourceId))
    fail('Revisá los tiempos y asignaciones para reservar este servicio.');
  if(professionalIds.length&&(await tx.query(
    'SELECT id FROM deltha_service_professionals WHERE store_id=$1 AND id=ANY($2::uuid[])',[storeId,professionalIds],
  )).rows.length!==professionalIds.length)fail('Elegí profesionales de este negocio.',404);
  if(resourceId&&!(await tx.query('SELECT id FROM deltha_service_resources WHERE store_id=$1 AND id=$2',[storeId,resourceId])).rows.length)
    fail('Elegí un recurso de este negocio.',404);
  if(typeof image!=='string'||image&&(!image.startsWith('/api/media/')||!uuid(image.slice(11))||
    !(await tx.query('SELECT id FROM deltha_media WHERE store_id=$1 AND id=$2',[storeId,image.slice(11)])).rows.length))
    fail('Elegí una imagen de este negocio.',404);
  return {prepMinutes,cleanupMinutes,professionalIds,resourceId,image};
}

function serviceDefinition(input,settings,previous) {
  const name=operationText(input.name,100,'el nombre del servicio',true);
  const description=operationText(input.description??'',700,'la descripción');
  const modes=allowedModes(input.modes,'las formas de atención');
  const publicModes=allowedModes(input.publicModes,'las formas públicas de atención');
  if(!modes.length) fail('Elegí al menos una modalidad para el servicio.');
  if(modes.some(key=>!includesActive(settings,key)&&!previous?.modes.includes(key)))
    fail('Primero activá esa modalidad en el negocio.',403);
  if(publicModes.some(key=>!modes.includes(key)||!settings.preferences.publicModes.includes(key)&&!previous?.publicModes.includes(key)))
    fail('Elegí una modalidad pública autorizada por las preferencias del negocio.');
  const {attendance,priceKind,priceCents,durationMinutes,showPrice}=input;
  if(attendance!=='inherit'&&!attendanceOptions.some(([key])=>key===attendance)||typeof showPrice!=='boolean')
    fail('Revisá la forma de atención y visibilidad asociadas al servicio.');
  if(!priceOptions.some(([key])=>key===priceKind)||
    (priceKind==='consult'||priceKind==='free'?priceCents!==null:!Number.isSafeInteger(priceCents)||priceCents<1||priceCents>1e10))
    fail('Ingresá un precio positivo para Fijo o Estimado. Usá Gratuito para ofrecerlo sin cargo.');
  if(durationMinutes!==null&&(!Number.isInteger(durationMinutes)||durationMinutes<1||durationMinutes>10080))
    fail('Ingresá una duración válida en minutos.');
  if(durationMinutes===null&&publicModes.some(mode=>agendaModes.includes(mode)))
    fail('Indicá cuánto dura un turno o reunión que pensás mostrar al público.');
  return {name,description,modes,publicModes,attendance,priceKind,priceCents,durationMinutes,showPrice};
}

async function itemCommitments(tx,storeId,id) {
  return (await tx.query(
    "SELECT (SELECT count(*)::int FROM deltha_service_bookings WHERE store_id=$1 AND service_id=$2 AND ends_at>now() AND " + activeBooking + ") AS bookings, "+
    "(SELECT count(*)::int FROM deltha_service_cases WHERE store_id=$1 AND service_id=$2 AND (status IN ('open','waiting') OR work_status IN ('pending','in_progress'))) AS cases",
    [storeId,id],
  )).rows[0];
}

export async function saveServiceItem(db,storeId,user,input,{runInTransaction}={}) {
  if(input.id!==undefined&&!uuid(input.id)||typeof input.active!=='boolean') fail('Revisá la ficha de servicio.');
  const save=async tx=>{
    const settings=await serviceAccess(tx,storeId);
    const existing=input.id?(await tx.query('SELECT * FROM deltha_service_items WHERE store_id=$1 AND id=$2',[storeId,input.id])).rows[0]:null;
    if(input.id) requireServiceRevision(input,existing);
    if(!existing&&!serviceModeIds.some(key=>includesActive(settings,key))) fail('Activá una función de atención antes de cargar servicios.',409);
    const data=serviceDefinition(input,settings,existing?.data);
    const booking=input.booking??existing?.data.booking;
    if(booking!==undefined)data.booking=await bookingDefinition(tx,storeId,booking);
    const inquiry=input.inquiry??existing?.data.inquiry;
    if(inquiry!==undefined)data.inquiry=validatedInquiryForm(inquiry);
    if(existing&&(existing.active!==input.active||stableJSON(existing.data)!==stableJSON(data))) {
      const impact=await itemCommitments(tx,storeId,existing.id);
      if((impact.bookings||impact.cases)&&input.confirmImpact!==true) fail(
        'Este servicio tiene turnos, reuniones o consultas en curso. Confirmá que se conservarán con los datos originales.',
        409,{code:'SERVICE_DEPENDENCIES',impact},
      );
    }
    const row=existing?(await tx.query(
      'UPDATE deltha_service_items SET data=$1,active=$2,revision=revision+1,updated_at=now() WHERE store_id=$3 AND id=$4 RETURNING *',
      [JSON.stringify(data),input.active,storeId,existing.id],
    )).rows[0]:(await tx.query(
      'INSERT INTO deltha_service_items(id,store_id,data,active) VALUES($1,$2,$3,$4) RETURNING *',
      [randomUUID(),storeId,JSON.stringify(data),input.active],
    )).rows[0];
    await audit(tx,user.id,input.active?'services.item_saved':'services.item_archived',row.id,{storeId,revision:row.revision});
    return {item:serviceItemView(row)};
  };
  return runInTransaction?save(runInTransaction):db.transaction(save);
}

export async function serviceActorList(db,storeId,params) {
  const kind=params.get('kind'),table=catalogTables[kind];
  const cursor=params.get('after')||null,q=(params.get('q')||'').trim();
  if(!Object.hasOwn(catalogTables,kind)||cursor&&!uuid(cursor)||q.length>100) fail('Revisá qué recursos querés consultar.');
  const rows=(await db.query(
    'SELECT * FROM '+table+" WHERE store_id=$1 AND ($2='' OR position(lower($2) in lower(name))>0) AND ($5=false OR active) "+
    'AND ($3::uuid IS NULL OR (lower(name),id)>(SELECT lower(name),id FROM '+table+' WHERE store_id=$1 AND id=$3)) '+
    'ORDER BY lower(name),id LIMIT $4',[storeId,q,cursor,41,params.get('active')==='1'],
  )).rows;
  return {records:rows.slice(0,40),next:rows.length>40?rows[39].id:null};
}

export async function serviceActor(db,storeId,kind,id) {
  if(!uuid(id)) fail('Elegí una persona o recurso válido.');
  const row=(await db.query('SELECT * FROM '+catalogTables[kind]+' WHERE store_id=$1 AND id=$2 AND active',[storeId,id])).rows[0];
  if(!row) fail('La persona o el recurso no está disponible en este negocio.',404);
  if(row.member_id&&!(await db.query(
    'SELECT owner_id FROM deltha_stores WHERE id=$1 AND owner_id=$2 UNION ALL SELECT user_id FROM deltha_members WHERE store_id=$1 AND user_id=$2 AND active',
    [storeId,row.member_id],
  )).rows.length) fail('El acceso de la persona vinculada está desactivado.',409);
  return row;
}

export async function saveServiceActor(db,storeId,user,input) {
  const {kind,id}=input,table=catalogTables[kind];
  if(!Object.hasOwn(catalogTables,kind)||id!==undefined&&!uuid(id)||typeof input.active!=='boolean') fail('Revisá la ficha.');
  return db.transaction(async tx=>{
    const settings=await serviceAccess(tx,storeId);
    if((!id||input.active)&&(kind==='professional'?!includesActive(settings,'team'):!agendaModes.some(mode=>includesActive(settings,mode))))
      fail('Activá Equipo o Agenda antes de sumar una persona o recurso.',409);
    const name=operationText(input.name,100,'el nombre',true);
    const link=kind==='professional'?(input.memberId||null):input.resourceKind;
    if(kind==='resource'&&input.capacity!==undefined&&(!Number.isSafeInteger(input.capacity)||input.capacity<1||input.capacity>2147483647))
      fail('Ingresá cuántas citas simultáneas admite el recurso.');
    if(kind==='resource'&&!['room','equipment','other'].includes(link)) fail('Elegí el tipo de recurso.');
    if(link&&kind==='professional') {
      if(!uuid(link)||!(await tx.query(
        'SELECT owner_id FROM deltha_stores WHERE id=$1 AND owner_id=$2 UNION ALL SELECT user_id FROM deltha_members WHERE store_id=$1 AND user_id=$2 AND active',
        [storeId,link],
      )).rows.length) fail('Elegí una cuenta activa de tu equipo.',404);
    }
    const column=kind==='professional'?'member_id':'kind';
    if(id) {
      const prior=(await tx.query('SELECT * FROM '+table+' WHERE store_id=$1 AND id=$2',[storeId,id])).rows[0];
      requireServiceRevision(input,prior);
      if(prior.active&&!input.active||prior[column]!==link||kind==='resource'&&input.capacity!==undefined&&input.capacity<prior.capacity) {
        const bookColumn=kind==='professional'?'professional_id':'resource_id';
        const impact=(await tx.query(
          "SELECT count(*)::int AS bookings FROM deltha_service_bookings WHERE store_id=$1 AND "+bookColumn+"=$2 AND ends_at>now() AND "+activeBooking,
          [storeId,id],
        )).rows[0];
        if(impact.bookings&&kind==='professional'&&prior.member_id!==link)
          fail('Reprogramá o cancelá las citas activas antes de vincular esta ficha con otra cuenta.',409,{code:'BOOKING_ACTOR_LINK',impact});
        if(impact.bookings&&input.confirmImpact!==true) fail('Hay citas confirmadas. Los compromisos conservarán la asignación original.',409,{code:'SERVICE_DEPENDENCIES',impact});
      }
    }
    let result;
    try {
      result=id?await tx.query(
        'UPDATE '+table+' SET name=$1,'+column+'=$2,active=$3,revision=revision+1 WHERE store_id=$4 AND id=$5 RETURNING *',
        [name,link,input.active,storeId,id],
      ):await tx.query(
        'INSERT INTO '+table+'(id,store_id,name,'+column+',active) VALUES($1,$2,$3,$4,$5) RETURNING *',
        [randomUUID(),storeId,name,link,input.active],
      );
    }catch(error){if(error.code==='23505')fail('Ese integrante ya está vinculado a un profesional de este negocio.',409);throw error;}
    let record=result.rows[0];
    if(kind==='resource'&&input.capacity!==undefined&&record.capacity!==input.capacity)record=(await tx.query(
      'UPDATE deltha_service_resources SET capacity=$1 WHERE id=$2 AND store_id=$3 RETURNING *',[input.capacity,record.id,storeId],
    )).rows[0];
    await audit(tx,user.id,'services.'+kind+'_saved',record.id,{storeId,active:record.active});
    return {record};
  });
}

export async function listAvailability(db,storeId) {
  return {windows:(await db.query(
    'SELECT a.*,coalesce(p.name,r.name) AS assigned_to FROM deltha_service_availability a '+
    'LEFT JOIN deltha_service_professionals p ON p.store_id=a.store_id AND p.id=a.professional_id '+
    'LEFT JOIN deltha_service_resources r ON r.store_id=a.store_id AND r.id=a.resource_id '+
    'WHERE a.store_id=$1 AND a.active ORDER BY a.weekday,a.start_minute,a.id',[storeId],
  )).rows};
}

export async function saveAvailability(db,storeId,user,input) {
  const {id,weekday,startMinute,endMinute,active}=input,professional=input.professionalId||null,resource=input.resourceId||null;
  if(id!==undefined&&!uuid(id)||typeof active!=='boolean'||professional&&resource||!Number.isInteger(weekday)||weekday<0||weekday>6||
    !Number.isInteger(startMinute)||!Number.isInteger(endMinute)||startMinute<0||endMinute>1440||startMinute>=endMinute)
    fail('Elegí un día y un horario válido para una sola persona o recurso.');
  return db.transaction(async tx=>{
    const settings=await serviceAccess(tx,storeId);
    if(!agendaModes.some(mode=>includesActive(settings,mode))) fail('Activá turnos o reuniones para ajustar horarios.',409);
    if(id) requireServiceRevision(input,(await tx.query('SELECT * FROM deltha_service_availability WHERE store_id=$1 AND id=$2',[storeId,id])).rows[0]);
    if(active) {
      if(professional) await serviceActor(tx,storeId,'professional',professional);
      if(resource) await serviceActor(tx,storeId,'resource',resource);
      if((await tx.query(
        'SELECT id FROM deltha_service_availability WHERE store_id=$1 AND active AND weekday=$2 AND professional_id IS NOT DISTINCT FROM $3 '+
        'AND resource_id IS NOT DISTINCT FROM $4 AND start_minute<$6 AND end_minute>$5 AND ($7::uuid IS NULL OR id<>$7) LIMIT 1',
        [storeId,weekday,professional,resource,startMinute,endMinute,id??null],
      )).rows.length) fail('Ese horario se superpone con otro que ya guardaste.',409);
    }
    if((id||active)&&input.confirmImpact!==true&&(await tx.query(
      "SELECT id FROM deltha_service_bookings WHERE store_id=$1 AND ends_at>now() AND "+activeBooking+' LIMIT 1' ,[storeId],
    )).rows.length) fail('Las citas confirmadas conservan sus horarios. Confirmá el cambio de disponibilidad.',409,{code:'SERVICE_DEPENDENCIES'});
    const values=[professional,resource,weekday,startMinute,endMinute,active,storeId,id||randomUUID()];
    const sql=id?
      'UPDATE deltha_service_availability SET professional_id=$1,resource_id=$2,weekday=$3,start_minute=$4,end_minute=$5,active=$6,revision=revision+1 WHERE store_id=$7 AND id=$8 RETURNING *':
      'INSERT INTO deltha_service_availability(professional_id,resource_id,weekday,start_minute,end_minute,active,store_id,id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *';
    const window=(await tx.query(sql,values)).rows[0];
    await audit(tx,user.id,'services.availability_saved',window.id,{storeId,active});
    return {window};
  });
}
