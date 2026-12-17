'use client';
import {useEffect,useRef,useState} from 'react';
import {ApiError,api} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {consumerFinalIdentificationThresholdCents,receiverConditions} from '../lib/fiscal.mjs';
import {inventoryToday} from '../lib/inventory.mjs';
import FiscalSettingsEditor,{fiscalFieldLabels} from './FiscalSettingsEditor';
import type {FiscalBuyer,FiscalConfig,FiscalInvoice} from '../lib/fiscal-types';
import type {FinanceEntry} from '../lib/finance-types';
import FiscalDocument,{FiscalSuccessNotice} from './FiscalDocument';
import FiscalInvoiceHistory from './FiscalInvoiceHistory';
import PanelNavigation from './PanelNavigation';
import {useDialog} from './useDialog';
export {default as FiscalDocument} from './FiscalDocument';

export function AutomaticFiscalDialog({entry,invoice,busy,error,alreadyAuthorized,onRetry,onManual,onClose}:{entry:FinanceEntry;invoice:FiscalInvoice|null;busy:boolean;error:string;alreadyAuthorized?:boolean;onRetry:()=>void;onManual:()=>void;onClose:()=>void}){
 useDialog();
 const authorized=invoice?.status==='authorized';
 return <div className="modal-overlay fiscal-overlay"><section className="product-editor fiscal-modal" role="dialog" aria-modal="true" aria-labelledby="automatic-fiscal-title">
  <div className="drawer-head"><h2 id="automatic-fiscal-title">{busy?'Facturando con ARCA…':authorized?(alreadyAuthorized?'Factura de esta venta':invoice.environment==='production'?'Se facturó correctamente':'Factura de prueba generada'):'Facturación de la venta'}</h2><button type="button" className="button outline" disabled={busy} onClick={onClose}>Cerrar</button></div>
  {busy?<div className="fiscal-progress" role="status"><span className="fiscal-spinner" aria-hidden="true"/><strong>Enviando {money(entry.amountCents)} a ARCA…</strong><p>Esperá la confirmación.</p></div>:authorized?<>{!alreadyAuthorized&&<FiscalSuccessNotice invoice={invoice}/>}<FiscalDocument invoice={invoice}/></>:<>
   <p className="error-box" role="alert">{error||'No se pudo confirmar la emisión.'}</p><p>La venta sigue guardada. Al reintentar se consulta esta misma factura para recuperar su resultado.</p>
   <div className="modal-actions"><button type="button" className="button primary" onClick={onRetry}>Consultar / reintentar</button><button type="button" className="button outline" onClick={onManual}>Revisar datos o conexión</button></div>
  </>}
 </section></div>;
}

