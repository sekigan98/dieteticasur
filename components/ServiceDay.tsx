'use client';
import {useEffect,useState} from 'react';
import {api} from '../lib/client';
import {money} from '../lib/shop.mjs';
import type {WorkspaceSection} from '../lib/workspace-navigation';

type Stats={date:string;appointments:number;meetings:number;cases:{new:number;pending:number;work:number};clients:number;low:number;
  collected:number;outstanding:number;margin:number|null;occupancy:{rate:number;availableMinutes:number;reservedMinutes:number}|null;
  top:{id:string;name:string;requests:number}[];funnel:{offered:number;accepted:number};conversion:{inquiries:number;sales:number};reply:{minutes:number|null;count:number}};
const titles={agenda:'Agenda',collections:'Cobros',pipeline:'Consultas',costs:'Costos y demanda'};
type Group=keyof typeof titles;
const initial=Object.keys(titles) as Group[];

export default function ServiceDay({scope,refresh,sections,navigate}:{scope:string;refresh:number;sections:WorkspaceSection[];navigate:(id:string)=>void}){
  const [stats,setStats]=useState<Stats|null>(null),[groups,setGroups]=useState<Group[]>(initial),[error,setError]=useState('');
  useEffect(()=>{
    try{const value=JSON.parse(localStorage.getItem('deltha-service-day:'+scope)||'null');setGroups(Array.isArray(value)?initial.filter(key=>value.includes(key)):initial);}
    catch{setGroups(initial);}
  },[scope]);
  useEffect(()=>{
    const c=new AbortController();
    void api('services/operations/summary',{signal:c.signal}).then(data=>{if(!c.signal.aborted){setStats(data);setError('');}})
      .catch(error=>{if(!c.signal.aborted)setError(error.message);});
    return()=>c.abort();
  },[scope,refresh]);
  function toggle(group:Group){
    const updated=groups.includes(group)?groups.filter(key=>key!==group):[...groups,group];
    setGroups(updated);try{localStorage.setItem('deltha-service-day:'+scope,JSON.stringify(updated));}catch{}
  }
  const offered=stats?.funnel.offered||0,accepted=stats?.funnel.accepted||0;
  const show=(id:string)=>sections.some(section=>section.id===id);
  return <div className="service-day">
    {error&&<p className="alert error" role="alert">{error}</p>}
    {!stats&&!error&&<p role="status">Cargando el resumen de atención…</p>}
    {stats&&<>
      <div className="row-actions">
        {show('agenda')&&<button type="button" className="btn primary" onClick={()=>navigate('agenda')}>Abrir agenda</button>}
        {show('inquiries')&&<button type="button" className="btn secondary" onClick={()=>navigate('inquiries')}>Ver consultas</button>}
        {show('clients')&&<button type="button" className="btn secondary" onClick={()=>navigate('clients')}>Ver clientes</button>}
        {stats.low>0&&show('stock')&&<button type="button" className="btn secondary" onClick={()=>navigate('stock')}>Revisar insumos · {stats.low}</button>}
      </div>
      <dl className="service-client-metrics">
        {groups.includes('agenda')&&show('agenda')&&<>
          <div><dt>Turnos de hoy</dt><dd>{stats.appointments}</dd></div><div><dt>Reuniones de hoy</dt><dd>{stats.meetings}</dd></div>
          <div><dt>Ocupación de agenda</dt><dd>{stats.occupancy?stats.occupancy.rate+'%':'—'}</dd><small>{stats.occupancy?
            stats.occupancy.reservedMinutes+' de '+stats.occupancy.availableMinutes+' min configurados':'Configurá horarios para calcularla'}</small></div></>}
        {groups.includes('collections')&&<>
          <div><dt>Cobrado hoy por servicios</dt><dd>{money(stats.collected)}</dd></div>
          <div><dt>Saldos por cobrar</dt><dd>{money(stats.outstanding)}</dd></div>
          <div><dt>Clientes nuevos hoy</dt><dd>{stats.clients}</dd></div></>}
        {groups.includes('pipeline')&&show('inquiries')&&<>
          <div><dt>Consultas nuevas hoy</dt><dd>{stats.cases.new}</dd></div><div><dt>Consultas abiertas</dt><dd>{stats.cases.pending}</dd></div>
          <div><dt>Trabajos pendientes</dt><dd>{stats.cases.work}</dd></div>
          <div><dt>Consultas que llegaron a venta</dt><dd>{stats.conversion.inquiries?Math.round(100*stats.conversion.sales/stats.conversion.inquiries)+'%':'—'}</dd>
          <small>{stats.conversion.sales} de {stats.conversion.inquiries} consultas recibidas en 30 días</small></div>
          <div><dt>Presupuestos aceptados</dt><dd>{accepted} / {offered}</dd><small>{offered?Math.round(accepted/offered*100)+'% de los enviados en 30 días':'Sin presupuestos enviados en 30 días'}</small></div>
          <div><dt>Primera respuesta</dt><dd>{stats.reply.minutes===null?'—':Math.round(stats.reply.minutes)+' min'}</dd><small>{stats.reply.count} consultas respondidas en la cohorte de 30 días</small></div></>}
        {groups.includes('costs')&&<div><dt>Margen de contribución de hoy</dt><dd>{stats.margin===null?'—':money(stats.margin)}</dd>
          <small>{stats.margin===null?'Sin datos completos para calcularlo':'Estimado, antes de gastos fijos e impuestos sobre la ganancia'}</small></div>}
      </dl>
      {groups.includes('costs')&&stats.top.length>0&&<details className="service-ops-details"><summary>Servicios más solicitados · 30 días</summary>
        <ul className="service-summary-list">{stats.top.map(row=><li key={row.id}>{row.name}<strong>{row.requests}</strong></li>)}</ul></details>}
      <details className="service-ops-details"><summary>Personalizar el resumen</summary>
        {initial.map(group=><label className="check" key={group}><input type="checkbox" checked={groups.includes(group)} onChange={()=>toggle(group)}/>{titles[group]}</label>)}
      </details>
    </>}
  </div>;
}
