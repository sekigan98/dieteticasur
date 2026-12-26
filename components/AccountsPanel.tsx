'use client';
import {useRef,useState} from 'react';
import AccountEditorDialog from './AccountEditorDialog';
import {api} from '../lib/api';
import {arToday,amountCents,centsInput} from '../lib/finance.mjs';
import {paymentMethods} from '../lib/payments.mjs';
import {money} from '../lib/catalog.mjs';
import {soldQuantity} from '../lib/sales.mjs';
import type {Catalog} from '../lib/types';
import type {CustomerAccount,FinanceEntry,FinanceState,PaymentMethod} from '../lib/finance-types';
export default function AccountsPanel({catalog,state,busy,error,onCommand,onReceipt,onFiscal}:{catalog:Catalog;state:FinanceState;busy:boolean;error:string;onCommand:(command:Record<string,unknown>,message:string)=>Promise<FinanceState|null>;onReceipt:(entry:FinanceEntry)=>void;onFiscal:(entry:FinanceEntry,generation:string)=>void}){
 const [creating,setCreating]=useState(false),[account,setAccount]=useState<CustomerAccount|null>(null),[amount,setAmount]=useState(''),[date,setDate]=useState(arToday()),[method,setMethod]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('open'),[localError,setLocalError]=useState('');const receiptId=useRef('');
 const remaining=(a:CustomerAccount)=>a.totalCents-a.receipts.reduce((n,r)=>n+r.amountCents,0),methods=(paymentMethods(state.settings) as PaymentMethod[]).filter(m=>m.active),accounts=state.accounts||[];
 const selected=account?accounts.find(a=>a.id===account.id)||account:null;let paidNow=0;try{paidNow=amountCents(amount);}catch{}const closes=!!selected&&paidNow===remaining(selected);
 async function receipt(entryId:string,year:number,fiscal=false,fallback?:FinanceEntry){try{const source=await api('admin/finance?year='+year) as FinanceState;const entry=source.entries.find(e=>e.id===entryId)||fallback;if(!entry)throw Error('No se encontró el comprobante. Actualizá los datos.');if(fiscal)onFiscal(entry,source.generation||'legacy');else onReceipt(entry);}catch(e){setLocalError((e as Error).message);}}
 async function openPaid(a:CustomerAccount,fiscal=false){
  setLocalError('');try{
   let resolved=a;
   if(!a.flow&&!a.legacyBilled&&a.originSaleId){
    const lastDate=a.receipts.reduce((last,r)=>r.date>last?r.date:last,a.date);
    if(!await onCommand({action:'migrateAccount',id:a.id,date:lastDate,migrationId:crypto.randomUUID()},'Historial del fiado saldado actualizado. No se volvió a registrar su cobro.'))return;
    const source=await api('admin/finance?year='+state.year) as FinanceState;resolved=source.accounts?.find(row=>row.id===a.id)||a;
   }
   if(resolved.legacyBilled&&resolved.detail){onFiscal(resolved.detail,state.generation||'legacy');return;}
   if(resolved.saleId)await receipt(resolved.saleId,resolved.saleYear||state.year,fiscal);
  }catch(e){setLocalError((e as Error).message);}
 }
 return <section className="accounts-panel"><div className="accounts-heading"><div><h2>Fiados</h2><p>Cargá quién debe, qué productos se llevó y su saldo. La venta se registra al completar el pago.</p></div><button className="button primary" disabled={busy} onClick={()=>{setLocalError('');setCreating(true);}}>Nuevo fiado</button></div>
 <div className="management-total"><span>Saldo por cobrar</span><strong>{money(accounts.filter(a=>a.status==='open').reduce((sum,a)=>sum+remaining(a),0))}</strong></div>
 {localError&&<p className="error-box" role="alert">{localError}</p>}
 {selected&&<form className="management-card" onSubmit={async e=>{e.preventDefault();setLocalError('');try{receiptId.current||=crypto.randomUUID();const result=await onCommand({action:'collectAccount',id:selected.id,receiptId:receiptId.current,date,amountCents:amountCents(amount),payments:[{method,grossCents:amountCents(amount)}]},closes?'Fiado saldado. La venta quedó registrada.':'Abono guardado. El saldo del fiado quedó actualizado.');if(result){setAccount(null);setAmount('');receiptId.current='';}}catch(e){setLocalError((e as Error).message);}}}>
 <h3>Cobrar a {selected.customer}</h3><p>Deuda: {money(selected.totalCents)} · Saldo: <strong>{money(remaining(selected))}</strong></p>
 <div className="management-form-grid"><label>Fecha del pago<input type="date" required min={selected.date} value={date} onChange={e=>setDate(e.target.value)}/></label><label>Importe que abona ($)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Medio de pago<select required value={method} onChange={e=>setMethod(e.target.value)}><option value="">Elegí un medio</option>{methods.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label></div>
 <p className="small-note" role="status">{closes?'Este pago salda el fiado. Se registrará una venta y podrás elegir si querés facturarla.':'El abono se registra en Movimientos. La venta y la opción de facturar aparecen cuando se completa el pago.'}</p>
 <div className="management-actions"><button className="button primary" disabled={busy||paidNow<=0||paidNow>remaining(selected)}>{closes?'Cobrar saldo y registrar venta':'Registrar abono'}</button><button type="button" className="button outline" disabled={busy} onClick={()=>setAccount(null)}>Volver</button></div></form>}
 <div className="management-form-grid accounts-filters"><label>Buscar fiado<input type="search" placeholder="Nombre o teléfono" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Estado<select value={status} onChange={e=>setStatus(e.target.value)}><option value="open">Por cobrar</option><option value="paid">Saldados</option><option value="all">Todos</option></select></label></div>
 <div className="management-list">{[...accounts].reverse().filter(a=>(status==='all'||a.status===status)&&(a.customer+' '+a.phone).toLowerCase().includes(query.toLowerCase())).map(a=><article key={a.id}><header><div><strong>{a.customer}</strong><small>{a.date.split('-').reverse().join('/')} · {a.status==='paid'?'Saldado':a.status==='void'?'Anulado':'Por cobrar'}</small>{a.phone&&<small>{a.phone}</small>}</div><strong>{money(a.status==='void'?0:remaining(a))}</strong></header><p>Total fiado: {money(a.totalCents)} · Abonado: {money(a.totalCents-remaining(a))}</p>
 <details className="account-products"><summary>Productos del fiado ({a.detail?.items?.length||0})</summary>{a.detail?.items?.map(item=><p key={item.productId+item.variantId}>{item.name} · {soldQuantity(item)} · {money(item.totalCents)}</p>)}{a.detail?.discount&&<p>Descuento: −{money(a.detail.discount.amountCents)}</p>}{a.detail?.notes&&<p>{a.detail.notes}</p>}</details>
 {a.receipts.length>0&&<details><summary>Historial de pagos</summary>{a.receipts.map(r=><p key={r.entryId}>{r.date.split('-').reverse().join('/')} · {money(r.amountCents)} <button type="button" className="text-link" onClick={()=>void receipt(r.entryId,r.year||Number(r.date.slice(0,4)))}>Ver recibo</button></p>)}</details>}
 {a.status==='open'&&<div className="management-actions"><button className="button primary" disabled={busy} onClick={()=>{receiptId.current='';setAccount(a);setAmount(centsInput(remaining(a)));setDate(arToday());setMethod(state.settings.defaultPaymentMethod||'');setLocalError('');}}>Cobrar / registrar abono</button>{!a.receipts.length&&<button className="text-link danger" disabled={busy} onClick={async()=>{if(window.confirm('¿Anular este fiado y devolver su stock?'))await onCommand({action:'voidAccount',id:a.id,confirmation:'ANULAR'},'Fiado anulado. Se devolvió su stock.');}}>Anular fiado</button>}</div>}
 {a.status==='paid'&&a.saleId&&<div className="management-actions">{!a.legacyBilled&&<button className="button outline" onClick={()=>void openPaid(a)}>Ver venta y comprobante</button>}<button className="button outline" onClick={()=>void openPaid(a,true)}>{a.legacyBilled?'Ver factura anterior':'Facturar / ver factura'}</button></div>}
 </article>)}</div>
 {!accounts.length&&<p className="empty-state">Todavía no hay fiados. Usá «Nuevo fiado» para cargar el primero.</p>}
 {creating&&<AccountEditorDialog catalog={catalog} year={state.year} busy={busy} error={error} onClose={()=>setCreating(false)} onSave={command=>onCommand(command,'Fiado guardado. Todavía no se registró una venta ni un cobro.')}/>}
 </section>;
}
