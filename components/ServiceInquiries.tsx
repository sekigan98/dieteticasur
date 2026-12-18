'use client';

import {useEffect,useRef,useState} from 'react';
import {api,ApiError} from '../lib/client';
import {attendanceAllows,serviceTimeZone} from '../lib/business-model.mjs';
import {bookingLabels} from '../lib/booking-client';
import {inquiryReference,inquiryStages,repairStages} from '../lib/inquiries.mjs';
import type {BookingConfig} from '../lib/booking-types';
import type {RepairStage} from '../lib/inquiry-types';
import {money} from '../lib/shop.mjs';
import type {CaseDetails,ServiceCase,ServicePersonOrResource,ServiceSettings} from '../lib/service-types';
import CommercialCustomerPicker,{type CommercialClient} from './CommercialCustomerPicker';
import InquiryFollowup from './InquiryFollowup';
import {ServiceSelect,useServiceRecords} from './ServiceCatalog';

const workStatus:Record<string,string>={none:'Sin iniciar',pending:'Pendiente',in_progress:'En proceso',completed:'Terminado',cancelled:'Cancelado'};
const quoteStatus:Record<string,string>={draft:'Borrador',offered:'Enviado',accepted:'Aceptado',converted:'Pasado a venta',cancelled:'Cancelado',rejected:'Rechazado'};
const paymentStatus:Record<string,string>={void:'Venta anulada',paid:'Cobrado',partial:'Cobro parcial',outstanding:'Saldo pendiente'};
const kindLabel=(kind?:string)=>kind==='estimate'?'Presupuesto':kind==='diagnosis'?'Diagnóstico':'Consulta';
const localTime=(value:string)=>new Date(value).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:serviceTimeZone});

