'use client';
import {useEffect,useState} from 'react';
import {api} from '../lib/api';
import {money,normalizeName} from '../lib/catalog.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import {invoiceLabel} from '../lib/fiscal.mjs';
import {dateRange} from '../lib/date-period.mjs';
import type {FiscalInvoice} from '../lib/fiscal-types';
import FiscalDocument,{FiscalPdfActions} from './FiscalDocument';
import {useDialog} from './useDialog';

function InvoiceDialog({invoice,onClose}:{invoice:FiscalInvoice;onClose:()=>void}){
 useDialog();
 return <div className="modal-overlay fiscal-overlay"><section className="product-editor fiscal-modal" role="dialog" aria-modal="true" aria-labelledby="history-invoice-title"><div className="drawer-head"><h2 id="history-invoice-title">Factura C {invoiceLabel(invoice)}</h2><button type="button" className="button outline" onClick={onClose}>Cerrar factura</button></div><FiscalDocument invoice={invoice}/></section></div>;
}
export default function FiscalInvoiceHistory({refresh=0}:{refresh?:number}){
 const currentYear=Number(inventoryToday().slice(0,4));
 const [year,setYear]=useState(currentYear),[mode,setMode]=useState('year'),[from,setFrom]=useState(`${currentYear}-01-01`),[to,setTo]=useState(`${currentYear}-12-31`),[environment,setEnvironment]=useState('all'),[query,setQuery]=useState('');
 const [invoices,setInvoices]=useState<FiscalInvoice[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(''),[selected,setSelected]=useState<FiscalInvoice|null>(null),[reload,setReload]=useState(0);
 let validation='';try{dateRange(from,to);}catch(e){validation=(e as Error).message;}
 const route=`admin/fiscal?year=${year}&environment=${environment}&from=${mode==='year'?year+'-01-01':from}&to=${mode==='year'?year+'-12-31':to}`;
 useEffect(()=>{
  if(mode==='range'&&validation)return;
  let active=true;api(route).then(data=>{if(active){setInvoices(data.invoices);setError('');}}).catch(e=>{if(active){setInvoices([]);setError(e.message);}}).finally(()=>{if(active)setBusy(false);});
  return()=>{active=false;};
 },[route,refresh,reload,mode,validation]);
 function changing(fn:()=>void){setBusy(true);setError('');fn();}
 const needle=normalizeName(query),visible=invoices.filter(invoice=>normalizeName(`${invoiceLabel(invoice)} ${invoice.buyer.name} ${invoice.buyer.document} ${invoice.cae}`).includes(needle));
 return <section className="fiscal-history" aria-labelledby="fiscal-history-title">
  <div className="finance-heading"><div><h3 id="fiscal-history-title">Historial de facturas</h3><p>Buscá una factura para verla, descargarla o volver a imprimirla.</p></div><button type="button" className="button outline" disabled={busy} onClick={()=>changing(()=>setReload(value=>value+1))}>Actualizar historial</button></div>
  <div className="fiscal-history-filters">
   <label className="form-label">Fecha de emisión<select aria-label="Período del historial de facturas" value={mode} onChange={e=>changing(()=>setMode(e.target.value))}><option value="year">Año completo</option><option value="range">Entre fechas</option></select></label>
   {mode==='year'?<label className="form-label">Año<select aria-label="Año de las facturas" value={year} onChange={e=>changing(()=>setYear(Number(e.target.value)))}>{Array.from({length:12},(_,index)=>currentYear-5+index).map(value=><option key={value}>{value}</option>)}</select></label>:<><label className="form-label">Desde<input aria-label="Facturas desde" type="date" min="2020-01-01" max="2100-12-31" value={from} onChange={e=>changing(()=>setFrom(e.target.value))}/></label><label className="form-label">Hasta<input aria-label="Facturas hasta" type="date" min="2020-01-01" max="2100-12-31" value={to} onChange={e=>changing(()=>setTo(e.target.value))}/></label></>}
   <label className="form-label">Ambiente<select aria-label="Ambiente del historial de facturas" value={environment} onChange={e=>changing(()=>setEnvironment(e.target.value))}><option value="all">Producción y pruebas</option><option value="production">Producción · con validez fiscal</option><option value="homologation">Pruebas · sin validez fiscal</option></select></label>
   <label className="form-label fiscal-history-search">Buscar factura<input aria-label="Buscar factura" placeholder="Número, cliente, DNI/CUIT o CAE" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  </div>
  {mode==='range'&&validation?<p role="alert" className="error-box">{validation}</p>:error?<p role="alert" className="error-box">{error}</p>:busy?<p className="empty-state" role="status">Cargando facturas…</p>:<>
   <p className="small-note">{visible.length} {visible.length===1?'factura autorizada':'facturas autorizadas'}. Imprimir o descargar conserva el mismo comprobante.</p>
   <div className="admin-table-wrap"><table className="admin-table admin-card-table fiscal-history-table"><thead><tr><th>Factura C</th><th>Fecha de emisión</th><th>Cliente</th><th>Total</th><th>Ver e imprimir</th></tr></thead><tbody>{visible.map(invoice=><tr key={invoice.key}><td data-label="Factura C"><strong>{invoiceLabel(invoice)}</strong><span className={`fiscal-environment-tag ${invoice.environment}`}>{invoice.environment==='homologation'?'Prueba sin validez fiscal':'Producción · autorizada'}</span></td><td data-label="Fecha de emisión">{invoice.date.split('-').reverse().join('/')}</td><td data-label="Cliente">{invoice.buyer.name||'A CONSUMIDOR FINAL'}{invoice.buyer.documentType!==99&&<small>{invoice.buyer.documentType===80?'CUIT':'DNI'} {invoice.buyer.document}</small>}</td><td data-label="Total">{money(invoice.totalCents)}</td><td data-label="Ver e imprimir"><div className="fiscal-history-actions"><button type="button" className="button primary" onClick={()=>setSelected(invoice)}>Ver factura</button><FiscalPdfActions compact invoice={invoice}/></div></td></tr>)}</tbody></table></div>
   {!visible.length&&<p className="empty-state">No hay facturas para estas fechas, ambiente y búsqueda.</p>}
  </>}
  {selected&&<InvoiceDialog invoice={selected} onClose={()=>setSelected(null)}/>}
 </section>;
}
