'use client';
import {useId} from 'react';
import {cashChange} from '../lib/cash-change.mjs';
import {money} from '../lib/catalog.mjs';
import {Icon} from './Icon';

export default function CashChangeCalculator({due,received,open,split,onReceived,onOpen}:{due:string;received:string;open:boolean;split:boolean;onReceived:(value:string)=>void;onOpen:(value:boolean)=>void}){
 const id=useId(),result=cashChange(due,received);
 return <details className="sale-cash-change" open={open} onToggle={event=>onOpen(event.currentTarget.open)}>
  <summary><span>Calcular vuelto <small>Opcional</small></span><span className="cash-change-toggle" aria-hidden="true"/></summary>
  <div className="cash-change-content">
   {split&&<p className="cash-change-due"><span>Parte en efectivo</span><strong>{result.dueCents==null?'—':money(result.dueCents)}</strong></p>}
   <label className="form-label" htmlFor={id}>Recibido en efectivo ($)</label>
   <div className="cash-received-field"><input id={id} aria-label="Recibido en efectivo" aria-describedby={`${id}-result`} inputMode="decimal" autoComplete="off" enterKeyHint="done" maxLength={20} placeholder="Ej.: 10.000" value={received} onChange={event=>onReceived(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.currentTarget.blur();}}}/>{received&&<button type="button" aria-label="Borrar importe recibido" onClick={()=>onReceived('')}><Icon name="close" size={17}/></button>}</div>
   <div id={`${id}-result`} className="cash-change-result" data-state={result.status} role="status" aria-live="polite" aria-atomic="true">
    {result.status==='change'||result.status==='exact'?<><span>{result.status==='exact'?'Pago exacto · vuelto':'Vuelto a entregar'}</span><strong>{money(result.changeCents)}</strong></>:result.status==='short'?<><span>Faltan en efectivo</span><strong>{money(result.missingCents)}</strong></>:<p>{result.status==='need-due'?'Completá la parte de la venta que se cobra en efectivo para calcular.':result.status==='invalid'?'Revisá el importe para calcular el vuelto. Podés guardar la venta igual.':'Ingresá cuánto te entregan para ver el vuelto.'}</p>}
   </div>
   <p className="cash-change-help">Podés dejarlo vacío. Este cálculo no cambia el total ni los pagos de la venta.</p>
  </div>
 </details>;
}
