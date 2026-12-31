'use client';
import {queueAutomaticTicket} from '../lib/auto-print';
import {useEffect,useRef,useState} from 'react';
import {ApiError,api} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {consumerFinalIdentificationThresholdCents,receiverConditions} from '../lib/fiscal.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import FiscalSettingsEditor,{fiscalFieldLabels} from './FiscalSettingsEditor';
import type {FiscalBuyer,FiscalConfig,FiscalInvoice} from '../lib/fiscal-types';
import type {FinanceEntry,FinanceState} from '../lib/finance-types';
import FiscalDocument,{FiscalSuccessNotice} from './FiscalDocument';
import FiscalInvoiceHistory from './FiscalInvoiceHistory';
import FiscalBillingSummary from './FiscalBillingSummary';
import FiscalStatus from './FiscalStatus';
import PanelNavigation from './PanelNavigation';
import {useDialog} from './useDialog';
export {default as FiscalDocument} from './FiscalDocument';

export function FiscalSaleDialog({entry,year,generation,onClose,onDecline,afterSale=false}:{entry:FinanceEntry;year:number;generation:string;onClose:()=>void;onDecline?:()=>void;afterSale?:boolean}){
 useDialog();
 const [config,setConfig]=useState<FiscalConfig|null>(null),[invoice,setInvoice]=useState<FiscalInvoice|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[needsRecovery,setNeedsRecovery]=useState(false),[newlyIssued,setNewlyIssued]=useState(false),[manual,setManual]=useState(false),[printNotice,setPrintNotice]=useState(''),[notice,setNotice]=useState(''),[action,setAction]=useState<'issue'|'consult'>('issue');
 const sending=useRef(false);
 useEffect(()=>{
  if(!busy)return;
  const protect=(event:BeforeUnloadEvent)=>event.preventDefault();
  window.addEventListener('beforeunload',protect);
  return()=>window.removeEventListener('beforeunload',protect);
 },[busy]);
 const [buyer,setBuyer]=useState<FiscalBuyer>({name:entry.customer||'',address:entry.customerAddress||'',document:'',documentType:96,vatCondition:5});
 const route=`admin/fiscal?year=${year}&saleId=${encodeURIComponent(entry.id)}&generation=${encodeURIComponent(generation)}`;
 function received(data:{config:FiscalConfig;invoice:FiscalInvoice|null;needsRecovery:boolean}){setConfig(data.config);setInvoice(data.invoice);setNeedsRecovery(!!data.needsRecovery);if(data.invoice?.buyer){const saved=data.invoice.buyer;if(saved.documentType!==99)setManual(true);setBuyer(saved.documentType===99?{name:entry.customer||'',address:entry.customerAddress||'',document:'',documentType:96,vatCondition:5}:saved);}}
 async function load(){setLoading(true);setError('');try{received(await api(route));}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{let active=true;api(route).then(data=>{if(active)received(data);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[route]);
 const pending=invoice?.status==='pending'||needsRecovery&&!invoice,authorized=invoice?.status==='authorized',rejected=invoice?.status==='rejected';
 const identityRequired=entry.amountCents>=(config?.identificationThresholdCents??consumerFinalIdentificationThresholdCents),withBuyer=manual||identityRequired;
 async function submit(action:'issue'|'consult',event?:React.FormEvent){
  event?.preventDefault();if(sending.current)return;sending.current=true;setAction(action);setBusy(true);setError('');setNotice('');
  try{
   const data=await api(`admin/fiscal?year=${year}`,{method:'POST',body:JSON.stringify({action,saleId:entry.id,generation,...(!pending&&withBuyer?{buyer}:{automatic:true})})});
   if(!data.invoice)throw Error('No se recibió el estado de esta factura. Consultá la misma venta.');
   setInvoice(data.invoice);setNeedsRecovery(data.invoice.status==='pending');setNewlyIssued(data.invoice.status==='authorized'&&!data.alreadyAuthorized);
   if(data.invoice.status==='pending')setNotice(data.message||'La factura sigue pendiente de confirmación. Se conserva el mismo número.');
   if(data.invoice.status==='authorized'&&!data.alreadyAuthorized&&data.invoice.environment==='production')void queueAutomaticTicket(entry,generation,'invoice').then(setPrintNotice).catch(e=>setPrintNotice('Factura emitida. Revisá la impresión: '+e.message));
  }catch(e){
   setError((e as Error).message);if(e instanceof ApiError&&e.code==='BUYER_DATA_REQUIRED')setManual(true);
   try{const data=await api(route);received(data);if(data.invoice?.status==='authorized'&&!data.needsRecovery){setNewlyIssued(true);setError('');}else if(data.invoice?.status==='rejected'&&data.invoice.message===(e as Error).message)setError('');}catch{/* La venta y el intento se conservan para consultar de nuevo. */}
  }finally{sending.current=false;setBusy(false);}
 }
 return <div className="modal-overlay fiscal-overlay"><section className="product-editor fiscal-modal fiscal-sale-dialog" role="dialog" aria-modal="true" aria-labelledby="fiscal-title">
  <div className="drawer-head"><h2 id="fiscal-title">{busy?(action==='consult'?'Consultando con ARCA…':'Facturando con ARCA…'):authorized?(newlyIssued?(invoice.environment==='production'?'Se facturó correctamente':'Factura de prueba generada'):'Factura de esta venta'):pending?'Factura pendiente':rejected?'Factura rechazada':'¿Emitir Factura C?'}</h2><button type="button" className="button outline" disabled={busy} onClick={onClose}>Cerrar</button></div>
  {invoice&&!loading&&<div className="fiscal-dialog-status"><FiscalStatus status={invoice.status} environment={invoice.environment}/>{invoice.status==='authorized'&&<span>Esta venta ya está facturada.</span>}</div>}
  {newlyIssued&&invoice&&<FiscalSuccessNotice invoice={invoice}/>}
  {printNotice&&<p className="success-box" role="status">{printNotice}</p>}
  {error&&<p className="error-box" role="alert">{error}</p>}
  {loading?<p className="empty-state" role="status">Comprobando esta venta…</p>:busy?<div className="fiscal-progress" role="status"><span className="fiscal-spinner" aria-hidden="true"/><strong>{action==='consult'?'Consultando la misma factura…':`Enviando ${money(entry.amountCents)} a ARCA…`}</strong><p>Esperá la confirmación.</p></div>:authorized?<>
   <FiscalDocument invoice={invoice}/>{needsRecovery&&<div className="warning-box"><p>La factura está autorizada; falta completar su registro.</p><button type="button" className="button outline" onClick={()=>void submit('consult')}>Completar registro de esta factura</button></div>}
  </>:<>
   {afterSale&&<p className="fiscal-sale-saved">Venta guardada</p>}
   <div className="fiscal-sale-total"><span>Factura C · {receiverConditions.find(condition=>condition.id===(pending?invoice?.buyer.vatCondition??5:withBuyer?buyer.vatCondition:5))?.label}</span><strong>{money(entry.amountCents)}</strong></div>
   {config?.environment==='homologation'&&<p className="warning-box"><strong>Se generará una factura de prueba, sin validez fiscal.</strong></p>}
   {config&&(!config.configured||!config.enabled)&&<div className="warning-box"><p>La venta está guardada. Falta configurar o habilitar ARCA.</p>{!!config.missing.length&&<ul>{config.missing.map(key=><li key={key}>{fiscalFieldLabels[key]||key}</li>)}</ul>}<details><summary>Configurar la conexión</summary><FiscalSettingsEditor onChanged={load}/></details></div>}
   {pending&&<div className="warning-box" role="status"><strong>No generes otra factura para esta venta.</strong><p>{notice||'ARCA todavía no confirmó este intento. Consultá su estado: se conservarán el número y los datos originales.'}</p><button type="button" className="button primary" onClick={()=>void submit('consult')}>Consultar estado en ARCA</button><details className="fiscal-retry"><summary>Si ARCA todavía no la encuentra</summary><p>Podés reenviar el mismo comprobante. Se consulta primero su número para recuperar una autorización existente.</p><button type="button" className="button outline" disabled={!config?.configured||!config?.enabled} onClick={()=>void submit('issue')}>Reenviar el mismo comprobante</button></details></div>}
   {rejected&&<div className="error-box"><strong>ARCA rechazó este intento.</strong><p>{invoice.message||'Revisá los datos y volvé a intentar.'}</p><p>La venta sigue guardada. Todavía no tiene una factura autorizada.</p></div>}
   <form onSubmit={event=>void submit('issue',event)}>
    {!pending&&!identityRequired&&<label className="form-label">Receptor de la factura
     <select value={withBuyer?'identified':'consumer'} onChange={e=>setManual(e.target.value==='identified')}>
      <option value="consumer">Consumidor final</option>
      <option value="identified">Con datos del comprador</option>
     </select>
    </label>}
    {withBuyer&&!pending&&<fieldset className="fiscal-buyer-fields">
     <legend>{identityRequired?'Identificá al comprador para este importe':'Datos del comprador'}</legend>
     <div className="settings-grid">
      <label className="form-label">Condición de IVA<select aria-label="Condición de IVA del cliente" value={buyer.vatCondition} onChange={e=>{
       const vatCondition=Number(e.target.value);
       setBuyer({...buyer,vatCondition,documentType:vatCondition===5?buyer.documentType:80,document:vatCondition===5||buyer.documentType===80?buyer.document:''});
      }}>{receiverConditions.map(condition=><option key={condition.id} value={condition.id}>{condition.label}</option>)}</select></label>
      <label className="form-label">Tipo de documento<select aria-label="Tipo de documento del cliente" value={buyer.documentType} onChange={e=>setBuyer({...buyer,documentType:Number(e.target.value),document:''})}>{buyer.vatCondition===5&&<option value={96}>DNI</option>}<option value={80}>CUIT</option></select></label>
      <label className="form-label">Número de documento<input aria-label="Documento del cliente" required inputMode="numeric" maxLength={14} value={buyer.document} onChange={e=>setBuyer({...buyer,document:e.target.value})}/></label>
      <label className="form-label">Nombre o razón social<input aria-label="Nombre fiscal del cliente" required={buyer.vatCondition!==5} maxLength={120} value={buyer.name} onChange={e=>setBuyer({...buyer,name:e.target.value})}/></label>
      <label className="form-label">Domicilio<input aria-label="Domicilio fiscal del cliente" required={buyer.vatCondition!==5} maxLength={200} value={buyer.address} onChange={e=>setBuyer({...buyer,address:e.target.value})}/></label>
     </div>
    </fieldset>}
    <div className="modal-actions fiscal-confirm-actions"><button type="button" className="button outline" onClick={onDecline||onClose}>{pending?'Cerrar y conservar pendiente':'Ahora no'}</button>{!pending&&<button type="submit" className="button primary" disabled={!config?.configured||!config?.enabled}>{rejected?'Corregir y reintentar':config?.environment==='homologation'?'Sí, generar prueba':'Sí, facturar'}</button>}</div>
   </form>
   {!config&&<button type="button" className="button outline" onClick={()=>void load()}>Volver a comprobar</button>}
  </>}
 </section></div>;
}

export default function FiscalPanel(){
 const [view,setView]=useState('summary'),[config,setConfig]=useState<FiscalConfig|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[pending,setPending]=useState<{saleId:string;year:number}|null>(null);
 const [review,setReview]=useState<{entry:FinanceEntry;year:number;generation:string}|null>(null);
 async function load(){setBusy(true);setError('');try{const data=await api(`admin/fiscal?year=${inventoryToday().slice(0,4)}`);setConfig(data.config);setPending(data.pending);setRefresh(value=>value+1);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 async function reviewInvoice(invoice:FiscalInvoice){
  if(busy)return;setBusy(true);setError('');
  try{
   const latest=await api(`admin/fiscal?year=${invoice.year}`);
   setConfig(latest.config);
   if(invoice.environment!==latest.config.environment)throw Error(`Este intento corresponde a ${invoice.environment==='production'?'Producción':'Pruebas'}. Seleccioná ese ambiente en Configuración de ARCA antes de consultarlo o reintentarlo.`);
   const state=await api(`admin/finance?year=${invoice.year}`) as FinanceState;
   const entry=state.entries.find(row=>row.id===invoice.saleId);
   if((state.generation||'legacy')!==invoice.generation||!entry||entry.voided)throw Error('No se encuentra la venta original en la gestión actual. Se conserva el intento fiscal para su revisión.');
   setReview({entry,year:invoice.year,generation:invoice.generation});
  }catch(cause){setError((cause as Error).message);}finally{setBusy(false);}
 }
 return <section className="fiscal-panel">
  <div className="finance-heading"><div><p>Emití desde una venta y encontrá tus facturas para volver a imprimirlas.</p></div><button type="button" className="button outline" disabled={busy} onClick={()=>void load()}>Actualizar estado</button></div>
  {error&&<p className="error-box" role="alert">{error}</p>}
  {config&&<div className="fiscal-connection-status"><span className={config.configured&&config.enabled?'connected':''}>{config.environment==='production'?'Producción':'Pruebas sin validez fiscal'} · {config.configured&&config.enabled?'Emisión habilitada':'Configuración pendiente'}</span><button type="button" className="text-link" onClick={()=>setView('config')}>Configurar ARCA</button></div>}
  <PanelNavigation label="Secciones de facturación" className="fiscal-tabs" value={view} items={[["summary","Cuánto voy facturando"],["history","Historial de facturas"],["config","Configuración de ARCA"]]} onChange={setView}/>
  {pending&&<p className="warning-box">Hay una emisión pendiente en la venta {pending.saleId} de {pending.year}. Abrí la venta en Movimientos para consultar el mismo comprobante.</p>}
  {view==='summary'?<FiscalBillingSummary refresh={refresh}/>:view==='history'?<FiscalInvoiceHistory refresh={refresh} onReview={invoice=>void reviewInvoice(invoice)}/>:<><FiscalSettingsEditor onChanged={load}/><p className="small-note">Las facturas se emiten desde cada venta individual. Las ventas facturadas conservan su registro y comprobantes; una corrección requiere nota de crédito.</p></>}
  {review&&<FiscalSaleDialog entry={review.entry} year={review.year} generation={review.generation} onClose={()=>{setReview(null);void load();}}/>}
 </section>;
}
