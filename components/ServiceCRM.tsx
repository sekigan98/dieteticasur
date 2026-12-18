'use client';

import {useEffect,useRef,useState} from 'react';
import {api,ApiError} from '../lib/client';
import {money} from '../lib/shop.mjs';
import {amountCents} from '../lib/payments.mjs';
import FiscalBuyerFields,{type FiscalBuyer} from './FiscalBuyerFields';
import ServiceDataTools from './ServiceDataTools';
import type {WorkspaceDestination} from '../lib/workspace-navigation';

type Metrics={visits:number;lastVisit:string|null;cancellations:number;absences:number;collectedCents:number;outstandingCents:number;averageCents:number|null};
type Client=FiscalBuyer&{id:string;email:string;phone:string;active:boolean;revision:number;linked?:boolean}&Metrics;
type Detail={client:Client;zone:string;
  bookings:{id:string;starts_at:string;status:string;mode:string;service:string}[];
  cases:{id:string;service:string;work_status:string;status:string}[];
  quotes:{id:string;number:number;status:string;total:string}[];
  sales:{id:string;date:string;status:string;total:string;collected:string|null}[];};
type Contact=FiscalBuyer&{email:string;phone:string;id?:string;revision?:number};
type Match={id:string;name:string;active:boolean};
const empty:Contact={name:'',address:'',documentType:99,document:'0',vatCondition:5,email:'',phone:''};
const directory='services/operations/';
const labels:Record<string,string>={
  pending:'Pendiente',confirmed:'Confirmada',attending:'En atención',completed:'Realizada',cancelled:'Cancelada',absent:'Ausencia',
  open:'Abierta',waiting:'En espera',closed:'Cerrada',draft:'Borrador',offered:'Enviado',accepted:'Aceptado',rejected:'Rechazado',
  converted:'Pasado a venta',void:'Anulada',paid:'Cobrada',credit:'Cuenta corriente',
};
const defaultFilter={q:'',sort:'name',min:'',since:'',spend:'',archived:'0'};

