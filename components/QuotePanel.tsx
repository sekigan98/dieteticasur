'use client';
import {useEffect,useRef,useState} from 'react';
import {api} from '../lib/client';
import type {Product,Sale,Shop} from '../lib/types';
import {lineTotal,money,today} from '../lib/shop.mjs';
import {shiftDate,dateLabel} from '../lib/date-ranges.mjs';
import {amountCents,amountText} from '../lib/payments.mjs';
import {vatRates} from '../lib/fiscal.mjs';
import {paymentMethods} from '../lib/order-settings.mjs';
import {inquiryReference} from '../lib/inquiries.mjs';
import type {ServiceCase} from '../lib/service-types';
import CommercialCustomerPicker,{type CommercialClient} from './CommercialCustomerPicker';
import CommercialDocumentActions from './CommercialDocumentActions';

type Field={key:string;productId:string;description:string;quantity:string;price:string;vatId:number|null;kind:'product'|'manual';concept?:1|2};
const field=(kind:'product'|'manual'):Field=>({key:crypto.randomUUID(),kind,productId:'',description:'',quantity:'1',price:'',vatId:null});
const states:Record<string,string>={draft:'Borrador',offered:'Emitido',accepted:'Aceptado',converted:'Convertido en venta',cancelled:'Cancelado',expired:'Vencido',rejected:'Rechazado'};
const expiry=(record:any)=>record.validUntil<today()&&['draft','offered','accepted'].includes(record.status)?'expired':record.status;

