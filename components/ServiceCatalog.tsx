'use client';

import {defaultInquiryForm,inquiryActions,inquiryFieldLabels} from '../lib/inquiries.mjs';
import type {InquiryConfig,InquiryField,InquiryKind} from '../lib/inquiry-types';
import {ServiceRecipe} from './ServiceInventory';
import {useEffect,useState} from 'react';
import {api,ApiError} from '../lib/client';
import {attendanceOptions,priceOptions,serviceModes,servicePriceLabel} from '../lib/business-model.mjs';
import {amountCents} from '../lib/payments.mjs';
import {money} from '../lib/shop.mjs';
import type {BookingFields} from '../lib/booking-types';
import type {ServiceDefinition,ServiceItem,ServiceMode,ServicePersonOrResource,ServiceSettings} from '../lib/service-types';

export function useServiceRecords<T>(route:string,field:string,refresh=0) {
  const [records,setRecords]=useState<T[]>([]),[next,setNext]=useState<string|null>(null);
  const [pending,setPending]=useState(true),[failure,setFailure]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setRecords([]);setNext(null);setPending(true);setFailure('');
    void api(route,{signal:controller.signal}).then(result=>{
      if(!controller.signal.aborted){setRecords(result[field]);setNext(result.next||null);}
    }).catch(error=>{if(!controller.signal.aborted)setFailure(error.message);})
      .finally(()=>{if(!controller.signal.aborted)setPending(false);});
    return ()=>controller.abort();
  },[route,field,refresh]);
  async function more(){
    if(!next||pending)return;
    setPending(true);setFailure('');
    try{
      const result=await api(route+(route.includes('?')?'&':'?')+'after='+encodeURIComponent(next));
      setRecords(current=>[...current,...result[field]]);setNext(result.next||null);
    }catch(error){setFailure((error as Error).message);}
    finally{setPending(false);}
  }
  return {records,next,pending,failure,more};
}