export function FiscalSaleDialog({entry,year,generation,onClose,onDecline,initialBuyer=false}:{entry:FinanceEntry;year:number;generation:string;onClose:()=>void;onDecline?:()=>void;initialBuyer?:boolean}){
 useDialog();
 const [config,setConfig]=useState<FiscalConfig|null>(null),[invoice,setInvoice]=useState<FiscalInvoice|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[needsRecovery,setNeedsRecovery]=useState(false),[newlyIssued,setNewlyIssued]=useState(false),[manual,setManual]=useState(initialBuyer);
 const sending=useRef(false);
 const [buyer,setBuyer]=useState<FiscalBuyer>({name:entry.customer||'',address:'',document:'',documentType:96,vatCondition:5});
 const route=`admin/fiscal?year=${year}&saleId=${encodeURIComponent(entry.id)}&generation=${encodeURIComponent(generation)}`;
 function received(data:{config:FiscalConfig;invoice:FiscalInvoice|null;needsRecovery:boolean}){setConfig(data.config);setInvoice(data.invoice);setNeedsRecovery(!!data.needsRecovery);if(data.invoice?.buyer){const saved=data.invoice.buyer;setBuyer(data.invoice.status==='rejected'&&saved.documentType===99?{name:entry.customer||'',address:'',document:'',documentType:96,vatCondition:5}:saved);}}
 async function load(){setLoading(true);setError('');try{received(await api(route));}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{let active=true;api(route).then(data=>{if(active)received(data);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[route]);
 const pending=invoice?.status==='pending'||needsRecovery&&!invoice,authorized=invoice?.status==='authorized';
 const identityRequired=entry.amountCents>=(config?.identificationThresholdCents??consumerFinalIdentificationThresholdCents),withBuyer=manual||identityRequired;
 async function issue(event?:React.FormEvent){
  event?.preventDefault();if(sending.current)return;sending.current=true;setBusy(true);setError('');
  try{
   const data=await api(`admin/fiscal?year=${year}`,{method:'POST',body:JSON.stringify({action:'issue',saleId:entry.id,generation,...(withBuyer?{buyer}:{automatic:true})})});
   if(data.invoice?.status!=='authorized')throw Error('ARCA todavía no confirmó la autorización de esta factura.');
   setInvoice(data.invoice);setNeedsRecovery(false);setNewlyIssued(!data.alreadyAuthorized);
  }catch(e){
   setError((e as Error).message);if(e instanceof ApiError&&e.code==='BUYER_DATA_REQUIRED')setManual(true);
   try{const data=await api(route);received(data);if(data.invoice?.status==='authorized'&&!data.needsRecovery){setNewlyIssued(true);setError('');}}catch{/* La venta y el intento se conservan para consultar de nuevo. */}
  }finally{sending.current=false;setBusy(false);}
 }
 return <div className="modal-overlay fiscal-overlay"><section className="product-editor fiscal-modal fiscal-sale-dialog" role="dialog" aria-modal="true" aria-labelledby="fiscal-title">
  <div className="drawer-head"><h2 id="fiscal-title">{busy?'Facturando con ARCA…':authorized?(newlyIssued?(invoice.environment==='production'?'Se facturó correctamente':'Factura de prueba generada'):'Factura de esta venta'):pending?'Consultar la misma factura':'¿Facturar esta venta?'}</h2><button type="button" className="button outline" disabled={busy} onClick={onClose}>Cerrar</button></div>
  {newlyIssued&&invoice&&<FiscalSuccessNotice invoice={invoice}/>}
  {error&&<p className="error-box" role="alert">{error}</p>}
  {loading?<p className="empty-state" role="status">Comprobando esta venta…</p>:busy?<div className="fiscal-progress" role="status"><span className="fiscal-spinner" aria-hidden="true"/><strong>Enviando {money(entry.amountCents)} a ARCA…</strong><p>Esperá la confirmación.</p></div>:authorized?<>
   <FiscalDocument invoice={invoice}/>{needsRecovery&&<div className="warning-box"><p>La factura está autorizada; falta completar su registro.</p><button type="button" className="button outline" onClick={()=>void issue()}>Completar registro de esta factura</button></div>}
  </>:<>
   <div className="fiscal-sale-total"><span>Factura C · {receiverConditions.find(condition=>condition.id===(pending?invoice?.buyer.vatCondition??5:withBuyer?buyer.vatCondition:5))?.label}</span><strong>{money(entry.amountCents)}</strong></div>
   {config?.environment==='homologation'&&<p className="warning-box"><strong>Se generará una factura de prueba, sin validez fiscal.</strong></p>}
   {config&&(!config.configured||!config.enabled)&&<div className="warning-box"><p>La venta está guardada. Falta configurar o habilitar ARCA.</p>{!!config.missing.length&&<ul>{config.missing.map(key=><li key={key}>{fiscalFieldLabels[key]||key}</li>)}</ul>}<details><summary>Configurar la conexión</summary><FiscalSettingsEditor onChanged={load}/></details></div>}
   {pending&&<p className="warning-box">Hay un intento pendiente. Se consultará el mismo número y se conservarán sus datos.</p>}
   <form onSubmit={issue}>
    {withBuyer&&!pending?<fieldset className="fiscal-buyer-fields"><legend>{identityRequired?'Identificá al cliente para este importe':'Datos del cliente'}</legend>
     <div className="settings-grid"><label className="form-label">Documento<select aria-label="Tipo de documento del cliente" value={buyer.documentType} onChange={e=>setBuyer({...buyer,documentType:Number(e.target.value),document:''})}>{buyer.vatCondition===5&&<option value={96}>DNI</option>}<option value={80}>CUIT</option></select></label><label className="form-label">Número de documento<input aria-label="Documento del cliente" required inputMode="numeric" maxLength={14} value={buyer.document} onChange={e=>setBuyer({...buyer,document:e.target.value})}/></label></div>
     <details className="fiscal-buyer-extra" open={buyer.vatCondition!==5}><summary>Nombre, domicilio y condición de IVA</summary><div className="settings-grid"><label className="form-label">Nombre / razón social<input aria-label="Nombre fiscal del cliente" required={buyer.vatCondition!==5} maxLength={120} value={buyer.name} onChange={e=>setBuyer({...buyer,name:e.target.value})}/></label><label className="form-label">Domicilio<input aria-label="Domicilio fiscal del cliente" required={buyer.vatCondition!==5} maxLength={200} value={buyer.address} onChange={e=>setBuyer({...buyer,address:e.target.value})}/></label><label className="form-label">Condición de IVA<select aria-label="Condición de IVA del cliente" value={buyer.vatCondition} onChange={e=>setBuyer({...buyer,vatCondition:Number(e.target.value),documentType:e.target.value==='5'?96:80,document:''})}>{receiverConditions.map(condition=><option key={condition.id} value={condition.id}>{condition.label}</option>)}</select></label></div></details>
     {!identityRequired&&<button type="button" className="text-link" onClick={()=>setManual(false)}>Usar consumidor final sin datos</button>}
    </fieldset>:!pending&&<p className="small-note">Se emitirá por el importe de la venta, con fecha de hoy.</p>}
    <div className="modal-actions fiscal-confirm-actions"><button type="button" className="button outline" onClick={onDecline||onClose}>Ahora no</button><button type="submit" className="button primary" disabled={!config?.configured||!config?.enabled}>{pending?'Consultar / reintentar':config?.environment==='homologation'?'Sí, generar prueba':'Sí, facturar'}</button></div>
    {!withBuyer&&!pending&&<button type="button" className="text-link fiscal-optional-buyer" onClick={()=>setManual(true)}>Agregar DNI/CUIT del cliente (opcional)</button>}
   </form>
   {!config&&<button type="button" className="button outline" onClick={()=>void load()}>Volver a comprobar</button>}
  </>}
 </section></div>;
}

export default function FiscalPanel(){
 const [view,setView]=useState('history'),[config,setConfig]=useState<FiscalConfig|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[pending,setPending]=useState<{saleId:string;year:number}|null>(null);
 async function load(){setBusy(true);setError('');try{const data=await api(`admin/fiscal?year=${inventoryToday().slice(0,4)}`);setConfig(data.config);setPending(data.pending);setRefresh(value=>value+1);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 return <section className="fiscal-panel">
  <div className="finance-heading"><div><span className="eyebrow">FACTURA C</span><h2>Facturación con ARCA</h2><p>Emití desde una venta y encontrá tus facturas para volver a imprimirlas.</p></div><button type="button" className="button outline" disabled={busy} onClick={()=>void load()}>Actualizar estado</button></div>
  {error&&<p className="error-box" role="alert">{error}</p>}
  {config&&<div className="fiscal-connection-status"><span className={config.configured&&config.enabled?'connected':''}>{config.environment==='production'?'Producción':'Pruebas sin validez fiscal'} · {config.configured&&config.enabled?'Emisión habilitada':'Configuración pendiente'}</span><button type="button" className="text-link" onClick={()=>setView('config')}>Configurar ARCA</button></div>}
  <PanelNavigation label="Secciones de facturación" className="fiscal-tabs" value={view} items={[["history","Historial de facturas"],["config","Configuración de ARCA"]]} onChange={setView}/>
  {pending&&<p className="warning-box">Hay una emisión pendiente en la venta {pending.saleId} de {pending.year}. Abrí la venta en Movimientos para consultar el mismo comprobante.</p>}
  {view==='history'?<FiscalInvoiceHistory refresh={refresh}/>:<><FiscalSettingsEditor onChanged={load}/><p className="small-note">Las facturas se emiten desde cada venta individual. Las ventas facturadas conservan su registro y comprobantes; una corrección requiere nota de crédito.</p></>}
 </section>;
}
