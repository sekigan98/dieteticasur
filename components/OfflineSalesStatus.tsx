'use client';
import {useState} from 'react';
import {money} from '../lib/catalog.mjs';
import type useOfflineSales from './useOfflineSales';
import type {QueuedSale} from './useOfflineSales';
export default function OfflineSalesStatus({queue,onRecover}:{queue:ReturnType<typeof useOfflineSales>;onRecover:(row:QueuedSale)=>void}){
 const [open,setOpen]=useState(false);
 if(queue.online&&!queue.rows.length&&!queue.error)return null;
 return <section className="offline-sales-status" role="status"><header><div><strong>{!queue.online?'Sin conexión a Internet':queue.syncing?'Sincronizando ventas…':'Ventas pendientes de sincronizar'}</strong><p>{!queue.online?'Podés registrar ventas simples si ya tenías abierto el panel. Las existencias se verifican al reconectar.':`${queue.rows.length} pendientes en este dispositivo.`}</p></div>{!!queue.rows.length&&<button type="button" className="button outline" onClick={()=>setOpen(v=>!v)}>{open?'Ocultar':'Ver pendientes'}</button>}</header>{queue.error&&<p role="alert">{queue.error}</p>}{open&&<><p className="small-note">Conservá los datos del navegador hasta que se sincronicen. Las facturas fiscales se emiten después de recuperar Internet.</p>{queue.rows.map(row=><article key={row.id}><div><strong>{row.command.entry.customer||'Venta '+row.command.entry.id.slice(0,6)} · {money(row.command.entry.payments.reduce((s,p)=>s+p.grossCents,0))}</strong><small>{row.blocked?row.error:'Guardada en este dispositivo; pendiente de confirmar en el servidor.'}</small></div>{row.blocked&&<button type="button" className="button outline" disabled={!queue.online||queue.syncing} onClick={()=>onRecover(row)}>Revisar venta</button>}</article>)}<button type="button" className="button outline" disabled={!queue.online||queue.syncing} onClick={()=>void queue.drain()}>Sincronizar ahora</button></>}</section>;
}
