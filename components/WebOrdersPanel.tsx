'use client';
import {queueAutomaticTicket} from '../lib/auto-print';
import {useEffect,useRef,useState} from 'react';
import {api,downloadFile} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {orderRevision} from '../lib/order-edit.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import ReceiptDialog from './ReceiptDialog';
import OrderEditDialog from './OrderEditDialog';
import MobileDetails from './MobileDetails';
import {FiscalSaleDialog} from './FiscalPanel';
import type {Catalog} from '../lib/types';
import type {FinanceEntry} from '../lib/finance-types';
const dateTime=(value:string)=>new Date(value).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'});
const statusLabels:Record<string,string>={pending:'Por confirmar',confirming:'Comprobando resultado',confirmed:'Confirmado',rejected:'Rechazado'};
export default function WebOrdersPanel({catalog,dirty,onRefresh,refresh=0}:{catalog:Catalog;dirty:boolean;onRefresh:()=>Promise<void>;refresh?:number}){
 const [month,setMonth]=useState(inventoryToday().slice(0,7)),[status,setStatus]=useState('pending'),[query,setQuery]=useState(''),[search,setSearch]=useState('');
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [confirming,setConfirming]=useState<any>(null),[receipt,setReceipt]=useState<any>(null),[editing,setEditing]=useState<{order:any;catalog:Catalog}|null>(null);
 const [billing,setBilling]=useState<{entry:FinanceEntry;generation:string}|null>(null);
 const request=useRef(0);
 const path='admin/orders?month='+month+'&status='+status+'&q='+encodeURIComponent(search);
 async function load(){const id=++request.current,next=await api(path);if(id===request.current)setData(next);}
 useEffect(()=>{setData(null);void load().catch(e=>setError(e.message));return()=>{request.current++;};},[month,status,search,refresh]);
 async function refreshAfterSave(){try{await load();if(!dirty)await onRefresh();}catch{setError('El cambio se guardó. Actualizá los pedidos y el catálogo para ver el estado más reciente.');}}
 async function act(row:any,action:string,values:any={}){
  setBusy(true);setError('');setMessage('');
  try{
   const result=await api('admin/orders?month='+month,{method:'POST',body:JSON.stringify({id:row.id,action,...(action==='confirm'?{revision:orderRevision(row)}:{}),...values})});
   setMessage(result.message||'');setConfirming(null);
   if(result.sale){
    if(action==='confirm'&&result.sale.amountCents>0){
     setBilling({entry:result.sale,generation:result.order.confirmation?.generation||'legacy'});
    }else setReceipt(result.sale);
   }
   await refreshAfterSave();
  }catch(e){setError((e as Error).message);await load().catch(()=>{});}finally{setBusy(false);}
 }
 async function startEdit(row:any){setBusy(true);setError('');setConfirming(null);try{const fresh=await api('admin/catalog') as Catalog;setEditing({order:row,catalog:fresh});}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function saveEdit(values:any,showPdf:boolean){
  if(!editing)return;setBusy(true);
  try{
   const result=await api('admin/orders?month='+month,{method:'POST',body:JSON.stringify({id:editing.order.id,action:'edit',...values})});
   setEditing(null);setMessage(result.message);setError('');
   setData((old:any)=>old?{...old,orders:old.orders.map((row:any)=>row.id===result.order.id?result.order:row)}:old);
   if(showPdf)setReceipt({documentType:'order',order:result.order});
   await refreshAfterSave();
  }finally{setBusy(false);}
 }
 return <section className="web-orders-panel">
  <div className="finance-heading"><div><p>Los pedidos aparecen al guardarse, aunque el cliente todavía no haya enviado WhatsApp.</p></div><button className="button outline" disabled={busy} onClick={()=>void load().catch(e=>setError(e.message))}>Actualizar pedidos</button></div>
  <MobileDetails className="order-filter-details" summary={<><span>Filtros · <strong>{status==='all'?'Todos':statusLabels[status]||status}</strong></span><span className="disclosure-action">{month.split('-').reverse().join('/')}</span></>}><div className="admin-toolbar">
   <label className="form-label">Mes<input type="month" disabled={busy||!!editing} value={month} onChange={e=>{setMonth(e.target.value);setConfirming(null);}}/></label>
   <label className="form-label">Estado<select disabled={busy||!!editing} value={status} onChange={e=>{setStatus(e.target.value);setConfirming(null);}}><option value="pending">Por confirmar</option><option value="confirmed">Confirmados</option><option value="rejected">Rechazados</option><option value="all">Todos</option></select></label>
   <label className="form-label">Buscar cliente o referencia<input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();setSearch(query);if(search===query)void load().catch(e=>setError(e.message));}}}/></label><button className="button outline" disabled={busy} onClick={()=>{setSearch(query);if(search===query)void load().catch(e=>setError(e.message));}}>Buscar</button>
  </div></MobileDetails>
  {dirty&&<p className="warning-box">Guardá tu borrador del catálogo antes de editar o confirmar pedidos. Así no se pisan los cambios de stock.</p>}
  {error&&<p className="error-box" role="alert">{error}</p>}{message&&<p className="success-box" role="status">{message}</p>}
  <div className="web-order-list">{!data&&!error&&<p className="empty-state" role="status">Cargando pedidos…</p>}{data?.orders.map((row:any)=>{
   const reserveFlow=catalog.settings.reserveOrderStock||row.reserveStock||row.reserved;
   return <article key={row.id}>
   <header><div><strong>{row.reference}</strong><small>{dateTime(row.createdAt)}</small><span className={`order-status order-status-${row.status}`}>{statusLabels[row.status]}</span>{row.revisionNumber>0&&<small>Revisión {row.revisionNumber} · actualizada {dateTime(row.updatedAt)}</small>}</div><strong>{money(row.quote.totalCents)}</strong></header>
   <h3>{row.quote.customer}</h3><p>{row.quote.phone&&<>Contacto: {row.quote.phone}<br/></>}Pago elegido: {row.quote.payment}<br/>{row.quote.paymentNote&&<>{row.quote.paymentNote}<br/></>}{row.reserved&&['pending','confirming'].includes(row.status)&&<><strong>Stock reservado</strong><br/></>}{row.quote.delivery?.name}{row.quote.deliveryAddress?' · '+row.quote.deliveryAddress:''}</p>
   <ul>{row.quote.lines.map((line:any)=><li key={line.id+':'+(line.variantId||'')}>{line.name} · {line.quantityText} · {money(line.totalCents)}</li>)}</ul>
   {row.quote.discount&&<p className="success-box">Cupón {row.quote.discount.code} · Descuento: −{money(row.quote.discount.amountCents)} · Subtotal: {money(row.quote.subtotalCents)}</p>}
   {row.quote.notes&&<p>Aclaraciones: {row.quote.notes}</p>}
   {!!row.history?.length&&<details className="order-history"><summary>Historial de cambios ({row.history.length})</summary>{[...row.history].reverse().map((change:any,index:number)=><div key={index}><small>{dateTime(change.at)} · detalle anterior</small><ul>{change.quote.lines.map((line:any)=><li key={line.id+':'+(line.variantId||'')}>{line.name} · {line.quantityText}</li>)}</ul><p>Total anterior: {money(change.quote.totalCents)}</p></div>)}</details>}
   <div className="web-order-actions">
    {row.status==='pending'&&<><button className="button outline" disabled={busy||dirty} onClick={()=>void startEdit(row)}>Editar o agregar productos</button><button className="button outline" disabled={busy} onClick={()=>setReceipt({documentType:'order',order:row})}>Ver PDF del pedido</button></>}
    {['pending','confirming'].includes(row.status)&&confirming?.id!==row.id&&<button className="button primary" disabled={busy||dirty} onClick={()=>setConfirming(row)}>{row.status==='confirming'?'Comprobar la misma venta':reserveFlow?'Registrar cobro':'Confirmar cobro y venta'}</button>}
    {row.status==='confirmed'&&<button className="button outline" disabled={busy} onClick={()=>void act(row,'receipt')}>Ver comprobante de venta</button>}
    {row.status==='pending'&&<button className="button outline" disabled={busy} onClick={()=>{if(confirm('¿Rechazar este pedido? Se liberará el stock reservado.'))void act(row,'reject');}}>Rechazar</button>}
   </div>
   {confirming?.id===row.id&&['pending','confirming'].includes(row.status)&&<form className="order-confirm-form" onSubmit={e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));void act(confirming,'confirm',{...body,paid:reserveFlow||body.paid==='on'});}}>
    <p>Total a registrar: <strong>{money(confirming.quote.totalCents)}</strong>. {confirming.quote.totalCents>0?'Registrá la venta cuando hayas recibido el pago.':'Revisá el detalle antes de guardar la venta.'}</p>
    {orderRevision(confirming)!==orderRevision(row)&&<p className="warning-box">Este pedido se editó. Volvé al pedido y revisá el nuevo detalle antes de confirmar el cobro.</p>}<div className="settings-grid"><label className="form-label">Fecha real del cobro<input type="date" name="date" required max={inventoryToday()} defaultValue={row.confirmation?.date||inventoryToday()}/></label><label className="form-label">Medio por el que cobraste<select name="method" required defaultValue={row.confirmation?.method||''}><option value="">Elegí el medio real</option>{data.methods.map((method:any)=><option value={method.id} key={method.id}>{method.name}</option>)}</select></label></div>
    {!reserveFlow&&<label className="check-label"><input name="paid" type="checkbox" required/>{row.quote.totalCents===0?'Confirmo el pedido sin importe a cobrar y revisé su detalle.':'Confirmo que recibí el pago y revisé el pedido y su total actualizado.'}</label>}
    <div className="web-order-actions"><button className="button primary" disabled={busy||dirty||orderRevision(confirming)!==orderRevision(row)}>{reserveFlow?'Registrar venta':'Registrar venta y descontar stock'}</button><button type="button" className="button outline" onClick={()=>setConfirming(null)}>Volver al pedido</button></div>
   </form>}
  </article>;})}{data&&!data.orders.length&&<p className="empty-state">No hay pedidos para este filtro.</p>}</div>
  {data?.nextOffset!==null&&data?.nextOffset!==undefined&&<button className="button outline" disabled={busy} onClick={async()=>{const id=request.current;setBusy(true);try{const more=await api(path+'&offset='+data.nextOffset);if(id===request.current)setData((old:any)=>old?{...more,orders:[...old.orders,...more.orders]}:old);}catch(e){if(id===request.current)setError((e as Error).message);}finally{setBusy(false);}}}>Cargar pedidos anteriores</button>}
  {data?.orders.length>0&&<button className="text-link" onClick={()=>downloadFile('dietetica-sur-pedidos-'+month+'.json',JSON.stringify(data.orders,null,2))}>Descargar pedidos cargados</button>}
  {editing&&<OrderEditDialog order={editing.order} catalog={editing.catalog} onClose={()=>setEditing(null)} onSave={saveEdit}/>}
  {billing&&<FiscalSaleDialog entry={billing.entry} year={Number(billing.entry.date.slice(0,4))} generation={billing.generation} onClose={()=>{void queueAutomaticTicket(billing.entry,billing.generation).catch(e=>setError(e.message));setBilling(null);}} onDecline={()=>{void queueAutomaticTicket(billing.entry,billing.generation).then(text=>{if(text)setMessage(text);}).catch(e=>setError(e.message));setReceipt(billing.entry);setBilling(null);}}/>}
  {receipt&&<ReceiptDialog entry={receipt} settings={catalog.settings} onClose={()=>setReceipt(null)}/>}
 </section>;
}
