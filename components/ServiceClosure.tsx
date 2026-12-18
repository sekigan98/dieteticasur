'use client';

import {useEffect,useRef,useState} from 'react';
import {api} from '../lib/client';
import {money} from '../lib/shop.mjs';
import {amountCents,amountText} from '../lib/payments.mjs';
import {vatRates} from '../lib/fiscal.mjs';
import type {Sale} from '../lib/types';
import WorkspaceOverlay from './WorkspaceOverlay';

export type ServiceClosureTarget={kind:'booking'|'case';id:string};
type Product={id:string;name:string;priceCents:number;baseGrams:number;basis:'unit'|'weight'};
type Consumption={id:string;name:string;quantity:number;unit:string;stock:number};
type Terms=ServiceClosureTarget&{revision:number;customer:string;service:string;priceKind:string;priceCents:number|null;
  quote:{id:string;number:number;items:{name:string;quantity:number;totalCents:number}[]}|null;pendingQuote:boolean;
  professional:string|null;period:{from:string;to:string;due:string};vatStatus:string|null;canAddExtras:boolean;
  allowConsumption:boolean;methods:string[];products:Product[];recipe:Consumption[]};
type Summary={service:string;customer:string;totalCents:number;receivedCents:number;remainingCents:number;
  items:{name:string;quantity:number;totalCents:number}[];consumption:{id:string;name:string;quantity:number;unit:string;costCents:number|null}[];
  commission:{amountCents:number;professional:string}|null;directCostCents:number|null;marginCents:number|null};
type Closed={sale:Sale|null;receivedCents?:number;legacy?:boolean;data?:Summary};
type Extra={id:string;description:string;price:string;quantity:string;concept:1|2;vat:string};

const extra=():Extra=>({id:crypto.randomUUID(),description:'',price:'',quantity:'1',concept:2,vat:''});
const closePath='services/operations/';

