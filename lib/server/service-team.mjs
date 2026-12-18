import {calendarDate,zonedParts} from '../booking-time.mjs';
import {paymentMethods} from '../order-settings.mjs';
import {today} from '../shop.mjs';
import {lockBusiness,serviceSettings} from './business-profile.mjs';
import {requireAccess} from './access.mjs';
import {operationSettings} from './service-operation-access.mjs';
import {commissionRule} from './service-inventory.mjs';
import {readBookingSettings} from './booking-config.mjs';
import {dayRange} from './booking-availability.mjs';
import {insertCashMovement} from './cash.mjs';
import {limitedText,requestFingerprint} from './commercial-records.mjs';
import {uuid,fail} from './validation.mjs';
import {audit} from './vault.mjs';

export async function serviceTeam(db,storeId){
  const {rows:people}=await db.query(`SELECT p.id,p.name,p.active,p.member_id,r.revision,r.data AS rules FROM deltha_service_professionals p
    LEFT JOIN deltha_service_team_rules r ON r.store_id=p.store_id AND r.professional_id=p.id WHERE p.store_id=$1 ORDER BY lower(p.name),p.id`,[storeId]);
  const {rows:[sums]}=await db.query(`SELECT coalesce(sum(amount_cents) FILTER(WHERE state='accrued'),0)::text AS accrued,
    coalesce(sum(amount_cents) FILTER(WHERE state='paid'),0)::text AS paid FROM deltha_service_team_commissions WHERE store_id=$1`,[storeId]);
  const {rows:commissions}=await db.query(`SELECT m.*,c.created_at,c.data->>'service' AS service,c.data->>'customer' AS customer,p.name
    FROM deltha_service_team_commissions m JOIN deltha_service_closures c ON c.store_id=m.store_id AND c.id=m.closure_id
    JOIN deltha_service_professionals p ON p.store_id=m.store_id AND p.id=m.professional_id
    WHERE m.store_id=$1 ORDER BY c.created_at DESC,c.id LIMIT 60`,[storeId]);
  return {people:people.map(p=>({id:p.id,name:p.name,active:p.active,linked:!!p.member_id,revision:p.revision||0,
    rules:p.rules||{commission:null,ownAgenda:false}})),commissions,sums};
}

export async function saveTeamRules(db,storeId,user,input){
  const {id,revision,ownAgenda}=input,commission=commissionRule(input.commission);
  if(!uuid(id)||typeof ownAgenda!=='boolean'||!Number.isInteger(revision))fail('Elegí una persona y los permisos.');
  return db.transaction(async tx=>{
    await lockBusiness(tx,storeId);await requireAccess(tx,storeId);
    if(!(await operationSettings(tx,storeId)).enabled.includes('team'))fail('Activá Equipo en Configuración.',409);
    const {rows:[person]}=await tx.query('SELECT id,member_id FROM deltha_service_professionals WHERE store_id=$1 AND id=$2',[storeId,id]);
    if(!person)fail('Profesional no encontrado.',404);
    if(ownAgenda&&!person.member_id)fail('Vinculá una cuenta de Equipo antes de compartir su agenda.');
    const before=(await tx.query('SELECT revision FROM deltha_service_team_rules WHERE store_id=$1 AND professional_id=$2',[storeId,id])).rows[0];
    if(revision!==(before?.revision||0))fail('La configuración cambió. Actualizá antes de guardar.',409);
    await tx.query(`INSERT INTO deltha_service_team_rules(store_id,professional_id,data) VALUES($1,$2,$3)
      ON CONFLICT(store_id,professional_id) DO UPDATE SET data=EXCLUDED.data,revision=deltha_service_team_rules.revision+1`,
    [storeId,id,JSON.stringify({ownAgenda,commission})]);
    await audit(tx,user.id,'service.team_rule_saved',id,{storeId});
    return serviceTeam(tx,storeId);
  });
}

export async function agendaMember(db,userId){
  const {rows:[member]}=await db.query(`SELECT p.id,p.store_id,p.name FROM deltha_service_professionals p
    JOIN deltha_members m ON m.store_id=p.store_id AND m.user_id=p.member_id AND m.active
    JOIN deltha_service_team_rules r ON r.store_id=p.store_id AND r.professional_id=p.id
    WHERE p.member_id=$1 AND p.active AND r.data->>'ownAgenda'='true'`,[userId]);
  return member&&(await serviceSettings(db,member.store_id)).enabled.includes('team')?member:null;
}