export default function ServiceCRM({writable,onNavigate}:{writable:boolean;onNavigate:(target:WorkspaceDestination)=>void}){
  const [filters,setFilters]=useState(defaultFilter),[applied,setApplied]=useState(defaultFilter);
  const [rows,setRows]=useState<Client[]>([]),[next,setNext]=useState<number|null>(null);
  const [detail,setDetail]=useState<Detail|null>(null),[edit,setEdit]=useState<Contact|null>(null),[matches,setMatches]=useState<Match[]>([]);
  const [link,setLink]=useState(''),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const loadId=useRef(0);
  async function load(filter=applied,page=1){
    const id=++loadId.current;
    setBusy(true);setError('');
    const params=new URLSearchParams({...filter,spend:String(amountCents(filter.spend)||0),page:String(page)});
    try{
      const result=await api(directory+'clients?'+params);
      if(id===loadId.current){
        setRows(list=>page===1?result.clients:[...list,...result.clients]);setNext(result.next);setApplied(filter);
      }
    }catch(error){if(id===loadId.current)setError((error as Error).message);}
    finally{if(id===loadId.current)setBusy(false);}
  }
  useEffect(()=>{void load(defaultFilter);return()=>{loadId.current++;};},[]);
  async function open(id:string){
    setBusy(true);setError('');setLink('');setMatches([]);setNotice('');
    try{setDetail(await api(directory+'client?id='+id));}
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  async function save(action='save',reviewed=false){
    const value=edit||detail?.client;if(!value)return;
    setBusy(true);setError('');
    try{
      const data=await api(directory+'client',{method:'POST',body:JSON.stringify({...value,action,contactOnly:value.documentType===99,
        ...(reviewed?{reviewedIds:matches.map(row=>row.id)}:{})})});
      setEdit(null);setMatches([]);await open(data.customer.id);setNotice('Ficha actualizada.');
    }catch(error){
      if(error instanceof ApiError&&error.details?.code==='CONTACT_MATCHES')setMatches(error.details.candidates);
      setError((error as Error).message);
    }finally{setBusy(false);}
  }
  async function getLink(){
    if(!detail)return;
    setBusy(true);setError('');
    try{
      const data=await api(directory+'contact-link',{method:'POST',body:JSON.stringify({id:detail.client.id})});
      setLink(new URL(data.path,location.origin).href);
    }catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  const client=detail?.client;
  return <section className="panel-card service-panel service-crm">
    <div className="card-heading"><div><h2>{client?.name||'Clientes'}</h2>
      <p>{client?[client.email,client.phone].filter(Boolean).join(' · ')||'Contacto sin teléfono ni correo': 'Consultá visitas, trabajos y cobros de cada cliente.'}</p></div>
      <div className="row-actions">{detail?<button type="button" className="btn secondary" onClick={()=>{setEdit(null);setDetail(null);setLink('');setNotice('');void load();}}>Volver a clientes</button>:
        writable&&<button type="button" className="btn primary" onClick={()=>{setEdit(empty);setNotice('');setError('');setMatches([]);}}>Agregar cliente</button>}</div>
    </div>
    {error&&<p role="alert" className="alert error">{error}</p>}
    {notice&&<p role="status" className="alert success">{notice}</p>}
    {edit&&<form className="service-ops-form" onSubmit={e=>{e.preventDefault();void save('save',matches.length>0);}}><fieldset disabled={busy}>
      {(!edit.id||edit.documentType===99)&&<label className="check"><input type="checkbox" checked={edit.documentType!==99}
        onChange={e=>{setMatches([]);setEdit({...edit,documentType:e.target.checked?96:99,document:e.target.checked?'':'0',vatCondition:5});}}/> Cargar datos fiscales</label>}
      {edit.documentType===99?<label>Nombre<input required value={edit.name} maxLength={120} onChange={e=>{setMatches([]);setEdit({...edit,name:e.target.value});}}/></label>:
        <FiscalBuyerFields buyer={edit} extended customer onChange={buyer=>setEdit({...edit,...buyer})}/>}
      <div className="service-ops-grid">
        <label>Correo<input type="email" value={edit.email} maxLength={254} onChange={e=>{setMatches([]);setEdit({...edit,email:e.target.value});}}/></label>
        <label>Teléfono<input type="tel" value={edit.phone} maxLength={32} onChange={e=>{setMatches([]);setEdit({...edit,phone:e.target.value});}}/></label>
      </div>
      {matches.length>0&&<div className="service-ops-box"><strong>Fichas con datos en común</strong>
        {matches.map(row=><button type="button" className="text-btn" key={row.id} onClick={()=>{setEdit(null);void open(row.id);}}>{row.name}{row.active?'':' · archivada'}</button>)}
        <p className="form-note">Si se trata de otra persona, podés guardar una ficha independiente.</p></div>}
      <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>{setEdit(null);setMatches([]);}}>Cancelar</button>
        <button className="btn primary">{matches.length?'Guardar como persona distinta':'Guardar ficha'}</button></div>
    </fieldset></form>}
    {!detail&&!edit&&<>
      <form className="service-ops-form" onSubmit={e=>{e.preventDefault();void load(filters);}}>
        <div className="service-ops-grid">
          <label>Buscar cliente<input type="search" value={filters.q} maxLength={100} placeholder="Nombre, correo o teléfono" onChange={e=>setFilters({...filters,q:e.target.value})}/></label>
          <label>Ordenar por<select value={filters.sort} onChange={e=>setFilters({...filters,sort:e.target.value})}>
            <option value="name">Nombre</option><option value="frequency">Más visitas</option><option value="spend">Mayor gasto cobrado</option><option value="last">Última visita</option></select></label>
        </div>
        <details className="service-ops-details"><summary>Más filtros</summary><div className="service-ops-grid">
          <label>Visitas desde<input inputMode="numeric" value={filters.min} onChange={e=>setFilters({...filters,min:e.target.value})}/></label>
          <label>Gasto cobrado desde<input inputMode="decimal" value={filters.spend} onChange={e=>setFilters({...filters,spend:e.target.value})}/></label>
          <label>Última visita desde<input type="date" value={filters.since} onChange={e=>setFilters({...filters,since:e.target.value})}/></label>
          <label>Fichas<select value={filters.archived} onChange={e=>setFilters({...filters,archived:e.target.value})}><option value="0">Activas</option><option value="1">Archivadas</option></select></label>
        </div></details>
        <button className="btn secondary" disabled={busy}>Aplicar filtros</button>
      </form>
      {busy&&!rows.length&&<p role="status">Cargando clientes…</p>}
      {!busy&&!rows.length&&<p className="empty">No hay fichas para estos filtros.</p>}
      <div className="service-dense-list">{rows.map(row=><button type="button" key={row.id} onClick={()=>void open(row.id)}>
        <span><strong>{row.name}</strong><small>{row.phone||row.email||'Contacto'}</small></span>
        <span>{row.visits} visitas<small>{money(row.collectedCents)} cobrado</small></span>
      </button>)}</div>
      {next&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void load(applied,next)}>Ver más clientes</button>}
      <ServiceDataTools writable={writable}/>
    </>}
    {client&&detail&&!edit&&<>
      <dl className="service-client-metrics">
        <div><dt>Visitas realizadas</dt><dd>{client.visits}</dd></div><div><dt>Cobrado</dt><dd>{money(client.collectedCents)}</dd></div>
        <div><dt>Saldo pendiente</dt><dd>{money(client.outstandingCents)}</dd></div><div><dt>Promedio por venta cobrada</dt><dd>{client.averageCents==null?'—':money(client.averageCents)}</dd></div>
        <div><dt>Última visita</dt><dd>{client.lastVisit?new Date(client.lastVisit).toLocaleDateString('es-AR',{timeZone:detail.zone}):'—'}</dd></div>
        <div><dt>Cancelaciones / ausencias</dt><dd>{client.cancellations} / {client.absences}</dd></div>
      </dl>
      <div className="row-actions">
        {writable&&<button type="button" className="btn secondary" onClick={()=>{setEdit(client);setError('');}}>Editar ficha</button>}
        {writable&&<button type="button" className="text-btn" disabled={busy} onClick={()=>void save(client.active?'archive':'restore')}>{client.active?'Archivar ficha':'Recuperar ficha'}</button>}
        {client.linked?<p className="form-note">Cuenta vinculada</p>:writable&&client.active&&client.email&&
          <button type="button" className="btn secondary" disabled={busy} onClick={()=>void getLink()}>Preparar vínculo de cliente</button>}
      </div>
      {link&&<div className="service-ops-box"><label>Enlace de vinculación<input aria-label="Enlace de vinculación" readOnly value={link} onFocus={e=>e.currentTarget.select()}/></label>
        <p className="form-note">Compartilo con esta persona. Puede usarlo con su correo verificado durante 30 minutos.</p></div>}
      <details className="service-ops-details" open><summary>Turnos y reuniones</summary><ul className="service-summary-list">
        {detail.bookings.map(row=><li key={row.id}><span>{row.service} · {labels[row.status]||row.status}
          <small>{new Date(row.starts_at).toLocaleString('es-AR',{timeZone:detail.zone,dateStyle:'short',timeStyle:'short'})}</small></span>
          <button className="text-btn" type="button" onClick={()=>onNavigate({section:'agenda',bookingId:row.id})}>Ver cita</button></li>)}
        {!detail.bookings.length&&<li>Sin citas registradas.</li>}
      </ul></details>
      <details className="service-ops-details"><summary>Consultas y trabajos</summary><ul className="service-summary-list">
        {detail.cases.map(row=><li key={row.id}><span>{row.service} · {labels[row.status]||row.status}{row.work_status==='completed'?' · Trabajo terminado':''}</span>
          <button className="text-btn" type="button" onClick={()=>onNavigate({section:'inquiries',inquiryId:row.id})}>Ver consulta</button></li>)}
        {!detail.cases.length&&<li>Sin consultas registradas.</li>}
      </ul></details>
      <details className="service-ops-details"><summary>Presupuestos y operaciones</summary><ul className="service-summary-list">
        {detail.quotes.map(row=><li key={row.id}><span>Presupuesto N.º {row.number} · {labels[row.status]||row.status}</span><strong>{money(Number(row.total))}</strong></li>)}
        {detail.sales.map(row=><li key={row.id}><span>{row.date} · {labels[row.status]||row.status}</span><strong>{money(row.status==='void'?0:Number(row.collected??row.total))} cobrado</strong></li>)}
        {!detail.quotes.length&&!detail.sales.length&&<li>Sin presupuestos ni operaciones.</li>}
      </ul></details>
      <ServiceDataTools writable={false} client={client.id}/>
    </>}
  </section>;
}