function ProductField({products,value,onChange}:{products:Product[];value:string;onChange:(id:string)=>void}){
 const [query,setQuery]=useState('');
 const selected=products.find(product=>product.id===value);
 const term=query.trim().toLowerCase();
 const matches=products.filter(product=>product.active&&(product.name.toLowerCase().includes(term)||product.barcode?.includes(term))).slice(0,30);
 const choices=selected&&!matches.some(p=>p.id===selected.id)?[selected,...matches]:matches;
 return <div className="form-grid">
  <label>Filtrar productos<input type="search" placeholder="Nombre o código" value={query} onChange={event=>setQuery(event.target.value)}/></label>
  <label>Producto<select required value={value} onChange={event=>onChange(event.target.value)}>
   <option value="">Elegir</option>{choices.map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.priceCents)}{p.basis==='weight'?' / '+p.baseGrams+' g':''}</option>)}
  </select></label>
 </div>;
}
function QuoteEditor({original,copy,shop,taxable,onSaved,onClose,caseScope,operations}:{original:any;copy?:any;shop:Shop;taxable:boolean;onSaved:()=>void;
 onClose:()=>void;caseScope?:ServiceCase|null;operations:boolean}){
 const source=original||copy;
 const fixedClient=caseScope?.data.client||(original?.caseId?original?.data.client:null);
 const [requestId]=useState(()=>crypto.randomUUID()),[customer,setCustomer]=useState<CommercialClient|null>(fixedClient||(original?.data.client?.id?original.data.client:null));
 const [manual,setManual]=useState<CommercialClient>(original?.data.client?.id?{name:''}:original?.data.client||{name:''});
 const [validUntil,setValidity]=useState(original?.validUntil||shiftDate(today(),7)),[discountKind,setDiscountKind]=useState(source?.data.discount.kind||'fixed');
 const [discount,setDiscount]=useState(source?.data.discount.value?amountText(source.data.discount.value):''),[observations,setObservations]=useState(source?.data.observations||'');
 const requiresReason=!!(original?.data.amendment||operations&&(!original&&(caseScope?.work_status==='in_progress'||
   caseScope?.data.agreement||caseScope?.quote_status==='accepted'||copy?.data.amendment)));
 const [reason,setReason]=useState(original?.data.amendment?.reason||'');
 const [fields,setFields]=useState<Field[]>(()=>source?source.data.items.map((item:any)=>({
  ...field(item.manual?'manual':'product'),productId:item.manual?'':item.productId,description:item.name,quantity:String(item.quantity),price:amountText(item.priceCents),vatId:item.vatId??null,concept:item.concept||2,
 })):[field('manual')]);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const patch=(key:string,changes:Partial<Field>)=>setFields(old=>old.map(row=>row.key===key?{...row,...changes}:row));
 const sum=fields.reduce((total,row)=>{
  const p=shop.products.find(item=>item.id===row.productId),qty=Number(row.quantity);
  return total+(row.kind==='product'&&p?lineTotal(p,qty):qty*(amountCents(row.price)||0));
 },0),deduction=discountKind==='percent'?Math.round(sum*(amountCents(discount)||0)/10000):(amountCents(discount)||0);
 async function save(){
  setBusy(true);setError('');
  try{
   await api('commercial/quotes',{method:'POST',body:JSON.stringify({
    ...(original?{id:original.id,revision:original.revision}:{requestId}),validUntil,
    ...(caseScope?{caseId:caseScope.id}:{}),
    ...(customer?.id?{customerId:customer.id}:{customer:manual}),
    observations,...(requiresReason?{amendmentReason:reason}:{}),discount:{kind:discountKind,value:discount?amountCents(discount):0},
    lines:fields.map(row=>row.kind==='product'?{productId:row.productId,quantity:Number(row.quantity)}:
     {description:row.description,quantity:Number(row.quantity),priceCents:amountCents(row.price),vatId:row.vatId,...(caseScope?{concept:row.concept||2}:{})}),
   })});
   onSaved();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <form className="commercial-form" onSubmit={event=>{event.preventDefault();void save();}}>
  <h3>{original?'Editar borrador':'Nuevo presupuesto'}</h3>
  <fieldset disabled={busy}>
   {fixedClient?<p>Cliente de la consulta · <strong>{fixedClient.name}</strong></p>:<CommercialCustomerPicker client={customer} onChange={setCustomer}/>} 
   {!customer?.id&&<>
    <label>Nombre del cliente<input required maxLength={120} value={manual.name} onChange={event=>setManual({...manual,name:event.target.value})}/></label>
    <details><summary>Domicilio y contacto</summary><div className="form-grid">
     <label>Domicilio<input maxLength={200} value={manual.address||''} onChange={event=>setManual({...manual,address:event.target.value})}/></label>
     <label>Correo<input type="email" maxLength={254} value={manual.email||''} onChange={event=>setManual({...manual,email:event.target.value})}/></label>
     <label>Teléfono<input type="tel" maxLength={32} value={manual.phone||''} onChange={event=>setManual({...manual,phone:event.target.value})}/></label>
    </div></details>
   </>}
   <label>Válido hasta<input required type="date" min={today()} value={validUntil} onChange={event=>setValidity(event.target.value)}/></label>
   <div className="commercial-lines">
    {fields.map(row=>{
     const product=shop.products.find(item=>item.id===row.productId);
     return <fieldset className="commercial-line" key={row.key}>
      <legend>{row.kind==='product'?'Producto del catálogo':'Concepto libre'}</legend>
      {row.kind==='product'?<ProductField products={shop.products} value={row.productId} onChange={productId=>patch(row.key,{productId})}/>:
       <label>Concepto<input required maxLength={160} value={row.description} onChange={event=>patch(row.key,{description:event.target.value})}/></label>}
      <div className="form-grid">
       {row.kind==='manual'&&caseScope&&<label>Tipo<select value={row.concept||2} onChange={e=>patch(row.key,{concept:Number(e.target.value) as 1|2})}>
         <option value={2}>Servicio o mano de obra</option><option value={1}>Producto o repuesto</option></select></label>}
       <label>{product?.basis==='weight'?'Cantidad en gramos':'Cantidad'}<input required type="number" min="1"
        max={product?.basis==='weight'?100000:10000} step="1" inputMode="numeric" value={row.quantity} onChange={event=>patch(row.key,{quantity:event.target.value})}/></label>
       {row.kind==='manual'&&<label>Precio unitario<input required inputMode="decimal" pattern="[0-9]{1,9}([,.][0-9]{1,2})?" value={row.price}
        onChange={event=>patch(row.key,{price:event.target.value})} placeholder="0,00"/></label>}
       {row.kind==='manual'&&taxable&&<label>IVA<select required value={row.vatId??''} onChange={event=>patch(row.key,{vatId:event.target.value?Number(event.target.value):null})}>
        <option value="">Elegir</option>{vatRates.map(rate=><option key={rate.id} value={rate.id}>{rate.label}</option>)}
       </select></label>}
      </div>
      {fields.length>1&&<button type="button" className="text-btn" onClick={()=>setFields(fields.filter(item=>item.key!==row.key))}>Quitar renglón</button>}
     </fieldset>;
    })}
   </div>
   <div className="row-actions">
    {fields.length<100&&shop.products.some(product=>product.active)&&<button type="button" className="btn secondary" onClick={()=>setFields([...fields,field('product')])}>Agregar producto</button>}
    {fields.length<100&&<button type="button" className="btn secondary" onClick={()=>setFields([...fields,field('manual')])}>Agregar concepto</button>}
   </div>
   <div className="form-grid">
    <label>Tipo de descuento<select value={discountKind} onChange={event=>setDiscountKind(event.target.value)}>
     <option value="fixed">Pesos</option><option value="percent">Porcentaje</option>
    </select></label>
    <label>Descuento opcional<input inputMode="decimal" pattern="[0-9]{1,9}([,.][0-9]{1,2})?" value={discount} onChange={event=>setDiscount(event.target.value)} placeholder="0"/></label>
   </div>
   {requiresReason&&<label>Motivo del cambio<textarea required rows={2} maxLength={240} value={reason} onChange={event=>setReason(event.target.value)}/></label>}
   <label>Observaciones<textarea rows={2} maxLength={500} value={observations} onChange={event=>setObservations(event.target.value)}/></label>
   <div className="commercial-total"><span>Total estimado</span><strong>{money(sum-deduction)}</strong></div>
   <div className="row-actions">
    <button type="button" className="btn secondary" onClick={onClose}>Cancelar</button>
    <button className="btn primary">{busy?'Guardando…':'Guardar borrador'}</button>
   </div>
  </fieldset>
  {error&&<p className="alert error" role="alert">{error}</p>}
 </form>;
}
function Conversion({quote,shop,onDone,onClose}:{quote:any;shop:Shop;onDone:(sale:Sale,open:boolean)=>void;onClose:()=>void}){
 const [mode,setMode]=useState('paid'),[payment,setPayment]=useState(''),[dueOn,setDueOn]=useState(today()),[open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <form className="commercial-form" onSubmit={async event=>{
  event.preventDefault();setBusy(true);setError('');
  try{
   const response=await api('commercial/quotes/convert',{method:'POST',body:JSON.stringify({id:quote.id,revision:quote.revision,mode,
    ...(mode==='paid'?{payment}:{dueOn})})});
   onDone(response.sale,open);
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }}>
  <h3>Registrar venta · {money(quote.data.totalCents)}</h3>
  <fieldset disabled={busy}>
   <label>Cómo queda la venta<select value={mode} onChange={event=>setMode(event.target.value)}>
    <option value="paid">Ya cobrada</option>{quote.data.client.id&&<option value="credit">En cuenta corriente</option>}
   </select></label>
   {mode==='paid'?<label>Medio de cobro<select required value={payment} onChange={event=>setPayment(event.target.value)}>
    <option value="">Elegir</option>{paymentMethods(shop).map((name:string)=><option key={name}>{name}</option>)}
   </select></label>:<label>Vencimiento del saldo<input required type="date" min={today()} value={dueOn} onChange={event=>setDueOn(event.target.value)}/></label>}
   <label className="check"><input type="checkbox" checked={open} onChange={event=>setOpen(event.target.checked)}/> Abrir facturación al registrar</label>
   <div className="row-actions">
    <button type="button" className="btn secondary" onClick={onClose}>Volver</button>
    <button className="btn primary">{busy?'Registrando…':'Confirmar venta'}</button>
   </div>
  </fieldset>
  {error&&<p className="alert error" role="alert">{error}</p>}
 </form>;
}
export default function QuotePanel({shop,taxable,writable,onSale,caseScope,onCaseBack,onCaseClose}:{shop:Shop;taxable:boolean;writable:boolean;
 onSale:(sale:Sale,open:boolean)=>void;caseScope?:ServiceCase|null;onCaseBack?:()=>void;onCaseClose?:(id:string)=>void}){
 const scopeActive=!caseScope||['open','waiting'].includes(caseScope.status)&&!caseScope.archived_at;
 const [list,setList]=useState<{quotes:any[];next?:number}|null>(null),[q,setQuery]=useState(''),[status,setStatus]=useState('all');
 const [editor,setEditor]=useState<any>(null),[converting,setConverting]=useState<any>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load({value=q,state=status,before=0}={}){
  setError('');setBusy(true);
  try{
   const data=await api('commercial/quotes?'+new URLSearchParams({q:value,status:state,...(caseScope?{caseId:caseScope.id}:{}),...(before?{before:String(before)}:{})}));
   setList(old=>before?{...data,quotes:[...(old?.quotes||[]),...data.quotes]}:data);
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 const resend=useRef({record:'',id:''});
 const hasDraft=list?.quotes.some(quote=>quote.status==='draft');
 const [share,setShare]=useState<any>(null),[confirmShare,setConfirmShare]=useState(false);
 async function transition(record:any,action:string){
  if(action==='cancel'&&!confirm('¿Cancelar el presupuesto? Su historial queda guardado.'))return;
  const confirmCustomerApproval=action==='accept'&&!!record.data.amendment;
  if(confirmCustomerApproval&&!confirm('¿El cliente confirmó esta versión y su importe?'))return;
  setBusy(true);setError('');setNotice('');
  try{
   await api('commercial/quotes/state',{method:'POST',body:JSON.stringify({id:record.id,revision:record.revision,action,confirmCustomerApproval,
    ...(action==='offer'&&record.currentQuoteId&&record.currentQuoteId!==record.id?{replaceQuoteId:record.currentQuoteId,confirmReplace:confirmShare}:{})})});
   if(action==='offer'){setShare(null);setConfirmShare(false);setNotice(record.clientDecides?'Presupuesto compartido en la cuenta del cliente.':'Presupuesto emitido.');}
   await load();
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 async function resendQuote(record:any){
  setBusy(true);setError('');setNotice('');
  if(resend.current.record!==record.id||!resend.current.id)resend.current={record:record.id,id:crypto.randomUUID()};
  try{
   const result=await api('services/case/quote/resend',{method:'POST',body:JSON.stringify({id:record.id,requestId:resend.current.id})});
   resend.current={record:'',id:''};
   setNotice(result.mailQueued?'Aviso registrado para envío.':'Aviso guardado en el seguimiento.');
  }catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <section className="commercial-section">
  <div className="card-heading"><div><h3>Presupuestos</h3><p>{caseScope?inquiryReference(caseScope.id)+' · '+caseScope.data.client.name:'Prepará una propuesta y registrá la venta cuando la acepten.'}</p></div>
   <div className="row-actions">
    {onCaseBack&&<button type="button" className="btn secondary" onClick={onCaseBack}>Volver al seguimiento</button>}
    {writable&&scopeActive&&!editor&&!converting&&(!caseScope||!hasDraft)&&<button type="button" className="btn primary" onClick={()=>setEditor({
      copy:onCaseClose&&caseScope?list?.quotes.find(quote=>quote.id===(caseScope.data.agreement?.quoteId||caseScope.quote_id)):undefined,
    })}>
     {caseScope&&list?.quotes.length?'Nueva versión':'Nuevo presupuesto'}</button>}
   </div>
  </div>
  {share&&<form className="commercial-form" onSubmit={event=>{event.preventDefault();void transition(share,'offer');}}>
   <h3>Compartir versión {share.caseVersion}</h3>
   <p>La propuesta quedará en el seguimiento{share.clientDecides?' de la cuenta del cliente':''}.</p>
   {share.currentQuoteId&&share.currentQuoteId!==share.id&&<label className="check"><input type="checkbox" required checked={confirmShare}
    onChange={event=>setConfirmShare(event.target.checked)}/> Confirmo que esta propuesta reemplaza la vigente y requiere una nueva aceptación.</label>}
   <div className="row-actions"><button type="button" className="btn secondary" onClick={()=>setShare(null)}>Volver</button>
    <button className="btn primary" disabled={busy}>Confirmar y compartir</button></div>
  </form>}

  {editor&&<QuoteEditor key={editor.id||'new'} original={editor.id?editor:null} copy={editor.copy} operations={!!onCaseClose} shop={shop} taxable={taxable} caseScope={caseScope} onClose={()=>setEditor(null)}
   onSaved={()=>{setEditor(null);setNotice('Borrador guardado.');void load();}}/>}
  {converting&&<Conversion quote={converting} shop={shop} onClose={()=>setConverting(null)} onDone={(sale,open)=>{
   setConverting(null);setNotice('Venta registrada.');void load();onSale(sale,open);
  }}/>}
  <form className="commercial-filters" onSubmit={event=>{event.preventDefault();void load();}}>
   <label>Buscar presupuesto<input type="search" value={q} onChange={event=>setQuery(event.target.value)} placeholder="Cliente o número" maxLength={100}/></label>
   <label>Estado<select value={status} disabled={busy} onChange={event=>{setStatus(event.target.value);void load({state:event.target.value});}}>
    <option value="all">Todos</option>{Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}
   </select></label>
   <button className="btn secondary" disabled={busy}>Buscar</button>
  </form>
  {notice&&<p role="status" className="fiscal-success-toast">{notice}</p>}
  {error&&<p className="alert error" role="alert">{error}</p>}
  {!list&&busy&&<p role="status">Cargando presupuestos…</p>}
  {list&&!list.quotes.length&&<p className="empty">No hay presupuestos para estos filtros.</p>}
  <div className="commercial-records">{list?.quotes.map(record=>{
   const status=expiry(record);
   return <article key={record.id}>
    <div className="commercial-record-heading">
     <div><span className="status-pill">{states[status]}</span><h4>Presupuesto {String(record.number).padStart(6,'0')} · {record.data.client.name}</h4>
      <small>Vence {dateLabel(record.validUntil)}{record.caseVersion?' · Versión '+record.caseVersion:''}{record.retiredAt?' · Reemplazada':''}</small></div><strong>{money(record.data.totalCents)}</strong>
    </div>
    <div className="row-actions">
     {writable&&scopeActive&&record.status==='draft'&&<button type="button" className="text-btn" disabled={busy||!!editor||!!converting} onClick={()=>setEditor(record)}>Editar</button>}
     {writable&&scopeActive&&status==='draft'&&<button type="button" className="btn secondary" disabled={busy||!!editor||!!converting}
      onClick={()=>{if(record.caseId){setShare(record);setConfirmShare(false);}else void transition(record,'offer');}}>{record.caseId?'Compartir presupuesto':'Emitir presupuesto'}</button>}
     {writable&&status==='offered'&&!record.clientDecides&&!record.retiredAt&&<button type="button" className="btn secondary" disabled={busy||!!editor||!!converting} onClick={()=>void transition(record,'accept')}>Marcar aceptado</button>}
     {writable&&status==='accepted'&&!record.retiredAt&&<button type="button" className="btn primary" disabled={busy||!!editor||!!converting} onClick={()=>{if(onCaseClose&&(caseScope||record.caseId))onCaseClose(caseScope?.id||record.caseId);else setConverting(record);}}>
       {onCaseClose&&(caseScope||record.caseId)?'Cerrar trabajo':'Convertir en venta'}</button>}
     {writable&&record.clientDecides&&!record.retiredAt&&['offered','accepted'].includes(status)&&<button type="button" className="text-btn"
      disabled={busy} onClick={()=>void resendQuote(record)}>Reenviar aviso</button>}
     {writable&&!record.retiredAt&&['draft','offered','accepted'].includes(record.status)&&<button type="button" className="text-btn" disabled={busy||!!editor||!!converting} onClick={()=>void transition(record,'cancel')}>Cancelar presupuesto</button>}
    </div>
    <CommercialDocumentActions kind="quote" record={record}/>
   </article>;
  })}</div>
  {list?.next&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void load({before:list.next})}>Ver más</button>}
 </section>;
}