export function ServiceSelect({mode,value,onChange}:{mode:ServiceMode;value:string;onChange:(id:string,item?:ServiceItem)=>void}){
  const [query,setQuery]=useState(''),[search,setSearch]=useState('');
  const {records,next,pending,failure,more}=useServiceRecords<ServiceItem>('services/catalog?active=1&q='+encodeURIComponent(search),'items');
  const filtered=records.filter(item=>item.modes.includes(mode));
  return <div className="service-fields">
    <div className="service-inline-form"><label>Buscar un servicio<input type="search" maxLength={100} value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <button type="button" className="btn secondary" onClick={()=>setSearch(query)}>Buscar</button></div>
    <label>Servicio<select value={value} required onChange={event=>onChange(event.target.value,filtered.find(item=>item.id===event.target.value))}>
      <option value="">Elegí un servicio</option>
      {value&&!filtered.some(item=>item.id===value)&&<option value={value}>Servicio seleccionado</option>}
      {filtered.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    {failure&&<p className="alert error" role="alert">{failure}</p>}
    {!pending&&!failure&&!filtered.length&&<p className="form-note">Cargá una ficha con esta modalidad desde Servicios o probá otra búsqueda.</p>}
    {next&&<button type="button" className="text-btn" onClick={()=>void more()} disabled={pending}>Cargar más fichas</button>}
  </div>;
}

const emptyBooking:BookingFields={image:'',prepMinutes:0,cleanupMinutes:0,professionalIds:[],resourceId:null};

function ServiceBookingFields({fields,team,onChange,onUploading}:{
  fields?:BookingFields;team:boolean;onChange:(fields:BookingFields)=>void;onUploading:(value:boolean)=>void;
}){
  const booking=fields??emptyBooking;
  const [uploading,setUploading]=useState(false),[error,setError]=useState('');
  const staff=useServiceRecords<ServicePersonOrResource>('services/actors?kind=professional','records');
  const rooms=useServiceRecords<ServicePersonOrResource>('services/actors?kind=resource&active=1','records');
  function update(patch:Partial<BookingFields>){onChange({...booking,...patch});}
  async function upload(file:File){
    setUploading(true);onUploading(true);setError('');
    try{
      const {url}=await api('media',{method:'POST',body:file,headers:{'Content-Type':file.type}});
      update({image:url});
    }catch(error){setError((error as Error).message);}
    finally{setUploading(false);onUploading(false);}
  }
  return <fieldset className="service-capabilities booking-fields">
    <legend>Detalles para reservar</legend>
    <div className="form-grid">
      <label>Preparación (minutos)<input type="number" min={0} max={720} inputMode="numeric" value={booking.prepMinutes||''} placeholder="0"
        onChange={event=>update({prepMinutes:Number(event.target.value)})}/></label>
      <label>Limpieza (minutos)<input type="number" min={0} max={720} inputMode="numeric" value={booking.cleanupMinutes||''} placeholder="0"
        onChange={event=>update({cleanupMinutes:Number(event.target.value)})}/></label>
      <label>Recurso que necesita<select value={booking.resourceId??''} onChange={event=>update({resourceId:event.target.value||null})}>
        <option value="">Ninguno</option>
        {booking.resourceId&&!rooms.records.some(item=>item.id===booking.resourceId)&&<option value={booking.resourceId}>Asignación guardada</option>}
        {rooms.records.map(item=><option key={item.id} value={item.id}>{item.name} · {item.capacity??1} a la vez</option>)}
      </select></label>
    </div>
    {rooms.next&&<button type="button" className="text-btn" disabled={rooms.pending} onClick={()=>void rooms.more()}>Ver más recursos</button>}
    {team&&<fieldset className="service-capabilities">
      <legend>Profesionales habilitados</legend>
      <p className="form-note">Sin una selección, puede atender cualquier integrante activo.</p>
      {staff.records.map(person=><label key={person.id} className="check">
        <input type="checkbox" checked={booking.professionalIds.includes(person.id)} onChange={event=>update({
          professionalIds:event.target.checked?[...booking.professionalIds,person.id]:booking.professionalIds.filter(id=>id!==person.id),
        })}/>{person.name}{person.active?'':' · Inactivo'}</label>)}
      {staff.next&&<button type="button" className="text-btn" disabled={staff.pending} onClick={()=>void staff.more()}>Ver más profesionales</button>}
      {booking.professionalIds.length>0&&<button type="button" className="text-btn" onClick={()=>update({professionalIds:[]})}>Permitir todo el equipo</button>}
    </fieldset>}
    <div className="row-actions">
      {booking.image&&<img className="booking-photo-preview" src={booking.image} alt="Foto del servicio"/>}
      <label className="btn secondary upload-label">{uploading?'Subiendo imagen…':booking.image?'Cambiar imagen':'Agregar imagen opcional'}
        <input type="file" aria-label="Imagen del servicio" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={event=>{
          const file=event.target.files?.[0];if(file)void upload(file);event.target.value='';
        }}/></label>
      {booking.image&&<button type="button" className="text-btn" disabled={uploading} onClick={()=>update({image:''})}>Quitar imagen</button>}
    </div>
    {(error||rooms.failure||team&&staff.failure)&&<p className="alert error" role="alert">{error||rooms.failure||staff.failure}</p>}
  </fieldset>;
}

function InquiryFields({value,onChange}:{value?:InquiryConfig;onChange:(form:InquiryConfig)=>void}){
  const form=value??defaultInquiryForm() as InquiryConfig;
  return <details className="service-capabilities inquiry-settings">
    <summary>Formulario público de consultas</summary>
    <fieldset className="booking-fields"><legend>¿Qué pueden solicitar?</legend>
      {(Object.entries(inquiryActions) as [InquiryKind,string][]).map(([kind,label])=><label key={kind} className="check">
        <input type="checkbox" checked={form.kinds.includes(kind)} disabled={form.kinds.length===1&&form.kinds.includes(kind)}
          onChange={event=>onChange({...form,kinds:event.target.checked?[...form.kinds,kind]:form.kinds.filter(value=>value!==kind)})}/>
        {label}</label>)}
    </fieldset>
    <fieldset className="booking-fields"><legend>Datos extra para entender la solicitud</legend>
      {(Object.entries(inquiryFieldLabels) as [InquiryField,string][]).map(([key,label])=>{
        const selected=form.fields.find(field=>field.key===key);
        return <div className="inquiry-field-choice" key={key}><label className="check"><input type="checkbox" checked={!!selected}
          onChange={event=>onChange({...form,fields:event.target.checked?[...form.fields,{key,required:false}]:form.fields.filter(field=>field.key!==key)})}/>{label}</label>
          {selected&&<label className="check"><input type="checkbox" checked={selected.required}
            onChange={event=>onChange({...form,fields:form.fields.map(field=>field.key===key?{...field,required:event.target.checked}:field)})}/> Obligatorio</label>}</div>;
      })}
    </fieldset>
    <label className="check"><input type="checkbox" checked={form.repair} onChange={event=>onChange({...form,repair:event.target.checked})}/>
      Seguir un equipo o reparación en estas consultas</label>
  </details>;
}

const empty:ServiceDefinition={name:'',description:'',active:true,modes:[],publicModes:[],attendance:'inherit',
  priceKind:'consult',priceCents:null,durationMinutes:null,showPrice:true};

export default function ServiceCatalog({settings,writable}:{settings:ServiceSettings;writable:boolean}){
  const [recipe,setRecipe]=useState<ServiceItem|null>(null);
  const [editing,setEditing]=useState<ServiceDefinition|ServiceItem|null>(null),[price,setPrice]=useState('');
  const [uploading,setUploading]=useState(false);
  const [query,setQuery]=useState(''),[applied,setApplied]=useState(''),[refresh,setRefresh]=useState(0);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[impact,setImpact]=useState(false);
  const {records,next,pending,failure,more}=useServiceRecords<ServiceItem>('services/catalog?q='+encodeURIComponent(applied),'items',refresh);
  const mayEdit=writable&&settings.preview&&settings.granted.length>0;
  const mayCreate=mayEdit&&serviceModes.some(mode=>settings.enabled.includes(mode.id as ServiceMode));
  const update=(patch:Partial<ServiceDefinition>)=>{setEditing(old=>old?{...old,...patch}:null);setImpact(false);};
  function edit(item:ServiceDefinition|ServiceItem){
    setEditing(item);setPrice(item.priceCents===null?'':String(item.priceCents/100).replace('.',','));setImpact(false);setError('');setNotice('');
  }
  async function save(){
    if(!editing||uploading)return;
    setBusy(true);setError('');setNotice('');
    try{
      await api('services/catalog',{method:'POST',body:JSON.stringify({...editing,
        priceCents:['fixed','estimate'].includes(editing.priceKind)?amountCents(price):null,confirmImpact:impact})});
      setEditing(null);setImpact(false);setRefresh(v=>v+1);setNotice(editing.active?'Servicio guardado.':'Servicio archivado. Su historial se conserva.');
    }catch(error){
      if(error instanceof ApiError&&error.details?.code==='SERVICE_DEPENDENCIES')setImpact(true);
      setError((error as Error).message);
    }finally{setBusy(false);}
  }
  return <section className="panel-card service-panel">
    <div className="card-heading"><div><h2>Fichas de servicios</h2><p>Definí cómo atendés, cuánto dura y cuándo mostrar el precio.</p></div>
      {mayCreate&&!editing&&<button type="button" className="btn primary" onClick={()=>edit(empty)}>Nuevo servicio</button>}
    </div>
    {error&&<p className="alert error" role="alert">{error}</p>}{notice&&<p className="alert success" role="status">{notice}</p>}
    {editing&&<form className="service-form" onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={busy||uploading}>
        <label>Nombre del servicio<input required maxLength={100} value={editing.name} onChange={event=>update({name:event.target.value})}/></label>
        <label>Descripción<textarea rows={3} maxLength={700} value={editing.description} onChange={event=>update({description:event.target.value})}/></label>
        <fieldset className="service-capabilities"><legend>Modalidades de este servicio</legend>
          {serviceModes.filter(mode=>settings.enabled.includes(mode.id as ServiceMode)||editing.modes.includes(mode.id as ServiceMode)).map(mode=>{
            const id=mode.id as ServiceMode;
            return <div key={id}><label className="check"><input type="checkbox" checked={editing.modes.includes(id)}
              onChange={event=>update({modes:event.target.checked?[...editing.modes,id]:editing.modes.filter(v=>v!==id),
                publicModes:event.target.checked?editing.publicModes:editing.publicModes.filter(v=>v!==id)})}/>{mode.label}</label>
              {editing.modes.includes(id)&&(settings.preferences.publicModes.includes(id)||editing.publicModes.includes(id))&&
                <label className="check service-public-choice"><input type="checkbox" checked={editing.publicModes.includes(id)}
                  onChange={event=>update({publicModes:event.target.checked?[...editing.publicModes,id]:editing.publicModes.filter(v=>v!==id)})}/> Mostrar al público cuando se habilite</label>}
            </div>;
          })}
        </fieldset>
        <div className="form-grid">
          <label>Forma de atención<select value={editing.attendance} onChange={event=>update({attendance:event.target.value as ServiceDefinition['attendance']})}>
            <option value="inherit">La del negocio</option>{attendanceOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          <label>Duración en minutos <small>Opcional para consultas y citas internas</small>
            <input type="number" inputMode="numeric" min={1} max={10080} value={editing.durationMinutes??''}
              onChange={event=>update({durationMinutes:event.target.value?Number(event.target.value):null})}/>
          </label>
          <label>Tipo de precio<select value={editing.priceKind} onChange={event=>update({priceKind:event.target.value as ServiceDefinition['priceKind']})}>
            {priceOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          {['fixed','estimate'].includes(editing.priceKind)&&<label>Importe en pesos<input required inputMode="decimal" value={price} onChange={event=>{setPrice(event.target.value);setImpact(false);}}/></label>}
        </div>
        {editing.modes.includes('inquiries')&&<InquiryFields value={editing.inquiry} onChange={inquiry=>update({inquiry})}/>}
        {editing.modes.some(mode=>mode!=='inquiries')&&<ServiceBookingFields fields={editing.booking}
          team={settings.enabled.includes('team')} onChange={booking=>update({booking})} onUploading={setUploading}/>}
        <label className="check"><input type="checkbox" checked={editing.showPrice} onChange={event=>update({showPrice:event.target.checked})}/> Mostrar precio si el negocio permite elegirlo por servicio</label>
        {'id'in editing&&<label className="check"><input type="checkbox" checked={editing.active} onChange={event=>update({active:event.target.checked})}/> Disponible para nuevas operaciones</label>}
        <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>{setEditing(null);setError('');}}>Cancelar</button>
          <button className="btn primary">{busy?'Guardando…':impact?'Confirmar y conservar compromisos':'Guardar servicio'}</button>
        </div>
      </fieldset>
    </form>}
    <form className="service-inline-form" onSubmit={event=>{event.preventDefault();setApplied(query);}}>
      <label>Buscar fichas<input type="search" maxLength={100} value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <button className="btn secondary" disabled={pending}>Buscar</button>
    </form>
    {failure&&<p className="alert error" role="alert">{failure}</p>}
    <div className="service-records">{records.map(item=><article key={item.id}>
      <div className="service-record-heading"><div><h3>{item.name}</h3><small>{serviceModes.filter(mode=>item.modes.includes(mode.id as ServiceMode)).map(mode=>mode.label).join(' · ')}</small></div>
        <span className="status-pill">{item.active?'Disponible':'Archivado'}</span>
      </div>
      {item.description&&<p>{item.description}</p>}
      <p className="form-note">{servicePriceLabel(item,settings.preferences.priceVisibility,money)||'Precio oculto'}{item.durationMinutes?' · '+item.durationMinutes+' min':''}</p>
      <div className="row-actions">{mayEdit&&<button type="button" className="text-btn" onClick={()=>edit(item)}>Editar ficha</button>}
      {settings.operations&&item.active&&<button type="button" className="btn secondary" onClick={()=>setRecipe(item)}>Costos y receta</button>}</div>
    </article>)}</div>
    {pending&&!records.length&&<p role="status">Cargando fichas…</p>}
    {!pending&&!failure&&!records.length&&<p className="empty">Todavía no hay servicios en esta búsqueda.</p>}
    {next&&<button type="button" className="btn secondary" onClick={()=>void more()} disabled={pending}>Ver más servicios</button>}
    {recipe&&<ServiceRecipe service={recipe} writable={writable} inventory={settings.enabled.includes('supplies')}
      team={settings.enabled.includes('team')} onClose={()=>setRecipe(null)}/>}
  </section>;
}