export async function ownServiceAgenda(db,user,params){
  const day=params.get('day')||null;
  if(day&&!calendarDate(day))fail('Elegí una fecha válida.');
  const member=await agendaMember(db,user.id);
  if(!member)fail('Tu agenda profesional todavía no está habilitada.',403);
  const {rules:{timezone:zone}}=await readBookingSettings(db,member.store_id);
  const date=day||zonedParts(Date.now(),zone).date,[from,to]=dayRange(date,date,zone);
  const {rows:bookings}=await db.query(`SELECT id,starts_at,ends_at,status,data->'service'->>'name' AS service,data->'client'->>'name' AS customer
    FROM deltha_service_bookings WHERE store_id=$1 AND professional_id=$2 AND starts_at >= $3 AND starts_at < $4
    AND (status<>'pending' OR approval_expires_at>now()) ORDER BY starts_at,id LIMIT 150`,[member.store_id,member.id,from,to]);
  const {rows:[amounts]}=await db.query(`SELECT coalesce(sum(amount_cents) FILTER(WHERE state='accrued'),0)::text AS accrued,
    coalesce(sum(amount_cents) FILTER(WHERE state='paid'),0)::text AS paid FROM deltha_service_team_commissions WHERE store_id=$1 AND professional_id=$2`,
  [member.store_id,member.id]);
  return {date,zone,bookings,professional:member.name,amounts};
}

export async function payServiceCommission(db,storeId,user,input){
  const {id,requestId,method,action}=input;
  if(!uuid(id)||!uuid(requestId)||!['pay','reverse'].includes(action)||input.confirm!==true)fail('Confirmá la acción sobre la comisión.');
  const reference=limitedText(input.reference,160,'la referencia del pago',{required:action==='reverse'});
  const fp=requestFingerprint({id,requestId,method,action,reference});
  return db.transaction(async tx=>{
    const store=await lockBusiness(tx,storeId);await requireAccess(tx,storeId);await operationSettings(tx,storeId);
    const {rows:[commission]}=await tx.query('SELECT * FROM deltha_service_team_commissions WHERE store_id=$1 AND closure_id=$2',[storeId,id]);
    if(!commission)fail('Comisión no encontrada.',404);
    const prior=(await tx.query('SELECT fingerprint FROM deltha_service_team_actions WHERE store_id=$1 AND request_id=$2',[storeId,requestId])).rows[0];
    if(prior){
      if(prior.fingerprint!==fp)fail('Este intento ya se registró con otros datos.',409);
      return {commission,reused:true};
    }
    let state,cashId=null,eventCashId=null;
    if(action==='pay'){
      if(commission.state!=='accrued'||!paymentMethods(store.data).includes(method))
        fail('Elegí una comisión devengada y un medio de pago habilitado.',409);
      const cash=await insertCashMovement(tx,storeId,user,{requestId,fingerprint:fp,data:{
        kind:'expense',date:today(),amountCents:Number(commission.amount_cents),description:'Comisión de equipo · '+commission.data.professional,
        payment:method,source:'service-team',costClass:'variable',closureId:id,reference,
      }});
      state='paid';cashId=cash.id;eventCashId=cash.id;
    }else{
      if(commission.state!=='paid')fail('Solo podés corregir una comisión pagada.',409);
      const {rows:[movement]}=await tx.query(`SELECT m.id,m.data,d.status AS drawer_status FROM deltha_cash_movements m
        LEFT JOIN deltha_drawers d ON d.store_id=m.store_id AND d.id=m.drawer_id
        WHERE m.store_id=$1 AND m.id=$2 AND m.status='active'`,[storeId,commission.cash_id]);
      if(!movement)fail('El movimiento original requiere revisión.',409);
      if(movement.drawer_status==='closed'){
        const corrective=await insertCashMovement(tx,storeId,user,{requestId,fingerprint:fp,data:{
          ...movement.data,kind:'income',date:today(),description:'Corrección de comisión · '+commission.data.professional,
          previousMovement:movement.id,reference,
        }});
        eventCashId=corrective.id;
      }else{
        await tx.query("UPDATE deltha_cash_movements SET status='void' WHERE store_id=$1 AND id=$2",[storeId,movement.id]);
        eventCashId=movement.id;
      }
      state='accrued';
    }
    const {rows:[saved]}=await tx.query(`UPDATE deltha_service_team_commissions SET state=$3,cash_id=$4,paid_at=CASE WHEN $3='paid' THEN now() END,
      data=data||$5::jsonb WHERE store_id=$1 AND closure_id=$2 RETURNING *`,
    [storeId,id,state,cashId,JSON.stringify({action:{key:requestId,fingerprint:fp,reference}})]);
    await tx.query(
      'INSERT INTO deltha_service_team_actions(store_id,request_id,closure_id,fingerprint,action,actor_id,cash_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [storeId,requestId,id,fp,action,user.id,eventCashId],
    );
    await audit(tx,user.id,'service.commission_'+action,id,{storeId,movementId:eventCashId});
    return {commission:saved,reused:false};
  });
}
