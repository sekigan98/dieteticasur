'use client';
import {useEffect,useState,useSyncExternalStore} from 'react';
import {api} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {fiscalSummaryPeriod} from '../lib/fiscal-summary.mjs';
import type {FiscalBillingSummary as Summary} from '../lib/fiscal-types';

const subscribeToDate=(notify:()=>void)=>{
 const timer=setInterval(notify,60000);window.addEventListener('focus',notify);
 return()=>{clearInterval(timer);window.removeEventListener('focus',notify);};
};
const serverDate=()=>'';
const displayDate=(value:string)=>value.split('-').reverse().join('/');
type Period='week'|'month'|'year'|'range';

function SummaryContent({today,refresh}:{today:string;refresh:number}){
 const [period,setPeriod]=useState<Period>('month'),[week,setWeek]=useState(today),[month,setMonth]=useState(today.slice(0,7)),[year,setYear]=useState(today.slice(0,4)),[from,setFrom]=useState(today.slice(0,7)+'-01'),[to,setTo]=useState(today),[reload,setReload]=useState(0);
 const [result,setResult]=useState<{key:string;summary?:Summary;error?:string}|null>(null);
 let range:{from:string;to:string}|null=null,validation='';
 try{range=fiscalSummaryPeriod(period,{week,month,year,from,to});}catch(cause){validation=(cause as Error).message;}
 const route=range?`admin/fiscal?scope=summary&year=${range.from.slice(0,4)}&from=${range.from}&to=${range.to}`:'',key=`${route}|${refresh}|${reload}`;
 useEffect(()=>{
  if(!route)return;
  let active=true;
  api(route).then(data=>{
   const summary=data.summary as Summary|undefined;
   const params=new URLSearchParams(route.split('?')[1]);
   if(!summary||!Number.isSafeInteger(summary.totalCents)||summary.totalCents<0||!Number.isSafeInteger(summary.invoiceCount)||summary.invoiceCount<0||summary.environment!=='production'||summary.status!=='authorized'||summary.currency!=='ARS'||summary.from!==params.get('from')||summary.to!==params.get('to'))throw Error('No se recibió un resumen válido. Volvé a actualizarlo.');
   if(active)setResult({key,summary});
  }).catch(cause=>{if(active)setResult({key,error:cause.message});});
  return()=>{active=false;};
 },[route,key]);
 const current=result?.key===key?result:null,busy=!!route&&!current;
 function currentPeriod(){setWeek(today);setMonth(today.slice(0,7));setYear(today.slice(0,4));setFrom(today.slice(0,7)+'-01');setTo(today);}
 return <section className="fiscal-billing" aria-labelledby="fiscal-billing-title">
  <div className="finance-heading"><div><h3 id="fiscal-billing-title">Cuánto voy facturando</h3><p>Consultá el total de tus facturas C confirmadas en Producción.</p></div><button type="button" className="button outline" disabled={busy||!route} onClick={()=>setReload(value=>value+1)}>Actualizar total</button></div>
  <div className="fiscal-summary-periods" role="group" aria-label="Período del total facturado">{([['week','Semana'],['month','Mes'],['year','Año'],['range','Entre fechas']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={period===value} onClick={()=>setPeriod(value)}>{label}</button>)}</div>
  <div className="fiscal-summary-dates">
   {period==='week'&&<label className="form-label">Un día de la semana<input type="date" aria-label="Semana a consultar" min="2020-01-01" max="2100-12-31" value={week} onChange={event=>setWeek(event.target.value)}/><small>De lunes a domingo.</small></label>}
   {period==='month'&&<label className="form-label">Mes a consultar<input type="month" aria-label="Mes del total facturado" min="2020-01" max="2100-12" value={month} onChange={event=>setMonth(event.target.value)}/></label>}
   {period==='year'&&<label className="form-label">Año a consultar<input type="number" aria-label="Año del total facturado" inputMode="numeric" min={2020} max={2100} step={1} value={year} onChange={event=>setYear(event.target.value)}/></label>}
   {period==='range'&&<><label className="form-label">Desde<input type="date" aria-label="Total facturado desde" min="2020-01-01" max="2100-12-31" value={from} onChange={event=>setFrom(event.target.value)}/></label><label className="form-label">Hasta<input type="date" aria-label="Total facturado hasta" min="2020-01-01" max="2100-12-31" value={to} onChange={event=>setTo(event.target.value)}/></label></>}
   <button type="button" className="text-link" onClick={currentPeriod}>{period==='range'?'Hasta hoy':period==='week'?'Esta semana':period==='year'?'Este año':'Este mes'}</button>
  </div>
  {validation?<p className="error-box" role="alert">{validation}</p>:current?.error?<div className="error-box" role="alert"><p>No se pudo calcular el total. {current.error}</p><button type="button" className="button outline" onClick={()=>setReload(value=>value+1)}>Reintentar consulta</button></div>:<div className="fiscal-billing-total" aria-live="polite" aria-busy={busy}>
   <div><span>Total facturado</span><strong data-testid="fiscal-billing-total">{busy?'Calculando…':money(current?.summary?.totalCents??0)}</strong><p>{range&&`${displayDate(range.from)} al ${displayDate(range.to)}`}</p></div>
   <div className="fiscal-billing-count"><strong>{busy?'—':current?.summary?.invoiceCount??0}</strong><span>{current?.summary?.invoiceCount===1?'factura confirmada':'facturas confirmadas'}</span></div>
  </div>}
  <p className="fiscal-summary-note">Se suman las facturas emitidas desde esta web por su fecha de emisión, con ambos extremos incluidos. Las pruebas, los intentos pendientes o rechazados y las ventas sin facturar quedan fuera del total.</p>
 </section>;
}

export default function FiscalBillingSummary({refresh=0}:{refresh?:number}){
 const today=useSyncExternalStore(subscribeToDate,inventoryToday,serverDate);
 return today?<SummaryContent today={today} refresh={refresh}/>:<p className="empty-state" role="status">Cargando resumen de facturación…</p>;
}
