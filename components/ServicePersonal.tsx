'use client';
import {useEffect,useState} from 'react';
import {api,ApiError} from '../lib/client';
import {money} from '../lib/shop.mjs';
import {bookingLabels,bookingWhen} from '../lib/booking-client';
import type {AppointmentStatus,BookingIdentity} from '../lib/booking-types';
import {BookingShell} from './BookingSite';
import BookingAccount from './BookingAccount';

type Day={date:string;zone:string;professional:string;amounts:{paid:string;accrued:string};
 bookings:{id:string;starts_at:string;ends_at:string;customer:string;service:string;status:AppointmentStatus}[]};
export function ProfessionalAgenda(){
  const [data,setData]=useState<Day|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true);
  async function load(day=''){
    setBusy(true);setError('');
    try{setData(await api('services/operations/own-agenda?'+new URLSearchParams({day})));}
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  return <BookingShell><main className="booking-main booking-narrow"><div className="booking-hero"><div><h1>Mi agenda profesional</h1>
    {data&&<p>{data.professional}</p>}</div><a className="btn secondary" href="/panel">Ir al panel</a></div>
    {error&&<p className="alert error" role="alert">{error}</p>}{busy&&<p role="status">Cargando agenda…</p>}
    {data&&<><label>Fecha <input type="date" value={data.date} onChange={e=>{if(e.target.value)void load(e.target.value);}}/></label>
      <div className="service-totals"><span>Devengado <strong>{money(Number(data.amounts.accrued))}</strong></span><span>Pagado <strong>{money(Number(data.amounts.paid))}</strong></span></div>
      {data.bookings.map(row=><article className="booking-card" key={row.id}><h2>{row.service}</h2>
        <p>{row.customer} · {bookingWhen(row.starts_at,data.zone)} a {bookingWhen(row.ends_at,data.zone,true)}</p>
        <span className={'booking-status '+row.status}>{bookingLabels[row.status]}</span></article>)}
      {!data.bookings.length&&<p className="empty">No tenés citas asignadas para esta fecha.</p>}</>}
  </main></BookingShell>;
}
export function ConnectServiceContact(){
  const [token,setToken]=useState(''),[me,setMe]=useState<BookingIdentity|null>(null),[error,setError]=useState(''),[linked,setLinked]=useState(false),[busy,setBusy]=useState(false);
  async function identify(){
    try{setMe(await api('booking/identity'));}
    catch(error){if(error instanceof ApiError&&error.status===401)setMe({authenticated:false});else setError((error as Error).message);}
  }
  useEffect(()=>{
    const code=location.hash.slice(1);
    if(/^[a-f0-9]{64}$/.test(code))setToken(code);
    void identify();
  },[]);
  async function claim(){
    setBusy(true);setError('');
    try{await api('services/operations/claim',{method:'POST',body:JSON.stringify({token})});setLinked(true);history.replaceState(null,'',location.pathname);}
    catch(error){setError((error as Error).message);}
    finally{setBusy(false);}
  }
  return <BookingShell><main className="booking-main booking-narrow"><div className="booking-hero"><div><h1>Vincular tu ficha</h1>
    <p>Usá la cuenta de Deltha con el correo que diste al negocio.</p></div></div>
    {error&&<p className="alert error" role="alert">{error}</p>}
    {linked?<div className="booking-card"><h2>Ficha vinculada</h2><a className="text-link" href="/mis-turnos">Ir a Mis turnos</a></div>:
      !token?<p className="alert">Abrí el enlace completo que te dio el negocio.</p>:!me?.verified?
        <BookingAccount identity={me} canRegister={false} onRefresh={()=>void identify()}/>:
        <section className="booking-card"><p>Confirmá la ficha con <strong>{me.email}</strong>.</p>
          <button className="btn primary" disabled={busy} onClick={()=>void claim()}>Vincular mi ficha</button></section>}
  </main></BookingShell>;
}
