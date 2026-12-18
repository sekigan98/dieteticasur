import {serviceOperationsPreview} from './service-operation-access.mjs';
import {stableJSON} from '../concurrent-edits.mjs';
import {repairStages} from '../inquiries.mjs';
import {today} from '../shop.mjs';
import {requireAccess} from './access.mjs';
import {activeBooking} from './booking-config.mjs';
import {lockBusiness,serviceSettings} from './business-profile.mjs';
import {addInquiryEvent,inquiryReplay,inquiryRow,ownInquiryRow} from './inquiry-history.mjs';
import {inquiryText} from './public-inquiries.mjs';
import {hash} from './security.mjs';
import {requireServiceRevision,serviceActor} from './service-catalog.mjs';
import {fail,uuid} from './validation.mjs';

const repairTransitions={
  received:['diagnosis','cancelled'],diagnosis:['approval','cancelled'],approval:['repairing','cancelled'],
  repairing:['ready','cancelled'],ready:['delivered','cancelled'],delivered:[],cancelled:[],
};
const workTransitions={none:['in_progress'],pending:['in_progress','cancelled'],in_progress:['completed','cancelled'],completed:[],cancelled:[]};
const active=row=>!row.archived_at&&['open','waiting'].includes(row.status);
const contactActions=['reply','ask'];
const validActions=['review','reply','ask','note','assign','close','cancel','archive','work','repair'];

async function agreedWork(tx,row){
  await requireAccess(tx,row.store_id);
  const {rows:[quote]}=await tx.query(
    'SELECT q.* FROM deltha_quotes q WHERE q.store_id=$1 AND q.id=$2',[row.store_id,row.quote_id],
  );
  if(quote&&['accepted','converted'].includes(quote.status)&&(quote.status==='converted'||quote.valid_until>=today()))
    return {quoteId:quote.id,totalCents:quote.data.totalCents,authorizedOn:quote.data.acceptedOn||null};
  if(!quote&&row.data.service.priceKind==='free')return {quoteId:null,totalCents:0,free:true};
  fail('Antes de iniciar el trabajo, necesitás un presupuesto aceptado y vigente o un servicio gratuito explícito.',409);
}

async function unresolved(tx,row){
  const {rows:[pending]}=await tx.query(
    'SELECT EXISTS(SELECT 1 FROM deltha_service_bookings WHERE store_id=$1 AND case_id=$2 AND ends_at>now() AND '+activeBooking+') AS booking,'+
    " EXISTS(SELECT 1 FROM deltha_quotes WHERE store_id=$1 AND id=$3 AND (status='accepted' OR status='offered' AND valid_until >= $4)) AS quote",
    [row.store_id,row.id,row.quote_id,today()],
  );
  // An accepted quote remains in the history even after its work is done.
  return {booking:pending.booking,quote:pending.quote&&!['completed','cancelled'].includes(row.work_status)};
}

function inputChange(input,customer){
  const {id,requestId,action}=input;
  if(!uuid(id)||!uuid(requestId)||!validActions.includes(action)||customer&&action!=='reply')fail('Revisá la acción de seguimiento.');
  const message=inquiryText(input.message??'',1500,'el mensaje',['reply','ask','note','cancel'].includes(action));
  const {status,professionalId}=input;
  if(action==='assign'&&professionalId!==null&&!uuid(professionalId))fail('Elegí un responsable válido.');
  const equipment=action==='repair'?inquiryText(input.equipment??'',180,'los datos del equipo'):undefined;
  const diagnosis=action==='repair'?inquiryText(input.diagnosis??'',1000,'el diagnóstico'):undefined;
  return {id,requestId,action,message,status,professionalId,confirm:input.confirm===true,equipment,diagnosis};
}

