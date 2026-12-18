'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Sale} from '../lib/types';
import {api} from '../lib/client';
import {anonymousBuyer} from '../lib/fiscal.mjs';
import {fiscalType} from '../lib/fiscal-advanced.mjs';
import {money} from '../lib/shop.mjs';
import {useDialog} from './useDialog';
import Icon from './Icon';
import ReceiptPrintControls from './ReceiptPrintControls';
import FiscalDocumentSheet from './FiscalDocumentSheet';
import FiscalBuyerFields,{type FiscalBuyer} from './FiscalBuyerFields';
import FiscalAdvancedFields,{initialAdvanced,advancedPayload} from './FiscalAdvancedFields';
import FiscalNoteForm from './FiscalNoteForm';
import FiscalDistribution from './FiscalDistribution';

type Step='question'|'buyer'|'preview'|'pending'|'document'|'note'|'rejected';
export default function FiscalSaleDialog({sale,onClose,onReceipt,storeId,offerPrint=false,canCredit=true,initialDocumentId,onIssued}:{
 sale:Sale;onClose:()=>void;onReceipt:()=>void;storeId:string;offerPrint?:boolean;canCredit?:boolean;initialDocumentId?:string;onIssued?:()=>void;
}){
 useDialog();
 const sheet=useRef<HTMLDivElement>(null),dialog=useRef<HTMLElement>(null),heading=useRef<HTMLHeadingElement>(null),acting=useRef(false),generation=useRef(0);
 const [step,setStep]=useState<Step>('question'),[buyer,setBuyer]=useState<FiscalBuyer>(sale.fiscalBuyer||anonymousBuyer());
 const serviceSale=!!sale.serviceOperation,initialMode=serviceSale?'homologation':'production';
 const [environment,setEnvironment]=useState(initialMode),[data,setData]=useState<any>(null),[context,setContext]=useState<any>(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [issuedHere,setIssuedHere]=useState(false),[advanced,setAdvanced]=useState(false),[fields,setFields]=useState(()=>initialAdvanced(sale));
 const [customerQuery,setCustomerQuery]=useState(''),[customers,setCustomers]=useState<any[]>([]),[customer,setCustomer]=useState('');
 const [saleVoided,setSaleVoided]=useState(sale.status==='void');
 const currentProfile=environment==='homologation'?context?.homologation:context;
 const identify=sale.totalCents>=(context?.identificationLimitCents??1000000000);
 const enabled=!!currentProfile?.enabled;

 function apply(document:any){
  setData(document);
  if(document.status==='authorized')setStep('document');
  else if(document.status==='pending'){setBuyer(document.draft.buyer);setStep('pending');}
  else if(document.kind==='invoice'){
   setBuyer(document.draft.buyer);
   if(document.draft.concept){
    setAdvanced(true);
    setFields({...initialAdvanced(sale),concept:document.draft.concept,
     condition:['Contado','Crédito','Transferencia','Otra'].includes(document.draft.condition)?document.draft.condition:'',
     observations:document.draft.observations||'',service:document.draft.service||initialAdvanced(sale).service,
     itemConcepts:document.draft.items.map((item:any)=>item.concept||1),
     tributes:(document.draft.tributes||[]).map((tax:any)=>({id:tax.id,line:tax.line,description:tax.description,
      base:String(tax.baseCents/100),rate:String(tax.rateBps/100)}))});
   }
   setStep('buyer');
  }else setStep('rejected');
 }
 async function load(mode:string,id?:string){
  const revision=++generation.current;
  const response=await api('fiscal/documents?saleId='+sale.id);
  if(revision!==generation.current)return;
  setContext(response.context||null);
  const selected=(id&&response.documents.find((document:any)=>document.id===id))||
   response.documents.find((document:any)=>document.environment===mode&&document.kind==='invoice');
  if(selected){setEnvironment(selected.environment);apply(selected);}
  else setData(null);
 }
 useEffect(()=>{
  void load(initialMode,initialDocumentId).catch(error=>setError((error as Error).message)).finally(()=>setLoading(false));
  return()=>{generation.current++;};
 },[sale.id,initialDocumentId]);
 useEffect(()=>{
  if(dialog.current)dialog.current.scrollTop=0;
  heading.current?.focus({preventScroll:true});
 },[step]);
 useEffect(()=>{
  if(step!=='buyer'||customerQuery.trim().length<2||customer){setCustomers([]);return;}
  const abort=new AbortController();
  const timer=setTimeout(()=>{void api('fiscal/customers?q='+encodeURIComponent(customerQuery),{signal:abort.signal})
   .then(result=>setCustomers(result.customers.filter((record:FiscalBuyer)=>environment==='homologation'||record.documentType!==94)))
   .catch(error=>{if(!abort.signal.aborted)setError((error as Error).message);});},240);
  return()=>{abort.abort();clearTimeout(timer);};
 },[customerQuery,customer,step,environment]);
 function invoiceInput(recipient=buyer){
  return {saleId:sale.id,environment,kind:'invoice',buyer:recipient,...(customer?{customerId:customer}:{}),
   ...(advanced&&!serviceSale?{options:advancedPayload(fields)}:{})};
 }
 async function issue(input:Record<string,unknown>){
  if(acting.current)return;
  acting.current=true;setBusy(true);setError('');setNotice('');
  try{
   const response=await api('fiscal/issue',{method:'POST',body:JSON.stringify(input)});
   apply(response.document);
   if(response.document.status==='authorized'){
    setIssuedHere(response.document.kind==='invoice');
    setNotice(response.document.environment==='homologation'?'Se autorizó el comprobante de prueba.':
     response.document.kind==='invoice'?'Se facturó correctamente.':'Nota fiscal autorizada.');
    onIssued?.();
   }else setError(response.document.error||'ARCA todavía no autorizó el comprobante.');
  }catch(error){
   const message=(error as Error).message;
   if(input.kind==='invoice'||input.documentId)await load(environment,input.documentId as string|undefined).catch(()=>{});
   setError(message);
  }finally{acting.current=false;setBusy(false);}
 }
 async function preview(){
  if(acting.current)return;
  acting.current=true;setBusy(true);setError('');
  try{
   const response=await api('fiscal/preview',{method:'POST',body:JSON.stringify(invoiceInput())});
   setData(response.document);setStep('preview');
  }catch(error){setError((error as Error).message);}
  finally{acting.current=false;setBusy(false);}
 }
 function openBuyer(useAdvanced=false){
  setData(null);setError('');setNotice('');
  setAdvanced(useAdvanced);
  const mode=useAdvanced?'homologation':environment;
  setEnvironment(mode);setStep('buyer');
  if(identify&&buyer.documentType===99)setBuyer({...buyer,documentType:96,document:''});
  if(useAdvanced)void load(mode).catch(error=>setError((error as Error).message));
 }
 function quick(){
  if(sale.fiscalBuyer||serviceSale){openBuyer();return;}
  if(identify||context?.consumerFinalDefault===false){openBuyer();return;}
  void issue({saleId:sale.id,environment:'production',kind:'invoice',buyer:anonymousBuyer()});
 }
 async function voidRecordedSale(){
  if(acting.current||!confirm('¿Anular la venta en Deltha y reponer su stock? Registrá cualquier devolución de dinero por separado.'))return;
  acting.current=true;setBusy(true);setError('');
  try{
   await api('sales/void',{method:'POST',body:JSON.stringify({id:sale.id,afterFiscalCredit:true})});
   setSaleVoided(true);setNotice('Venta anulada en Deltha.');onIssued?.();
  }catch(error){setError((error as Error).message);}
  finally{acting.current=false;setBusy(false);}
 }
 const title=step==='question'?'¿Deseás facturar esta venta?':step==='buyer'?(advanced?'Factura avanzada':'Datos para facturar'):
  step==='preview'?'Revisá la vista previa':step==='pending'?'Comprobante pendiente':step==='note'?'Ajustar la factura':
  step==='rejected'?'Comprobante no autorizado':fiscalType(data?.type)?.name||'Comprobante';
 const invoice=data?.kind==='invoice';
 const canVoid=canCredit&&!saleVoided&&data?.kind==='credit'&&data.environment==='production'&&data.draft.totalCents===sale.totalCents;
 return createPortal(<div className="modal-overlay receipt-overlay"><section ref={dialog} className="dialog receipt-dialog fiscal-dialog stage3a-dialog" role="dialog" aria-modal="true" aria-labelledby="fiscal-dialog-title">
  <div className="dialog-head"><h2 ref={heading} tabIndex={-1} id="fiscal-dialog-title">{title}</h2>
   <button type="button" className="icon-btn" disabled={busy} onClick={()=>{if(step==='question'&&offerPrint)onReceipt();else onClose();}} aria-label="Cerrar facturación"><Icon name="close"/></button>
  </div>
  {notice&&<div className="fiscal-success-toast" role="status"><Icon name="check"/>{notice}</div>}
  {error&&<p className="alert error fiscal-error" role="alert">{error}</p>}
  {step==='question'&&<div className="fiscal-question">
   <p>Venta registrada por <strong>{money(sale.totalCents)}</strong>.</p>
   {sale.fiscalBuyer?<p className="fiscal-quick-choice">{serviceSale?'Cliente de la atención':'Cliente del presupuesto'} · <strong>{sale.fiscalBuyer.name}</strong></p>:context?.consumerFinalDefault!==false&&<p className="fiscal-quick-choice">
    {context?.vatStatus==='monotributo'?'Factura C':context?.vatStatus==='responsable'?'Factura B':'Factura'} a <strong>consumidor final</strong>.
   </p>}
   {loading&&<p role="status">Revisando la factura de esta venta…</p>}
   {!loading&&!enabled&&<p className="alert">Activá el emisor de {serviceSale?'Pruebas':'Producción'} desde Facturación con ARCA.</p>}
   <div className="dialog-actions"><button type="button" className="btn secondary" disabled={busy} onClick={onReceipt}>No · ver comprobante</button>
    <button type="button" className="btn primary" disabled={busy||loading||!enabled} onClick={quick}>{busy?'Facturando…':serviceSale?'Revisar factura de prueba':'Sí · facturar con ARCA'}</button>
   </div>
   <div className="row-actions fiscal-options">
    <button type="button" className="text-btn" disabled={busy||loading} onClick={()=>openBuyer()}>Cambiar datos del cliente</button>
    {!serviceSale&&<button type="button" className="text-btn" disabled={busy||loading} onClick={()=>openBuyer(true)}>Opciones avanzadas · Pruebas</button>}
   </div>
  </div>}
  {step==='pending'&&<div className="fiscal-pending">
   <p>La solicitud de <strong>{money(data.draft.totalCents)}</strong> sigue pendiente.</p>
   <p className="form-note">Se guardaron los datos. La próxima consulta verifica el resultado de la misma solicitud.</p>
   <button className="btn primary full" disabled={busy} onClick={()=>void issue({documentId:data.id,environment:data.environment,kind:data.kind})}>
    {busy?'Consultando ARCA…':'Consultar el mismo comprobante'}
   </button>
  </div>}
  {step==='buyer'&&<form className="fiscal-buyer-form" onSubmit={event=>{
   event.preventDefault();
   const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
   if(action==='preview'||advanced)void preview();else void issue(invoiceInput());
  }}>
   <fieldset disabled={busy}>
    <div className="fiscal-recipient">
     <label>Buscar cliente habitual<input type="search" autoComplete="off" placeholder="Nombre o documento" maxLength={100}
      value={customerQuery} onChange={event=>{setCustomer('');setCustomerQuery(event.target.value);}}/></label>
     {customers.length>0&&<ul className="fiscal-customer-matches">
      {customers.map(result=><li key={result.id}><button type="button" onClick={()=>{
       setCustomer(result.id);setBuyer(result);setCustomerQuery(result.name);setCustomers([]);
      }}>{result.name}<small>{result.document}</small></button></li>)}
     </ul>}
    </div>
    <FiscalBuyerFields buyer={buyer} identify={identify} extended={environment==='homologation'} onChange={next=>{setCustomer('');setBuyer(next);}}/>
    {serviceSale?<p className="form-note">Pruebas de ARCA · {sale.serviceOperation?.concept===3?'Productos y servicios':sale.serviceOperation?.concept===2?'Servicios':'Productos'}
      {sale.serviceOperation?.period?' · '+sale.serviceOperation.period.from+' a '+sale.serviceOperation.period.to:''}</p>:advanced?<FiscalAdvancedFields sale={sale} fields={fields} onChange={setFields} taxable={currentProfile?.vatStatus==='responsable'}
      pointOfSale={currentProfile?.pointOfSale}/>:<details open={environment==='homologation'}>
     <summary>Ambiente de emisión</summary>
     <label>Ambiente<select value={environment} onChange={event=>{
      const mode=event.target.value;setEnvironment(mode);setData(null);setError('');
      void load(mode).catch(error=>setError((error as Error).message));
     }}><option value="production">Facturación real</option><option value="homologation">Pruebas sin validez fiscal</option></select></label>
    </details>}
    {!enabled&&<p className="alert">Activá el emisor de {environment==='homologation'?'Pruebas':'Producción'} desde Facturación con ARCA.</p>}
    <div className="dialog-actions">
     <button className="btn secondary" type="button" onClick={()=>{setAdvanced(false);setStep('question');setEnvironment(initialMode);setError('');}}>Volver</button>
     {!advanced&&<button className="btn secondary" type="submit" value="preview" disabled={!currentProfile?.configured}>Vista previa</button>}
     <button className="btn primary" type="submit" disabled={!enabled}>
      {busy?'Procesando…':advanced?'Revisar factura':'Emitir por '+money(sale.totalCents)}
     </button>
    </div>
   </fieldset>
  </form>}
  {step==='preview'&&<>
   <FiscalDocumentSheet document={data} sheetRef={sheet}/>
   <div className="dialog-actions"><button className="btn secondary" disabled={busy} onClick={()=>setStep('buyer')}>Editar datos</button>
    <button className="btn primary" disabled={busy||!enabled} onClick={()=>void issue(invoiceInput())}>{busy?'Consultando ARCA…':'Emitir '+(fiscalType(data.type)?.name.replace('Factura','factura')||'factura')}</button></div>
  </>}
  {step==='document'&&data&&<>
   <FiscalDocumentSheet document={data} sheetRef={sheet}/>
   <FiscalDistribution key={data.id} document={data}/>
   {invoice&&canCredit&&<button type="button" className="btn secondary fiscal-note-trigger" onClick={()=>{setError('');setStep('note');}}>Agregar nota fiscal</button>}
   {canVoid&&<details className="fiscal-operational-void"><summary>Anular la venta en Deltha</summary>
    <p className="form-note">Este paso repone el stock y actualiza los movimientos de la venta. Cualquier devolución de dinero se realiza por separado.</p>
    <button type="button" className="btn secondary" disabled={busy} onClick={()=>void voidRecordedSale()}>Anular venta y reponer stock</button>
   </details>}
   <ReceiptPrintControls key={data.id} storeId={storeId} sheet={sheet} offerOnOpen={offerPrint||issuedHere} onClose={onClose}/>
  </>}
  {step==='note'&&data&&<FiscalNoteForm key={data.id} invoice={data} busy={busy} onSubmit={issue}
   onCancel={()=>{setStep('document');setError('');}}/>}
  {step==='rejected'&&<div className="fiscal-pending"><p>El ajuste no afectó la venta. Podés volver a la factura original y preparar una nota nueva.</p>
   <button type="button" className="btn secondary" onClick={()=>void load(environment,data?.draft?.original?.id).catch(error=>setError((error as Error).message))}>Volver a la factura</button>
  </div>}
 </section></div>,document.body);
}