function NewInquiry({settings,onSave,onCancel,parent}:{settings:ServiceSettings;onSave:(id:string)=>void;onCancel:()=>void;parent?:ServiceCase}) {
  const [requestId]=useState(()=>crypto.randomUUID()),[service,setService]=useState(parent?.service_id||'');
  const [client,setClient]=useState<CommercialClient|null>(parent?.data.client||null),[description,setDescription]=useState(''),[attendance,setAttendance]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save(){
    setBusy(true);setError('');
    try{
      const {record}=await api('services/cases',{method:'POST',body:JSON.stringify({requestId,serviceId:service,customerId:client?.id,description,attendance,parentCaseId:parent?.id})});
      onSave(record.id);
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <form className="service-form" onSubmit={event=>{event.preventDefault();void save();}}>
    <h3>{parent?'Nuevo trabajo vinculado':'Nueva consulta'}</h3>
    <fieldset disabled={busy}>
      <ServiceSelect mode="inquiries" value={service} onChange={setService}/>
      {parent?<p>{client?.name} · {inquiryReference(parent.id)}</p>:<CommercialCustomerPicker client={client} onChange={setClient}/>}
      <label>Preferencia de atención<select value={attendance} onChange={event=>setAttendance(event.target.value)}>
        <option value="">Por definir</option>
        {attendanceAllows(settings.preferences.attendance,'onsite')&&<option value="onsite">Presencial</option>}
        {attendanceAllows(settings.preferences.attendance,'remote')&&<option value="remote">Remota</option>}
      </select></label>
      <label>¿Qué necesita el cliente?<textarea required rows={3} maxLength={1500} value={description} onChange={event=>setDescription(event.target.value)}/></label>
      {error&&<p className="alert error" role="alert">{error}</p>}
      <div className="row-actions"><button type="button" className="btn secondary" onClick={onCancel}>Cancelar</button>
        <button className="btn primary" disabled={!service||!client?.id}>{busy?'Guardando…':parent?'Guardar trabajo':'Guardar consulta'}</button></div>
    </fieldset>
  </form>;
}

const repairOptions:Record<RepairStage,RepairStage[]>={
  received:['diagnosis','cancelled'],diagnosis:['approval','cancelled'],approval:['repairing','cancelled'],
  repairing:['ready','cancelled'],ready:['delivered','cancelled'],delivered:[],cancelled:[],
};
const instructions:Record<string,string>={
  reply:'Responder al cliente',ask:'Pedir información',note:'Agregar nota privada',
  close:'Cerrar consulta',cancel:'Cancelar consulta',archive:'Archivar consulta',
};

function PublishInquiryPage({publicUrl,canEdit}:{publicUrl:string;canEdit:boolean}){
  const [config,setConfig]=useState<BookingConfig|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [impact,setImpact]=useState(false);
  useEffect(()=>{void api('services/calendar/settings').then(setConfig).catch(error=>setError(error.message));},[]);
  async function publish(){
    if(!config)return;
    setBusy(true);setError('');
    try{
      const data=await api('services/calendar/settings',{method:'PUT',body:JSON.stringify({
        revision:config.revision,rules:{...config.rules,published:!config.rules.published},
        confirmPublish:!config.rules.published,confirmImpact:impact,
      })});
      setConfig(data);setImpact(false);
    }catch(error){
      if(error instanceof ApiError&&error.details?.code==='BOOKING_IMPACT')setImpact(true);
      setError((error as Error).message);
    }finally{setBusy(false);}
  }
  if(!config?.inquiryPreview)return null;
  return <details className="inquiry-publication">
    <summary>Página pública de atención · {config.rules.published?'Publicada':'En preparación'}</summary>
    <p>Elegí las modalidades públicas en Configuración y habilitá cada ficha en Servicios.</p>
    {error&&<p className="alert error" role="alert">{error}</p>}
    <div className="row-actions">
      {config.rules.published&&<a className="btn secondary" href={publicUrl.replace(/\/$/,'')+'/reservas'} target="_blank" rel="noreferrer">Ver página pública</a>}
      {canEdit&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void publish()}>
        {impact?'Pausar página y conservar citas':config.rules.published?'Pausar página pública':'Publicar página de atención'}</button>}
    </div>
  </details>;
}

function ResponsibleField({value,onChange}:{value:string;onChange:(value:string)=>void}){
  const staff=useServiceRecords<ServicePersonOrResource>('services/actors?active=1&kind=professional','records');
  return <>
    <label>Responsable<select value={value} onChange={event=>onChange(event.target.value)}>
      <option value="">Sin responsable</option>
      {value&&value!=='unassigned'&&!staff.records.some(person=>person.id===value)&&<option value={value}>Asignación guardada</option>}
      {value==='unassigned'&&<option value="unassigned">Sin asignar</option>}
      {staff.records.map(person=><option value={person.id} key={person.id}>{person.name}</option>)}
    </select></label>
    {staff.next&&<button type="button" className="text-btn" disabled={staff.pending} onClick={()=>void staff.more()}>Ver más responsables</button>}
  </>;
}

function InquiryDetail({details,writable,canMeet,team,onBack,onMeet,onQuotes,onRefresh,quoteFocus,onClosure,onRelated,onNewWork}:{
  details:CaseDetails;writable:boolean;canMeet:boolean;team:boolean;onBack:()=>void;onMeet:(row:ServiceCase)=>void;
  onQuotes:(row:ServiceCase)=>void;onRefresh:()=>Promise<void>;quoteFocus?:string;onClosure?:(id:string)=>void;
  onRelated:(id:string)=>void;onNewWork?:()=>void;
}){
  const {record,bookings,events,versions}=details;
  useEffect(()=>{if(quoteFocus)document.getElementById('quote-'+quoteFocus)?.scrollIntoView({block:'center'});},[quoteFocus]);
  const [action,setAction]=useState(''),[message,setMessage]=useState(''),[confirm,setConfirm]=useState(false);
  const [responsible,setResponsible]=useState(record.assigned_professional_id||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [repair,setRepair]=useState(record.data.repair);
  const attempt=useRef({key:'',id:''});
  const active=['open','waiting'].includes(record.status)&&!record.archived_at;
  const futureMeeting=bookings.some(booking=>booking.status==='confirmed'||booking.status==='attending'||
    booking.status==='pending'&&Date.parse(booking.approval_expires_at||'')>Date.now());
  function begin(action:string){setAction(action);setMessage('');setConfirm(false);setError('');attempt.current={key:'',id:''};}
  async function save(value:string,extra:Record<string,unknown>={}){
    setError('');setBusy(true);
    const input={id:record.id,revision:record.revision,action:value,...extra};
    const key=JSON.stringify(input);
    if(attempt.current.key!==key)attempt.current={key,id:crypto.randomUUID()};
    try{
      await api('services/case/action',{method:'PUT',body:JSON.stringify({...input,requestId:attempt.current.id})});
      await onRefresh();
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <section className="panel-card service-panel inquiry-detail">
    <div className="card-heading"><div><p className="booking-meta">{inquiryReference(record.id)} · {record.data.client.name}</p>
      <h2>{record.data.subject||record.data.service.name}</h2><p>{kindLabel(record.data.kind)} · {inquiryStages[record.stage]}</p></div>
      <button type="button" className="btn secondary" onClick={onBack}>Volver a consultas</button></div>
    <p className="service-description">{record.data.description}</p>
    {record.data.attendance&&<p className="booking-meta">Atención preferida · {record.data.attendance==='remote'?'Remota':'Presencial'}</p>}
    {!!record.data.answers?.length&&<dl className="inquiry-answers">{record.data.answers.map(answer=><div key={answer.label}>
      <dt>{answer.label}</dt><dd>{answer.value}</dd></div>)}</dl>}
    {(record.data.client.phone||record.data.client.email)&&<p>{[record.data.client.phone,record.data.client.email].filter(Boolean).join(' · ')}</p>}
    <dl className="service-states">
      <div><dt>Responsable</dt><dd>{record.assigned_name||'Sin asignar'}</dd></div>
      <div><dt>Trabajo</dt><dd>{record.data.repair?repairStages[record.data.repair.stage]:workStatus[record.work_status]}</dd></div>
      <div><dt>Presupuesto</dt><dd>{record.quote_status?'N.º '+record.quote_number+' · '+quoteStatus[record.quote_status]:'Sin vincular'}</dd></div>
      <div><dt>Cobro</dt><dd>{record.payment_status?paymentStatus[record.payment_status]:'Sin venta vinculada'}</dd></div>
    </dl>
    {record.last_reply_at&&<p className="booking-meta">Última respuesta del {record.last_reply_by==='customer'?'cliente':'negocio'} · {localTime(record.last_reply_at)}</p>}
    {record.data.agreement&&<p>Condiciones de trabajo acordadas · {money(record.data.agreement.totalCents)}</p>}
    {bookings.length>0&&<section className="service-subsection"><h3>Reuniones</h3>
      <ul>{bookings.map(booking=><li key={booking.id}>{localTime(booking.starts_at)} · {
        booking.status==='pending'&&Date.parse(booking.approval_expires_at||'')<=Date.now()?'Propuesta vencida':bookingLabels[booking.status]}</li>)}</ul></section>}
    {!!versions.length&&<section className="service-subsection"><h3>Versiones del presupuesto</h3>
      <ul>{versions.map(quote=><li key={quote.id} id={'quote-'+quote.id} data-notice-focus={quoteFocus===quote.id}>Versión {quote.version} · N.º {quote.number} · {quoteStatus[quote.status]}
        {quote.retired_at?' · Reemplazada':''}</li>)}</ul></section>}
    {!!details.related?.length&&<section className="service-subsection"><h3>Atenciones vinculadas</h3>
      <ul>{details.related.map(item=><li key={item.id}><button type="button" className="text-btn" onClick={()=>onRelated(item.id)}>
        {item.parent?'Consulta de origen':item.name} · {inquiryReference(item.id)}</button></li>)}</ul></section>}
    <div className="row-actions">
      {onClosure&&(writable&&active||record.status==='closed')&&<button type="button" className="btn primary" onClick={()=>onClosure(record.id)}>
        {active?'Cerrar trabajo':'Ver cierre'}</button>}
      {writable&&active&&<button type="button" className={'btn '+(onClosure?'secondary':'primary')} disabled={busy} onClick={()=>begin('reply')}>Responder</button>}
      {writable&&active&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>begin('ask')}>Pedir información</button>}
      {writable&&!record.archived_at&&<button type="button" className="text-btn" disabled={busy} onClick={()=>begin('note')}>Nota privada</button>}
      {writable&&canMeet&&active&&!futureMeeting&&<button type="button" className="btn secondary" onClick={()=>onMeet(record)}>
        {record.customer_user_id?'Proponer reunión':'Coordinar reunión'}</button>}
      <button type="button" className="btn secondary" onClick={()=>onQuotes(record)}>{active?'Preparar presupuesto':'Ver presupuestos'}</button>
      {onNewWork&&!record.parent_case_id&&!record.archived_at&&record.status!=='cancelled'&&<button type="button" className="text-btn" onClick={onNewWork}>Nuevo trabajo vinculado</button>}
      {writable&&active&&team&&<button type="button" className="text-btn" onClick={()=>begin('assign')}>Asignar responsable</button>}
      {writable&&active&&record.stage==='new'&&<button type="button" className="text-btn" disabled={busy} onClick={()=>void save('review')}>Marcar en revisión</button>}
    </div>
    {writable&&active&&<div className="row-actions">
      {!repair&&['none','pending'].includes(record.work_status)&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void save('work',{status:'in_progress'})}>Iniciar trabajo</button>}
      {!repair&&record.work_status==='in_progress'&&<>
        {!onClosure&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void save('work',{status:'completed'})}>Terminar trabajo</button>}
        <button type="button" className="text-btn" onClick={()=>begin('stop-work')}>Cancelar trabajo</button>
      </>}
      {!onClosure&&<button type="button" className="text-btn" onClick={()=>begin('close')}>Cerrar consulta</button>}
      <button type="button" className="text-btn" onClick={()=>begin('cancel')}>Cancelar consulta</button>
    </div>}
    {writable&&!active&&!record.archived_at&&<button type="button" className="btn secondary" onClick={()=>begin('archive')}>Archivar consulta</button>}
    {action&&<form className="service-form" onSubmit={event=>{
      event.preventDefault();
      if(action==='stop-work')void save('work',{status:'cancelled',message});
      else void save(action,{message,confirm,...(action==='assign'?{professionalId:responsible||null}:{})});
    }}>
      <h3>{instructions[action]||(action==='assign'?'Asignar responsable':'Cancelar trabajo')}</h3>
      <fieldset disabled={busy}>
        {action==='assign'?<ResponsibleField value={responsible} onChange={setResponsible}/>:
          action!=='archive'&&<label>{action==='note'?'Solo visible en el panel':'Mensaje o motivo'}
            <textarea rows={3} maxLength={1500} required={['reply','ask','note','cancel','stop-work'].includes(action)}
              value={message} onChange={event=>setMessage(event.target.value)}/></label>}
        {['close','archive','cancel'].includes(action)&&<label className="check">
          <input type="checkbox" required checked={confirm} onChange={event=>setConfirm(event.target.checked)}/> Confirmo este cambio.</label>}
        <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>begin('')}>Volver</button>
          <button className="btn primary" disabled={busy}>Guardar seguimiento</button></div>
      </fieldset>
    </form>}
    {repair&&<details className="service-subsection inquiry-repair">
      <summary>Equipo y diagnóstico</summary>
      <p className="booking-meta">Referencia de trabajo · {inquiryReference(record.id)}</p>
      <form className="service-form" onSubmit={event=>{event.preventDefault();void save('repair',{...repair,status:repair.stage,message});}}>
        <fieldset disabled={!writable||!active||busy||['delivered','cancelled'].includes(record.data.repair!.stage)}>
          <label>Equipo<input maxLength={180} value={repair.equipment} onChange={event=>setRepair({...repair,equipment:event.target.value})}/></label>
          <label>Diagnóstico privado<textarea rows={3} maxLength={1000} value={repair.diagnosis} onChange={event=>setRepair({...repair,diagnosis:event.target.value})}/></label>
          <label>Estado de la reparación<select value={repair.stage} onChange={event=>setRepair({...repair,stage:event.target.value as RepairStage})}>
            {[record.data.repair!.stage,...repairOptions[record.data.repair!.stage].filter(stage=>!onClosure||stage!=='delivered')].map(stage=>
              <option value={stage} key={stage}>{repairStages[stage]}</option>)}</select></label>
          {repair.stage==='cancelled'&&<label>Motivo de cancelación<input required maxLength={400} value={message} onChange={event=>setMessage(event.target.value)}/></label>}
          <button className="btn primary" disabled={busy}>Guardar reparación</button>
        </fieldset>
      </form>
    </details>}
    {error&&<p className="alert error" role="alert">{error}</p>}
    <InquiryFollowup id={record.id} active={active} writable={writable}/>
    {events.length>0&&<div className="service-subsection">
      <h3>Historial de seguimiento</h3>
      <div className="service-records">{events.map(event=><article key={event.id}>
        <small>{localTime(event.created_at)} · {event.visibility==='shared'?event.data.author==='customer'?'Cliente':'Visible al cliente':'Privado'}</small>
        <p className="service-description">{event.data.message||event.data.note||'Seguimiento actualizado.'}</p>
        {event.data.privateNote&&<p className="booking-meta">Nota privada · {event.data.privateNote}</p>}
      </article>)}</div></div>}
  </section>;
}

