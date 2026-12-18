'use client';

import {useEffect,useRef,useState} from 'react';
import {api} from '../lib/client';
import {bookingLabels,bookingWhen} from '../lib/booking-client';
import {bookingTimeZone,zonedParts,shiftBookingDay,localBookingInstant,calendarDate} from '../lib/booking-time.mjs';
import type {AppointmentStatus,BookingConfig,CalendarBooking} from '../lib/booking-types';
import type {ServiceCase,ServiceSettings} from '../lib/service-types';
import {useServiceRecords} from './ServiceCatalog';
import BookingAgendaSettings,{AgendaExceptions,CalendarActor} from './BookingAgendaSettings';
import {AgendaForm,AgendaActors,Availability} from './ServiceAgendaForms';

const periods=[['day','Día'],['week','Semana'],['month','Mes']] as const;
type Period=typeof periods[number][0];
function range(day:string,period:Period){
  if(period==='day')return [day,day];
  if(period==='week'){
    const offset=(new Date(day+'T12:00:00Z').getUTCDay()+6)%7,from=shiftBookingDay(day,-offset);
    return [from,shiftBookingDay(from,6)];
  }
  const from=day.slice(0,7)+'-01',date=new Date(from+'T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+1,0);
  return [from,date.toISOString().slice(0,10)];
}
const asDay=(day:string)=>new Date(day+'T12:00:00Z').toLocaleDateString('es-AR',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'});
const elapsed=(value:string)=>Date.parse(value)<=Date.now();

function CalendarDayGrid({from,to,period,day,bookings,next,zone,onDay}:{from:string;to:string;period:Period;day:string;
  bookings:CalendarBooking[];next:string|null;zone:string;onDay:(id:string)=>void}){
  if(period==='day')return null;
  const days=Array.from({length:(Date.parse(to)-Date.parse(from))/86400000+1},(_,index)=>shiftBookingDay(from,index));
  const counts=new Map<string,number>();
  for(const item of bookings){
    if(item.status==='cancelled')continue;
    const first=zonedParts(item.starts_at,zone).date,last=zonedParts(Date.parse(item.ends_at)-1,zone).date;
    for(const date of days)if(first<=date&&date<=last)counts.set(date,(counts.get(date)||0)+1);
  }
  const offset=(new Date(from+'T12:00:00Z').getUTCDay()+6)%7;
  return <div className={'agenda-day-grid '+period} aria-label="Días del período">
    {period==='month'&&<>
      {['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(label=><b className="agenda-weekday" aria-hidden="true" key={label}>{label}</b>)}
      {Array.from({length:offset},(_,index)=><span className="agenda-day-gap" aria-hidden="true" key={index}/>)}
    </>}
    {days.map(date=>
    <button type="button" className="agenda-day" key={date} aria-current={date===day?'date':undefined} onClick={()=>onDay(date)}>
      <span>{asDay(date)}</span>{!next&&<small>{counts.get(date)||0} cita{counts.get(date)===1?'':'s'}</small>}
    </button>)}</div>;
}

function AppointmentCard({booking,zone,writable,team,onChanged,onClosure}:{booking:CalendarBooking;zone:string;writable:boolean;team:boolean;onChanged:()=>void;onClosure?:(id:string)=>void}){
  const [action,setAction]=useState(''),[reason,setReason]=useState(''),[start,setStart]=useState('');
  const [professional,setProfessional]=useState(booking.professional_id||''),[instructions,setInstructions]=useState(booking.data.instructions||'');
  const [invite,setInvite]=useState(booking.data.invite||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const request=useRef('');
  const when=booking.data.timezone||zone,active=['confirmed','pending','attending'].includes(booking.status);
  const manage=active&&!booking.expired;
  function begin(kind:string){setAction(kind);setError('');setReason('');request.current='';}
  async function save(kind:string,status?:AppointmentStatus){
    setBusy(true);setError('');request.current||=crypto.randomUUID();
    try{
      const startsAt=kind==='reschedule'?localBookingInstant(start,zone):undefined;
      if(kind==='reschedule'&&!startsAt)throw Error('Elegí una hora válida en la zona horaria del negocio.');
      await api('services/calendar/booking',{method:'PUT',body:JSON.stringify({
        id:booking.id,revision:booking.revision,action:kind,status,startsAt,professionalId:professional,reason,instructions,invite,
        confirm:true,requestId:request.current,
      })});
      setAction('');request.current='';onChanged();
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <article className="agenda-entry">
    <div className="service-record-heading">
      <div><h3>{booking.data.client.name} · {booking.data.service.name}</h3>
        <small>{bookingWhen(booking.starts_at,when)} a {bookingWhen(booking.ends_at,when,true)}
          {when!==zone?' · Hora acordada en '+when.replaceAll('_',' ').split('/').at(-1):''}</small></div>
      <span className={'booking-status '+booking.status}>{booking.expired?'Vencida':bookingLabels[booking.status]}</span>
    </div>
    <p>{booking.mode==='meetings'?'Reunión':'Turno'} · {booking.data.attendance==='remote'?'Remota':'Presencial'}
      {booking.data.professional?' · '+booking.data.professional:''}{booking.data.resource?' · '+booking.data.resource:''}</p>
    {booking.data.client.phone&&<p><a className="text-link" href={'https://wa.me/'+booking.data.client.phone.replace(/\D/g,'')+'?text='+encodeURIComponent('Hola, te escribo por tu cita en Deltha.')}
      target="_blank" rel="noreferrer">Escribir por WhatsApp</a></p>}
    {booking.data.note&&<p>{booking.data.note}</p>}
    {booking.data.closure?.reason&&<p className="form-note">{booking.data.closure.reason}</p>}
    {booking.status==='pending'&&booking.approval_expires_at&&<p className="form-note">{booking.data.source==='case_proposal'?'El cliente puede responder hasta':'Confirmar hasta'} {bookingWhen(booking.approval_expires_at,when)}.</p>}
    {error&&<p className="alert error" role="alert">{error}</p>}
    {manage&&<div className="row-actions">
      {writable&&booking.status==='pending'&&booking.data.source!=='case_proposal'&&<button className="btn primary" type="button" disabled={busy} onClick={()=>{request.current='';void save('status','confirmed');}}>Confirmar solicitud</button>}
      {booking.status==='confirmed'&&elapsed(booking.starts_at)&&<button className="btn secondary" type="button" disabled={busy}
        onClick={()=>{request.current='';void save('status','attending');}}>Iniciar atención</button>}
      {onClosure&&writable&&['attending','confirmed'].includes(booking.status)&&elapsed(booking.starts_at)&&
        <button className="btn primary" type="button" disabled={busy} onClick={()=>onClosure(booking.id)}>Cerrar atención</button>}
      {!onClosure&&booking.status==='attending'&&<button className="btn primary" type="button" disabled={busy}
        onClick={()=>{request.current='';void save('status','completed');}}>Marcar realizada</button>}
      {booking.status==='confirmed'&&elapsed(booking.ends_at)&&<button className="btn secondary" type="button" disabled={busy}
        onClick={()=>{request.current='';void save('status','absent');}}>Marcar ausente</button>}
      {writable&&booking.status!=='attending'&&!(booking.data.source==='case_proposal'&&booking.status==='confirmed')&&!elapsed(booking.starts_at)&&<button className="text-btn" type="button" onClick={()=>{
        const parts=zonedParts(booking.starts_at,zone);setStart(parts.date+'T'+parts.time);begin('reschedule');
      }}>Reprogramar</button>}
      {writable&&<button className="text-btn" type="button" onClick={()=>begin('instructions')}>Instrucciones privadas</button>}
      <button className="text-btn" type="button" onClick={()=>begin('cancel')}>Cancelar cita</button>
    </div>}
    {onClosure&&booking.status==='completed'&&<button type="button" className="btn secondary" onClick={()=>onClosure(booking.id)}>Ver cierre</button>}
    {action&&<form className="service-form" onSubmit={event=>{event.preventDefault();void save(action==='cancel'?'status':action,action==='cancel'?'cancelled':undefined);}}>
      <fieldset disabled={busy} className="booking-fields">
        {action==='reschedule'&&<><label>Nuevo comienzo<input type="datetime-local" value={start} onChange={event=>{request.current='';setStart(event.target.value);}} required/></label>
          {team&&<CalendarActor kind="professional" label="Profesional para la cita" empty="Titular" value={professional}
            onChange={value=>{request.current='';setProfessional(value);}}/>}
          <p className="form-note">La cita conserva el precio y la duración acordados.</p></>}
        {action==='instructions'?<>
          <label>Instrucciones<textarea rows={3} maxLength={1200} value={instructions} onChange={event=>{request.current='';setInstructions(event.target.value);}}/></label>
          {booking.data.attendance==='remote'&&<label>Enlace de la reunión<input type="url" maxLength={500} placeholder="https://" value={invite}
            onChange={event=>{request.current='';setInvite(event.target.value);}}/></label>}
        </>:<label>Motivo del cambio<input required maxLength={400} value={reason} onChange={event=>{request.current='';setReason(event.target.value);}}/></label>}
        <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>setAction('')}>Volver</button>
          <button className="btn primary">{action==='cancel'?'Confirmar cancelación':action==='reschedule'?'Confirmar nuevo horario':'Guardar instrucciones'}</button></div>
      </fieldset>
    </form>}
  </article>;
}

export default function BookingCalendar({settings,writable,origin,onClearOrigin,publicUrl='/',focus,onClosure,operationRefresh=0}:{
  settings:ServiceSettings;writable:boolean;origin:ServiceCase|null;onClearOrigin:()=>void;publicUrl?:string;focus?:{id?:string;date?:string};onClosure?:(id:string)=>void;operationRefresh?:number;
}){
  const [configuration,setConfiguration]=useState<BookingConfig|null>(null),[error,setError]=useState('');
  const initialDate=focus?.date&&calendarDate(focus.date)?focus.date:undefined;
  const [period,setPeriod]=useState<Period>(initialDate?'day':'week'),[view,setView]=useState('agenda');
  const [focused,setFocused]=useState<CalendarBooking|null>(null),[focusError,setFocusError]=useState(''),[showFocus,setShowFocus]=useState(!!focus?.id);
  const [day,setDay]=useState(()=>initialDate||zonedParts(Date.now(),bookingTimeZone).date),[professional,setProfessional]=useState('');
  const [newManual,setNew]=useState(false),[refresh,setRefresh]=useState(0),[notice,setNotice]=useState('');
  const zone=configuration?.rules.timezone||bookingTimeZone;
  useEffect(()=>{
    const controller=new AbortController();
    void api('services/calendar/settings',{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted){setConfiguration(data);setDay(initialDate||zonedParts(Date.now(),data.rules.timezone).date);}
    }).catch(error=>{if(!controller.signal.aborted)setError(error.message);});
    return()=>controller.abort();
  },[]);
  useEffect(()=>{
    if(!showFocus||!focus?.id)return;
    const c=new AbortController();
    void api('services/calendar/booking?id='+encodeURIComponent(focus.id),{signal:c.signal}).then(result=>{
      if(!c.signal.aborted){setFocused(result.booking);setFocusError('');}
    }).catch(error=>{if(!c.signal.aborted)setFocusError(error.message);});
    return()=>c.abort();
  },[showFocus,focus?.id,refresh,operationRefresh]);
  const [from,to]=range(day,period);
  const results=useServiceRecords<CalendarBooking>('services/calendar?'+new URLSearchParams({from,to,professional}),'bookings',refresh+operationRefresh);
  const canSchedule=writable&&settings.enabled.some(mode=>mode==='appointments'||mode==='meetings');
  const showManual=origin?canSchedule&&settings.enabled.includes('meetings'):newManual&&canSchedule;
  const manualForm=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(showManual&&view==='agenda'){
      manualForm.current?.focus({preventScroll:true});
      manualForm.current?.scrollIntoView({block:'nearest'});
    }
  },[showManual,view]);
  const team=settings.enabled.includes('team');
  const navigation=(direction:number)=>{
    if(period==='month'){
      const start=new Date(day.slice(0,7)+'-01T12:00:00Z');start.setUTCMonth(start.getUTCMonth()+direction);setDay(start.toISOString().slice(0,10));
    }else setDay(shiftBookingDay(day,direction*(period==='week'?7:1)));
  };
  const clear=()=>{setNew(false);onClearOrigin();};
  const bookingsURL=publicUrl.endsWith('/')?publicUrl+'reservas':publicUrl+'/reservas';
  return <section className="panel-card service-panel booking-calendar" aria-label="Agenda del negocio">
    <div className="card-heading"><div><h2>Tus citas</h2><p>Organizá tus citas y revisá las solicitudes de la página pública.</p></div>
      {canSchedule&&!showManual&&<button type="button" className="btn primary" onClick={()=>{setView('agenda');setNew(true);}}>Nueva cita</button>}</div>
    <div className="commercial-tabs" aria-label="Sección de agenda">
      {[['agenda','Citas'],...(canSchedule?[['availability','Disponibilidad'],['rules','Reglas y página']]:[])].map(([id,label])=>
        <button type="button" key={id} className={'btn '+(view===id?'primary':'secondary')} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}
    </div>
    {(error||results.failure)&&<p className="alert error" role="alert">{error||results.failure}</p>}
    {notice&&<p className="alert success" role="status">{notice}</p>}
    {view==='rules'&&configuration&&canSchedule&&<BookingAgendaSettings configuration={configuration} onSave={setConfiguration} publicUrl={bookingsURL}/>}
    {view==='availability'&&canSchedule&&<>
      <Availability canEdit/><AgendaExceptions zone={zone}/>
      {team&&<AgendaActors kind="professional" canAdd/>}<AgendaActors kind="resource" canAdd/>
    </>}
    {view==='agenda'&&<>
      {showFocus&&<section className="service-subsection agenda-notice-focus" aria-label="Cita del aviso">
        <div className="card-heading"><h3>Cita del aviso</h3><button type="button" className="text-btn" onClick={()=>setShowFocus(false)}>Ver agenda completa</button></div>
        {focused?<AppointmentCard key={focused.id+':'+focused.revision} booking={focused} onClosure={onClosure} zone={zone} writable={writable} team={team} onChanged={()=>setRefresh(v=>v+1)}/>:
          <p role={focusError?'alert':'status'}>{focusError||'Cargando cita…'}</p>}
      </section>}
      {showManual&&<div ref={manualForm} tabIndex={-1} className="agenda-form-anchor"><AgendaForm key={origin?.id||'manual'} settings={settings} origin={origin} zone={zone} onClose={clear}
        onSaved={startsAt=>{clear();setDay(zonedParts(startsAt,zone).date);setRefresh(value=>value+1);setNotice('Cita guardada.');}}/></div>}
      {!canSchedule&&<p className="form-note">Podés consultar los turnos y resolver compromisos anteriores. La agenda no recibe altas nuevas.</p>}
      <div className="agenda-controls">
        <div className="booking-period" aria-label="Período de agenda">{periods.map(([id,label])=>
          <button type="button" key={id} className={'btn '+(period===id?'primary':'secondary')} aria-pressed={period===id}
            onClick={()=>setPeriod(id)}>{label}</button>)}</div>
        <div className="booking-grid">
          <label>Fecha de referencia<input type="date" value={day} required onChange={event=>{if(event.target.value)setDay(event.target.value);}}/></label>
          {team&&<CalendarActor kind="professional" label="Filtrar por profesional" empty="Todos" value={professional} onChange={setProfessional}/>}
          {team&&<button type="button" className="text-btn" onClick={()=>setProfessional('owner')}>Solo titular</button>}
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" aria-label="Período anterior" onClick={()=>navigation(-1)}>‹</button>
          <button type="button" className="btn secondary" onClick={()=>setDay(zonedParts(Date.now(),zone).date)}>Hoy</button>
          <button type="button" className="btn secondary" aria-label="Período siguiente" onClick={()=>navigation(1)}>›</button>
          <p className="booking-meta">{from===to?asDay(from):asDay(from)+' a '+asDay(to)}</p>
        </div>
      </div>
      <CalendarDayGrid from={from} to={to} period={period} day={day} bookings={results.records} next={results.next} zone={zone} onDay={date=>{setDay(date);setPeriod('day');}}/>
      <div className="service-records">{results.records.filter(booking=>!showFocus||booking.id!==focused?.id).map(booking=>
        <AppointmentCard key={booking.id+':'+booking.revision} booking={booking} onClosure={onClosure} zone={zone} writable={writable} team={team} onChanged={()=>setRefresh(v=>v+1)}/>)}</div>
      {!results.records.length&&<p className="empty">{results.pending?'Cargando agenda…':'No hay citas en este período.'}</p>}
      {results.next&&<button type="button" className="btn secondary" disabled={results.pending} onClick={()=>void results.more()}>Ver más citas</button>}
    </>}
  </section>;
}