export async function changeInquiry(db,user,input,storeId=null){
  const command=inputChange(input,!storeId),{id,requestId,action,message,status,professionalId,confirm,equipment,diagnosis}=command;
  const fingerprint=hash(stableJSON(command));
  const ownId=storeId||(await ownInquiryRow(db,user,id)).store_id;
  const author=storeId?'business':'customer';
  return db.transaction(async tx=>{
    await lockBusiness(tx,ownId);
    const row=storeId?await inquiryRow(tx,storeId,id):await ownInquiryRow(tx,user,id);
    if(await inquiryReplay(tx,row,user,requestId,fingerprint))return {id,revision:row.revision,reused:true};
    requireServiceRevision(input,row);
    let next=row.status,work=row.work_status,assigned=row.assigned_professional_id,archive=row.archived_at;
    const data={...row.data,workflow:true};
    const before={status:row.status,work:row.work_status,assigned,archived:!!archive,repair:data.repair?.stage};
    let visibility='private',visibleMessage=message,notification;
    if(contactActions.includes(action)&&!active(row))fail('La consulta ya está cerrada. No se pueden agregar respuestas.',409);
    if(action==='review'){
      if(!active(row))fail('La consulta ya está cerrada.',409);
      data.reviewed=true;next='open';
    }
    if(contactActions.includes(action)){
      next=action==='ask'?'waiting':'open';
      if(storeId)data.reviewed=true;
      visibility='shared';
      notification={title:action==='ask'?'El negocio pidió más información':'Hay una respuesta en tu consulta',recipient:storeId?'customer':'business'};
    }
    if(action==='assign'){
      if(!active(row))fail('La consulta ya está cerrada.',409);
      if(professionalId){
        const settings=await serviceSettings(tx,ownId);
        if(!settings.enabled.includes('team'))fail('Activá Trabajo en equipo para asignar responsables.',409);
        await serviceActor(tx,ownId,'professional',professionalId);
      }
      assigned=professionalId;
    }
    if(['close','cancel','archive'].includes(action)){
      if(!confirm)fail('Confirmá el cambio de estado.');
      const dependencies=await unresolved(tx,row);
      if(dependencies.booking||dependencies.quote||['pending','in_progress'].includes(work))fail(
        'Resolvé las citas, presupuestos o trabajos pendientes antes de finalizar la consulta.',409,{code:'CASE_DEPENDENCIES',...dependencies,work},
      );
      if(action==='archive'){
        if(!['closed','cancelled'].includes(row.status)||archive)fail('Cerrá la consulta antes de archivarla.',409);
        archive=new Date().toISOString();
      }else{
        if(!active(row))fail('La consulta ya está cerrada.',409);
        next=action==='cancel'?'cancelled':'closed';visibility='shared';
        visibleMessage=next==='cancelled'?'El negocio canceló la consulta.':'El negocio cerró la consulta.';
        notification={title:visibleMessage,recipient:'customer'};
      }
    }
    if(action==='work'){
      if(status==='completed'&&serviceOperationsPreview())fail('Usá Cerrar trabajo para registrar el resultado de la atención.',409);
      if(!active(row)||data.repair||!workTransitions[work].includes(status))fail('Este cambio de trabajo no está disponible.',409);
      if(status==='in_progress')data.agreement=await agreedWork(tx,row);
      work=status;
      visibility='shared';visibleMessage=status==='in_progress'?'El trabajo comenzó.':status==='completed'?'El trabajo está terminado.':'El trabajo fue cancelado.';
      notification={title:visibleMessage,recipient:'customer'};
    }
    if(action==='repair'){
      if(status==='delivered'&&serviceOperationsPreview())fail('Usá Cerrar trabajo para registrar la entrega y su cobro.',409);
      if(!active(row)||!data.repair)fail('Este seguimiento de reparación no está habilitado.',409);
      const current=data.repair.stage;
      if(!Object.hasOwn(repairStages,status)||current!==status&&!repairTransitions[current].includes(status)||
        ['delivered','cancelled'].includes(current))fail('Revisá el paso de la reparación.',409);
      if(status==='repairing'&&status!==current)data.agreement=await agreedWork(tx,row);
      if(status==='cancelled'&&!message)fail('Indicá el motivo de la cancelación.');
      data.repair={stage:status,equipment,diagnosis};
      work={received:'pending',diagnosis:'pending',approval:'pending',repairing:'in_progress',ready:'in_progress',delivered:'completed',cancelled:'cancelled'}[status];
      if(status!==current){
        visibility='shared';visibleMessage='Estado del trabajo · '+repairStages[status];
        notification={title:'Novedades sobre tu trabajo',recipient:'customer'};
      }
    }
    if(action==='note'&&row.archived_at)fail('La consulta está archivada.',409);
    const replied=contactActions.includes(action);
    const {rows:[updated]}=await tx.query(
      'UPDATE deltha_service_cases SET status=$1,work_status=$2,assigned_professional_id=$3,archived_at=$4,data=$5,revision=revision+1,updated_at=now(),'+
      'last_reply_at=CASE WHEN $6::boolean THEN now() ELSE last_reply_at END,last_reply_by=CASE WHEN $6::boolean THEN $7 ELSE last_reply_by END '+
      'WHERE store_id=$8 AND id=$9 RETURNING *',[next,work,assigned,archive,JSON.stringify(data),replied,author,ownId,id],
    );
    await addInquiryEvent(tx,updated,user,{kind:action,author,visibility,message:visibleMessage,requestId,fingerprint,notification,
      data:{before,after:{status:next,work,assigned,archived:!!archive,repair:data.repair?.stage},...(visibleMessage!==message?{privateNote:message}:{})}});
    return {id,revision:updated.revision,reused:false};
  });
}