export default function ServiceInquiries({settings,writable,publicUrl,initialId,onMeet,onQuotes,quoteFocus,onClosure,operationRefresh=0}:{settings:ServiceSettings;writable:boolean;
  publicUrl:string;initialId?:string;quoteFocus?:string;operationRefresh?:number;onClosure?:(id:string)=>void;onMeet:(row:ServiceCase)=>void;onQuotes:(row:ServiceCase)=>void}){
  const [open,setOpen]=useState(false),[detail,setDetail]=useState<CaseDetails|null>(null),[refresh,setRefresh]=useState(0);
  const [linkedWork,setLinkedWork]=useState(false);
  const [filters,setFilters]=useState({status:'active',q:'',from:'',to:'',createdFrom:'',createdTo:'',responsible:''}),[applied,setApplied]=useState(filters);
  const [notice,setNotice]=useState(''),[error,setError]=useState(''),[reading,setReading]=useState(false);
  const {records,next,pending,more,failure}=useServiceRecords<ServiceCase>('services/cases?'+new URLSearchParams(applied),'records',refresh+operationRefresh);
  const team=settings.enabled.includes('team');
  async function select(id:string){
    setError('');setLinkedWork(false);setReading(true);
    try{setDetail(await api('services/case?id='+encodeURIComponent(id)));}catch(error){setError((error as Error).message);}
    finally{setReading(false);}
  }
  useEffect(()=>{if(initialId)void select(initialId);},[initialId]);
  useEffect(()=>{if(operationRefresh&&detail)void select(detail.record.id);},[operationRefresh]);
  if(detail)return <>
    {error&&<p className="alert error" role="alert">{error}</p>}
    {notice&&<p className="alert success" role="status">{notice}</p>}
    {linkedWork?<section className="panel-card"><NewInquiry settings={settings} parent={detail.record} onCancel={()=>setLinkedWork(false)}
      onSave={id=>{setNotice('Trabajo vinculado registrado.');void select(id);}}/></section>:
    <InquiryDetail key={detail.record.id+':'+detail.record.revision} details={detail} quoteFocus={detail.record.id===initialId?quoteFocus:undefined} writable={writable} onClosure={onClosure} canMeet={settings.enabled.includes('meetings')} team={team}
      onRelated={id=>void select(id)} onNewWork={onClosure&&writable&&settings.enabled.includes('inquiries')?()=>setLinkedWork(true):undefined}
      onBack={()=>{setDetail(null);setNotice('');setRefresh(value=>value+1);}} onMeet={onMeet} onQuotes={onQuotes}
      onRefresh={async()=>{await select(detail.record.id);setNotice('Seguimiento guardado.');}}/>}
  </>;
  return <section className="panel-card service-panel inquiry-inbox">
    <div className="card-heading"><div><h2>Consultas y trabajos</h2><p>Revisá tus solicitudes, respondé y seguí lo acordado con cada cliente.</p></div>
      {writable&&settings.enabled.includes('inquiries')&&!open&&<button type="button" className="btn primary" onClick={()=>{setOpen(true);setNotice('');}}>Nueva consulta</button>}
    </div>
    <PublishInquiryPage publicUrl={publicUrl} canEdit={writable&&settings.enabled.includes('inquiries')}/>
    {!settings.enabled.includes('inquiries')&&<p className="form-note">La recepción está pausada. Podés seguir atendiendo las consultas guardadas.</p>}
    {open&&<NewInquiry settings={settings} onCancel={()=>setOpen(false)} onSave={()=>{setOpen(false);setNotice('Consulta registrada.');setRefresh(v=>v+1);}}/>}
    {notice&&<p className="alert success" role="status">{notice}</p>}
    <form className="booking-fields" onSubmit={event=>{event.preventDefault();setApplied(filters);}}>
      <div className="booking-grid">
        <label>Buscar consulta<input type="search" maxLength={100} placeholder="Asunto, cliente o referencia" value={filters.q} onChange={event=>setFilters({...filters,q:event.target.value})}/></label>
        <label>Estado<select value={filters.status} onChange={event=>setFilters({...filters,status:event.target.value})}>
          <option value="active">En seguimiento</option><option value="all">Todas sin archivar</option>
          {Object.entries(inquiryStages).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          <option value="archived">Archivadas</option>
        </select></label>
      </div>
      <details className="inquiry-filters">
        <summary>Más filtros</summary>
        <div className="booking-grid">
          <label>Recibida desde<input type="date" value={filters.createdFrom} onChange={event=>setFilters({...filters,createdFrom:event.target.value})}/></label>
          <label>Recibida hasta<input type="date" value={filters.createdTo} onChange={event=>setFilters({...filters,createdTo:event.target.value})}/></label>
          <label>Última actividad desde<input type="date" value={filters.from} onChange={event=>setFilters({...filters,from:event.target.value})}/></label>
          <label>Última actividad hasta<input type="date" value={filters.to} onChange={event=>setFilters({...filters,to:event.target.value})}/></label>
          {team&&<ResponsibleField value={filters.responsible} onChange={responsible=>setFilters({...filters,responsible})}/>}
          {team&&<button type="button" className="text-btn" onClick={()=>setFilters({...filters,responsible:'unassigned'})}>Solo sin asignar</button>}
        </div>
      </details>
      <button className="btn secondary" disabled={pending}>Buscar</button>
    </form>
    {(failure||error)&&<p className="alert error" role="alert">{error||failure}</p>}
    <div className="service-records">{records.map(row=><article key={row.id}>
      <div className="service-record-heading"><div><h3>{row.data.subject||row.data.service.name}</h3>
        <small>{row.data.client.name} · {inquiryReference(row.id)} · {kindLabel(row.data.kind)}</small></div>
        <span className="status-pill">{inquiryStages[row.stage]}</span></div>
      <p className="service-excerpt">{row.data.description}</p>
      <p className="booking-meta">Última actividad · {localTime(row.updated_at)}{row.assigned_name?' · '+row.assigned_name:''}</p>
      <button type="button" className="btn secondary" disabled={reading} onClick={()=>void select(row.id)}>Ver seguimiento</button>
    </article>)}</div>
    {pending&&!records.length&&<p role="status">Cargando consultas…</p>}
    {!pending&&!failure&&!records.length&&<p className="empty">Todavía no hay consultas en esta vista.</p>}
    {next&&<button type="button" className="btn secondary" disabled={pending} onClick={()=>void more()}>Ver más consultas</button>}
  </section>;
}