export default function ServiceClosure({target,onClose,onRecorded,onFiscal,onAccounts}:{
  target:ServiceClosureTarget;onClose:()=>void;onRecorded:()=>void;onFiscal:(sale:Sale)=>void;onAccounts:()=>void;
}){
  const [context,setContext]=useState<Terms|null>(null),[saved,setSaved]=useState<Closed|null>(null);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [price,setPrice]=useState(''),[vat,setVat]=useState(''),[free,setFree]=useState(false),[skipConsumption,setSkipConsumption]=useState(false);
  const [extras,setExtras]=useState<Extra[]>([]),[goods,setGoods]=useState<{id:string;quantity:string}[]>([]),[product,setProduct]=useState('');
  const [used,setUsed]=useState<Record<string,string>>({}),[approval,setApproval]=useState(''),[accepted,setAccepted]=useState(false);
  const [payment,setPayment]=useState<Record<string,string>>({}),[due,setDue]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const [paymentRows,setPaymentRows]=useState<string[]>([]);
  const [review,setReview]=useState<{summary:Summary;token:string;body:Record<string,unknown>}|null>(null);
  const request=useRef(''),acting=useRef(false);
  const errorRef=useRef<HTMLParagraphElement>(null);
  async function load(signal?:AbortSignal){
    setLoading(true);setError('');
    try{
      const result=await api(closePath+'closure?'+new URLSearchParams(target),{signal});
      if(signal?.aborted)return;
      if(result.current){setSaved(result.current);return;}
      const value=result as Terms;
      setContext(value);setFrom(value.period.from);setTo(value.period.to);setDue(value.period.due);
      setPaymentRows(value.methods.slice(0,1));setPayment({});
      setFree(value.kind==='case'&&!value.quote||value.priceKind==='free');
      setSkipConsumption(value.kind==='case'&&!value.quote||value.priceKind==='free');
      setUsed(Object.fromEntries(value.recipe.map(item=>[item.id,String(item.quantity)])));
    }catch(error){if(!signal?.aborted)setError((error as Error).message);}
    finally{if(!signal?.aborted)setLoading(false);}
  }
  useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort();},[target.id]);
  useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
  function pricedGoods(id:string){return context?.products.find(item=>item.id===id);}
  const fixed=context?.priceKind==='fixed',known=context?.quote||fixed;
  const main=known?context?.priceCents||0:free?0:amountCents(price)||0;
  const total=main+extras.reduce((sum,item)=>sum+(amountCents(item.price)||0)*Number(item.quantity||0),0)
    +goods.reduce((sum,item)=>{
      const data=pricedGoods(item.id);
      return sum+(data?Math.round(Number(item.quantity||0)*data.priceCents/(data.basis==='weight'?data.baseGrams:1)):0);
    },0);
  const collected=Object.values(payment).reduce((sum,value)=>sum+(amountCents(value)||0),0);
  const requiresApproval=extras.length>0||goods.length>0||!known&&main>0;
  const editableAmount=context?.kind==='booking'&&!known;
  const allowsExtras=!!context?.canAddExtras&&(context.kind==='booking'||!!context.quote)&&!free;
  const ready=context&&!context.pendingQuote;
  async function preview(){
    if(!context||acting.current)return;
    acting.current=true;setBusy(true);setError('');
    try{
      const body={...target,revision:context.revision,withoutCharge:free&&!known,
        ...(editableAmount&&!free&&price?{priceCents:amountCents(price)}:{}),vatId:vat?Number(vat):null,
        products:goods.map(item=>({productId:item.id,quantity:Number(item.quantity)})),
        extras:extras.map(item=>({description:item.description,priceCents:amountCents(item.price),quantity:Number(item.quantity),concept:item.concept,vatId:item.vat?Number(item.vat):null})),
        consumption:skipConsumption?{}:Object.fromEntries(context.recipe.map(item=>[item.id,{quantity:used[item.id],unit:item.unit}])),
        withoutConsumption:skipConsumption,approval,customerApproved:accepted,dueOn:due,period:{from,to},
        payments:context.methods.flatMap(method=>payment[method]?.trim()&&amountCents(payment[method])!==0?
          [{method,amountCents:amountCents(payment[method])}]:[]),
      };
      if(editableAmount&&!free&&price&&amountCents(price)===null)throw Error('Ingresá un importe válido.');
      const data=await api(closePath+'preview',{method:'POST',body:JSON.stringify(body)});
      if(data.current){setSaved(data.current);return;}
      setReview({summary:data.summary,token:data.token,body});request.current=crypto.randomUUID();
    }catch(error){setError((error as Error).message);}
    finally{acting.current=false;setBusy(false);}
  }
  async function commit(){
    if(!review||acting.current)return;
    acting.current=true;setBusy(true);setError('');
    try{
      const data=await api(closePath+'close',{method:'POST',body:JSON.stringify({...review.body,requestId:request.current,token:review.token,confirm:true})});
      setSaved(data.current);setReview(null);onRecorded();
    }catch(error){setError((error as Error).message);}
    finally{acting.current=false;setBusy(false);}
  }
  function addGoods(){
    if(product&&!goods.some(item=>item.id===product)){setGoods([...goods,{id:product,quantity:'1'}]);setProduct('');}
  }
  function changePayment(method:string,nextMethod?:string){
    setPayment(values=>{
      const next={...values};
      if(nextMethod)next[nextMethod]=next[method]||'';
      delete next[method];
      return next;
    });
    setPaymentRows(rows=>nextMethod?rows.map(key=>key===method?nextMethod:key):rows.filter(key=>key!==method));
  }
  const nextPayment=context?.methods.find(method=>!paymentRows.includes(method));
  const summary=review?.summary;
  return <WorkspaceOverlay title={saved?'Atención cerrada':target.kind==='booking'?'Cerrar atención':'Cerrar trabajo'}
    onClose={onClose} locked={busy} className="service-closure-dialog">
    {loading&&<p role="status">Cargando las condiciones de la atención…</p>}
    {error&&<p role="alert" tabIndex={-1} ref={errorRef} className="alert error">{error}</p>}
    {!loading&&!context&&!saved&&<button className="btn secondary" onClick={()=>void load()}>Volver a cargar</button>}
    {saved?<>
      {saved.legacy&&<p>{saved.sale?'El presupuesto ya tiene una venta registrada.':'La atención ya estaba cerrada en su historial.'}</p>}
      {saved.sale?<div className="service-totals">
        <span>Total <strong>{money(saved.sale.totalCents)}</strong></span>
        {saved.receivedCents!==undefined&&<><span>Cobrado <strong>{money(saved.receivedCents)}</strong></span><span>Saldo <strong>{money(saved.sale.totalCents-saved.receivedCents)}</strong></span></>}
      </div>:!saved.legacy&&<p role="status">Se guardó el cierre sin cobro.</p>}
      <div className="row-actions">
        {saved.sale&&<button type="button" className="btn primary" onClick={()=>onFiscal(saved.sale!)}>Abrir facturación</button>}
        {saved.sale?.status==='credit'&&<button className="btn secondary" onClick={onAccounts}>Ver cuentas por cobrar</button>}
        <button type="button" className="btn secondary" onClick={onClose}>Volver</button>
      </div>
    </>:summary?<>
      <p>{summary.service} · {summary.customer}</p>
      <div className="service-totals"><span>Total <strong>{money(summary.totalCents)}</strong></span><span>Cobrado <strong>{money(summary.receivedCents)}</strong></span>
        <span>Saldo <strong>{money(summary.remainingCents)}</strong></span></div>
      {!!summary.items.length&&<ul className="service-summary-list">{summary.items.map((item,index)=><li key={index}>{item.quantity} × {item.name}<strong>{money(item.totalCents)}</strong></li>)}</ul>}
      {summary.consumption.some(item=>item.quantity>0)&&<p>Consumo · {summary.consumption.filter(item=>item.quantity>0).map(item=>item.name+' '+item.quantity+' '+item.unit).join(' · ')}</p>}
      {summary.commission&&<p>Comisión devengada · {money(summary.commission.amountCents)} · {summary.commission.professional}</p>}
      <p className="form-note">{summary.directCostCents===null?'Faltan costos directos.':'Costo directo · '+money(summary.directCostCents)}
        {summary.marginCents!==null?' · Margen de contribución estimado '+money(summary.marginCents):''}</p>
      <div className="row-actions"><button type="button" className="btn secondary" disabled={busy} onClick={()=>{setReview(null);setError('');}}>Editar cierre</button>
        <button type="button" className="btn primary" disabled={busy} onClick={()=>void commit()}>{busy?'Guardando…':'Confirmar cierre'}</button></div>
    </>:context&&<>
      <div className="service-closure-heading"><strong>{context.service}</strong><span>{context.customer}{context.professional?' · '+context.professional:''}</span></div>
      {context.pendingQuote&&<p className="alert">Resolvé primero el presupuesto enviado al cliente.</p>}
      {!!context.quote&&<p>Presupuesto N.º {context.quote.number} · {money(context.priceCents||0)}</p>}
      {fixed&&<p>Importe acordado · {money(context.priceCents||0)}</p>}
      <form className="service-ops-form" onSubmit={event=>{event.preventDefault();void preview();}}>
        <fieldset disabled={busy||!ready}>
          {editableAmount&&<label className="check"><input type="checkbox" checked={free} onChange={event=>{
            setFree(event.target.checked);if(event.target.checked){setExtras([]);setGoods([]);setPayment({});setSkipConsumption(true);}else setSkipConsumption(false);
          }}/> Cerrar sin cobro</label>}
          {!known&&context.kind==='case'&&<p className="form-note">El trabajo puede cerrarse sin cargo. Para cobrarlo, prepará un presupuesto y registrá la aceptación.</p>}
          {editableAmount&&!free&&<label>Importe del servicio<input inputMode="decimal" value={price} onChange={event=>setPrice(event.target.value)} placeholder="0,00"/></label>}
          {(fixed||editableAmount&&!free&&price)&&context.vatStatus==='responsable'&&<label>IVA del servicio<select value={vat} onChange={event=>setVat(event.target.value)} required>
            <option value="">Elegí una alícuota</option>{vatRates.map((item:{id:number;label?:string;rate:number})=><option key={item.id} value={item.id}>{item.label||item.rate+'%'}</option>)}</select></label>}
          {allowsExtras&&<details className="service-ops-details"><summary>Agregar extras o productos</summary>
            {extras.map((item,index)=><div className="service-ops-box" key={item.id}>
              <div className="service-ops-grid">
                <label>Concepto {index+1}<input value={item.description} required maxLength={160} onChange={e=>setExtras(list=>list.map(row=>row.id===item.id?{...row,description:e.target.value}:row))}/></label>
                <label>Tipo<select value={item.concept} onChange={e=>setExtras(list=>list.map(row=>row.id===item.id?{...row,concept:Number(e.target.value) as 1|2}:row))}>
                  <option value={2}>Servicio o mano de obra</option><option value={1}>Producto o repuesto</option></select></label>
                <label>Cantidad<input inputMode="numeric" value={item.quantity} required onChange={e=>setExtras(list=>list.map(row=>row.id===item.id?{...row,quantity:e.target.value}:row))}/></label>
                <label>Precio unitario<input inputMode="decimal" value={item.price} required onChange={e=>setExtras(list=>list.map(row=>row.id===item.id?{...row,price:e.target.value}:row))}/></label>
                {context.vatStatus==='responsable'&&<label>IVA<select value={item.vat} required onChange={e=>setExtras(list=>list.map(row=>row.id===item.id?{...row,vat:e.target.value}:row))}>
                  <option value="">Elegí una alícuota</option>{vatRates.map((rate:{id:number;label?:string;rate:number})=><option key={rate.id} value={rate.id}>{rate.label||rate.rate+'%'}</option>)}</select></label>}
              </div>
              <button type="button" className="text-btn" onClick={()=>setExtras(extras.filter(row=>row.id!==item.id))}>Quitar concepto</button>
            </div>)}
            <button type="button" className="btn secondary" onClick={()=>setExtras([...extras,extra()])}>Agregar concepto libre</button>
            {!!context.products.length&&<div className="service-ops-grid">
              <label>Producto<select value={product} onChange={e=>setProduct(e.target.value)}>
                <option value="">Elegí del catálogo</option>{context.products.filter(p=>!goods.some(item=>item.id===p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <button type="button" className="btn secondary" onClick={addGoods} disabled={!product}>Agregar producto</button>
            </div>}
            {goods.map(item=><div className="service-ops-grid" key={item.id}><label>{pricedGoods(item.id)?.name} · {pricedGoods(item.id)?.basis==='weight'?'gramos':'unidades'}
              <input inputMode="numeric" value={item.quantity} required onChange={e=>setGoods(goods.map(row=>row.id===item.id?{...row,quantity:e.target.value}:row))}/></label>
              <button type="button" className="text-btn" onClick={()=>setGoods(goods.filter(row=>row.id!==item.id))}>Quitar producto</button></div>)}
          </details>}
          {requiresApproval&&<div className="service-ops-box"><label>Acuerdo con el cliente<input required maxLength={240} value={approval} onChange={e=>setApproval(e.target.value)} placeholder="Qué se acordó y cómo lo confirmó"/></label>
            <label className="check"><input type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> El cliente aceptó el importe y los extras.</label></div>}
          {context.recipe.length>0&&<details className="service-ops-details"><summary>Consumo real</summary>
            {total===0&&<label className="check"><input type="checkbox" checked={skipConsumption} onChange={e=>setSkipConsumption(e.target.checked)}/> Cerrar sin descontar insumos</label>}
            {!skipConsumption&&<div className="service-ops-grid">{context.recipe.map(item=><label key={item.id}>{item.name} · {item.unit}<input
              inputMode="numeric" required value={used[item.id]??''} onChange={e=>setUsed({...used,[item.id]:e.target.value})}/><small>Disponible {item.stock}</small></label>)}</div>}
          </details>}
          {total>0&&<>
            <div className="service-totals"><span>Total estimado <strong>{money(total)}</strong></span><span>Cobrado <strong>{money(collected)}</strong></span>
              <span>Saldo <strong>{money(Math.max(0,total-collected))}</strong></span></div>
            <div className="service-ops-box"><div className="row-actions"><strong>Cobros recibidos</strong>
              {paymentRows.length===1&&<button type="button" className="text-btn" onClick={()=>setPayment({[paymentRows[0]]:amountText(total)})}>Registrar pago completo</button>}</div>
              {paymentRows.map((method,index)=><div className="service-payment-line" key={index}>
                <label>Medio de cobro<select value={method} onChange={e=>changePayment(method,e.target.value)}>
                  {context.methods.filter(key=>key===method||!paymentRows.includes(key)).map(key=><option key={key}>{key}</option>)}
                </select></label>
                <label>Importe<input aria-label={'Importe en '+method} inputMode="decimal" value={payment[method]||''}
                  onChange={e=>setPayment({...payment,[method]:e.target.value})} placeholder="0,00"/></label>
                {paymentRows.length>1&&<button type="button" className="text-btn" aria-label={'Quitar cobro en '+method}
                  onClick={()=>changePayment(method)}>Quitar</button>}
              </div>)}
              {nextPayment&&<button type="button" className="btn secondary" onClick={()=>setPaymentRows(rows=>[...rows,nextPayment])}>Combinar otro medio</button>}
            </div>
            {collected<total&&<label>Vencimiento del saldo<input type="date" required value={due} onChange={e=>setDue(e.target.value)}/></label>}
            <details className="service-ops-details"><summary>Período del servicio</summary><div className="service-ops-grid">
              <label>Desde<input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label>
              <label>Hasta<input type="date" required value={to} onChange={e=>setTo(e.target.value)}/></label></div></details>
          </>}
          <button type="submit" className="btn primary">{busy?'Revisando…':'Revisar cierre'}</button>
        </fieldset>
      </form>
    </>}
  </WorkspaceOverlay>;
}
