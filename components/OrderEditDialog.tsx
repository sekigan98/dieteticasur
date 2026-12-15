'use client';
import {useMemo,useRef,useState} from 'react';
import {api} from '../lib/api';
import {money} from '../lib/catalog.mjs';
import {discountForSubtotal,netSaleTotal} from '../lib/coupons.mjs';
import {orderSaleItems,orderRevision} from '../lib/order-edit.mjs';
import {saleItemsTotal} from '../lib/sales.mjs';
import type {Catalog} from '../lib/types';
import type {SaleItem} from '../lib/finance-types';
import SaleItemsEditor from './SaleItemsEditor';
import {useDialog} from './useDialog';

export default function OrderEditDialog({order,catalog:initialCatalog,onClose,onSave}:{order:any;catalog:Catalog;onClose:()=>void;onSave:(values:any,showPdf:boolean)=>Promise<void>}){
 const [catalog,setCatalog]=useState(initialCatalog),[items,setItems]=useState<SaleItem[]>(()=>orderSaleItems(order.quote,initialCatalog.products,true) as SaleItem[]),[notes,setNotes]=useState(order.quote.notes||'');
 const [busy,setBusy]=useState(false),[reviewed,setReviewed]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const attempt=useRef<{body:string;id:string}|null>(null);useDialog();
 const changedPrices=useMemo(()=>items.some(i=>{const original=order.quote.lines.find((l:any)=>l.id===i.productId&&(l.variantId||'')===(i.variantId||''));return original&&(original.priceCents!==i.priceCents||original.baseGrams!==i.baseGrams||original.basis!==i.basis);}),[items,order]);
 function change(next:SaleItem[]){setItems(next);setReviewed(false);setError('');}
 async function refresh(){setBusy(true);setError('');try{const fresh=await api('admin/catalog') as Catalog;setItems(orderSaleItems({...order.quote,lines:items.map(i=>({...i,id:i.productId}))},fresh.products,true) as SaleItem[]);setCatalog(fresh);setReviewed(false);setNotice('Precios y presentaciones actualizados. Se conservaron los productos y las cantidades: revisá el nuevo total.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function save(event:React.FormEvent){event.preventDefault();setError('');setBusy(true);try{
  if(!items.length)throw Error('Dejá al menos un producto. Si no se preparará el pedido, rechazalo para liberar el stock.');
  if(!reviewed)throw Error('Revisá los productos y el total antes de guardar.');
  const values={revision:orderRevision(order),catalogVersion:catalog.version,items:items.map(i=>({productId:i.productId,variantId:i.variantId,quantity:i.quantity})),notes,reviewed:true};
  const body=JSON.stringify(values);if(attempt.current?.body!==body)attempt.current={body,id:crypto.randomUUID()};
  const submitter=(event.nativeEvent as SubmitEvent).submitter;
  await onSave({...values,editId:attempt.current!.id},submitter instanceof HTMLButtonElement&&submitter.value==='pdf');
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <div className="modal-overlay"><section className="product-editor order-editor" role="dialog" aria-modal="true" aria-labelledby="order-edit-title"><div className="drawer-head"><div><span className="eyebrow">{order.reference}</span><h2 id="order-edit-title">Editar pedido pendiente</h2></div><button type="button" className="button outline" disabled={busy} onClick={onClose}>Cerrar edición</button></div><p>Se conserva la referencia. Guardar ajusta la reserva y el total; el cobro y la venta se registran al confirmar el pedido.</p><p className="small-note">Al editar se aplican los precios y presentaciones actuales a todo el pedido. Compartí el detalle actualizado con el cliente antes de cobrar.</p>{changedPrices&&<p className="warning-box">Cambió algún precio o presentación desde el pedido original. Revisá los importes y las cantidades antes de guardar.</p>}{notice&&<p className="success-box" role="status">{notice}</p>}<button type="button" className="text-link" disabled={busy} onClick={()=>void refresh()}>Actualizar precios y stock</button><form onSubmit={save}><fieldset className="editor-fields" disabled={busy}><SaleItemsEditor products={catalog.products} items={items} orderMode onChange={change}/>{!items.length&&<p className="warning-box">Dejá al menos un producto para guardar. Si no se preparará el pedido, cerrá la edición y usá Rechazar para liberar su stock.</p>}<label className="form-label">Aclaraciones para el cliente<textarea maxLength={500} value={notes} onChange={e=>{setNotes(e.target.value);setReviewed(false);}}/><small>Se incluyen en el PDF del pedido. Evitá colocar notas internas.</small></label>{order.quote.discount&&<p className="success-box">Cupón {order.quote.discount.code}: −{money(discountForSubtotal(order.quote.discount,saleItemsTotal(items))!.amountCents)}. Se recalcula con los productos del pedido.</p>}<div className="order-edit-totals"><span>Total anterior <strong>{money(order.quote.totalCents)}</strong></span><span>Nuevo total <strong>{money(netSaleTotal(items,order.quote.discount))}</strong></span></div><label className="check-label"><input type="checkbox" checked={reviewed} required onChange={e=>setReviewed(e.target.checked)}/>Revisé los productos, las cantidades y el nuevo total.</label>{error&&<p className="error-box" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button outline" onClick={onClose}>Cancelar cambios</button><button type="submit" className="button primary" disabled={!reviewed||!items.length}>Guardar cambios</button><button type="submit" className="button outline" value="pdf" disabled={!reviewed||!items.length}>Guardar y ver PDF</button></div></fieldset></form></section></div>;
}
